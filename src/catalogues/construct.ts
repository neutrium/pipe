import type { Quantity } from '@neutrium/quantity';
import type { ComponentMetadata } from '../components/Component.js';
import { TwoPortComponent } from '../components/TwoPortComponent.js';
import { Port } from '../connections/Port.js';
import type { PortDefinition, PortDetails } from '../connections/Port.js';
import { PipeError, PipeTypeError } from '../errors.js';
import { Elbow } from '../fittings/Elbow.js';
import { Valve } from '../valves/Valve.js';
import { validateString } from '../internal/validation.js';
import type { FittingLossModel } from '../losses/types.js';
import { catalogueHydraulics, checkCatalogueGeometry } from './components.js';
import { fittingCatalogue, getFitting } from './lookup.js';
import { validateOptions } from '../internal/options.js';

export interface CatalogueComponentOptions extends Pick<PortDetails, 'connection' | 'nominalSize'>
{
	pipe: Pick<PortDefinition, 'internalDiameter' | 'outerDiameter' | 'nominalSize'>;
	/** Required for a short catalogue key; must agree with a method-prefixed key. */
	method?: FittingLossModel['kind'];
	/** Required when a catalogue row covers multiple valve types. */
	valveType?: string;
	/** Explicit hydraulic nominal diameter; never inferred from the actual bore. */
	nominalDiameter?: string | Quantity;
	metadata?: ComponentMetadata;
}

const methods: readonly FittingLossModel['kind'][] = ['fixedK', 'twoK', 'threeK', 'equivalentLength'];

/** Resolve the shared key, physical port and source constraints without retaining component builders. */
export function prepareCatalogueComponent(catalogueKey: string, options: CatalogueComponentOptions)
{
	validateOptions(options, ['pipe', 'method', 'valveType', 'nominalDiameter', 'metadata', 'connection', 'nominalSize']);
	const { method, valveType, pipe, metadata, nominalDiameter } = options;
	validateString(catalogueKey, 'catalogueKey');

	if (method !== undefined && !methods.includes(method))
	{
		throw new PipeError('Unknown fitting loss method', { code: 'INVALID_LOSS', field: 'method', value: method, allowedValues: methods });
	}

	const separator = catalogueKey.indexOf('/');

	if (separator < 0 && method === undefined)
	{
		const alternatives = fittingCatalogue.filter(entry => entry.catalogueKey.endsWith('/' + catalogueKey)).map(entry => entry.catalogueKey);

		throw new PipeError('A short catalogue key requires an explicit method', {
			code: 'INVALID_LOSS', field: 'catalogueKey', value: catalogueKey, allowedValues: alternatives,
		});
	}

	if (separator >= 0 && method !== undefined && catalogueKey.slice(0, separator) !== method)
	{
		throw new PipeError('Method conflicts with the catalogue key prefix', { code: 'INVALID_LOSS', field: 'method', value: method });
	}

	const key = separator < 0 ? `${method}/${catalogueKey}` : catalogueKey;

	if (key.startsWith('areaChange/'))
	{
		throw new PipeError('Area changes require explicit inlet, outlet and component geometry', { code: 'INVALID_COMPONENT', field: 'catalogueKey', value: key });
	}

	const entry = getFitting(key);
	const geometry = entry.geometry;

	if (valveType !== undefined)
	{
		validateString(valveType, 'valveType', 'INVALID_COMPONENT');

		if (entry.category !== 'valve')
		{
			throw new PipeError('valveType is only valid for valves', { code: 'INVALID_COMPONENT', field: 'valveType', value: valveType });
		}
	}

	// A single source-stated connection can be filled in; alternatives remain unspecified.
	const connection = options.connection === undefined ? (geometry?.connections?.length === 1 ? geometry.connections[0] : undefined) : options.connection;
	const port = Port.fromPipe(pipe, { connection, nominalSize: options.nominalSize });

	return { entry, port, valveType, nominalDiameter, metadata };
}

/** Build only inline geometry so segment consumers do not retain the tee builder. */
export function constructInlineCatalogueComponent({ entry, port, valveType, nominalDiameter, metadata }: ReturnType<typeof prepareCatalogueComponent>): Elbow | Valve | TwoPortComponent
{
	const key = entry.catalogueKey;
	const geometry = entry.geometry;
	const common = { catalogueKey: key, nominalDiameter, metadata };

	switch (entry.category)
{
		case 'elbow':
			return new Elbow({
				...common,
				port,
				angle: geometry?.angle,
				bendRadius: geometry?.bendRadiusRatio === undefined ? undefined : port.internalDiameter.mul(geometry.bendRadiusRatio)
			});
		case 'valve': {
			const types = geometry?.valveTypes;
			const selectedType = valveType ?? (types?.length === 1 ? types[0] : undefined);

			if (selectedType === undefined || (types !== undefined && !types.includes(selectedType)))
			{
				throw new PipeError('Select a valveType supported by the catalogue row', {
					code: 'INVALID_COMPONENT', field: 'valveType', value: valveType, allowedValues: types,
				});
			}

			return new Valve({
				...common,
				inlet: port,
				valveType: selectedType,
				boreDiameter: geometry?.boreRatio === undefined ? undefined : port.internalDiameter.mul(geometry.boreRatio)
			});
		}
		case 'tee':
			throw new PipeTypeError('A tee requires explicit network connections; a segment accepts only inline components', {
				code: 'INVALID_COMPONENT', field: 'catalogueKey', value: key,
			});
		case 'joiner':
		case 'meter': {
			const hydraulics = catalogueHydraulics(common, entry.category);
			checkCatalogueGeometry(hydraulics, { port });

			return new TwoPortComponent({ kind: entry.category, inlet: port, metadata, hydraulics });
		}
		default:
			throw new PipeError('Catalogue category requires explicit component geometry', { code: 'INVALID_COMPONENT', field: 'catalogueKey', value: key });
	}
}

/** Internal segment factory; three-port entries are rejected before attachment. */
export function createInlineComponentFromCatalogue(catalogueKey: string, options: CatalogueComponentOptions): Elbow | Valve | TwoPortComponent
{
	return constructInlineCatalogueComponent(prepareCatalogueComponent(catalogueKey, options));
}
