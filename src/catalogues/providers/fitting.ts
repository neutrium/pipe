import { Component } from '../../components/Component.js';
import { Port } from '../../connections/Port.js';
import { PipeError } from '../../errors.js';
import { validateOptions } from '../../internal/options.js';
import { validateString } from '../../internal/validation.js';
import type { CatalogueEntry, HydraulicCharacteristicsInput } from '../../losses/types.js';
import { checkCatalogueGeometry } from '../geometry.js';
import type { ComponentCatalogueProvider } from '../core.js';

/** Internal adapter: consumes only its supplied table and never looks up a global catalogue. */
export function fittingProvider(method: string, entries: readonly CatalogueEntry[]): ComponentCatalogueProvider
{
	const rows = new Map(entries.map(entry => [entry.catalogueKey.slice(method.length + 1), entry]));

	return Object.freeze({ method, keys: Object.freeze([...rows.keys()]), create(key, options) {
		validateOptions(options, ['pipe', 'valveType', 'nominalDiameter', 'metadata', 'connection', 'nominalSize']);
		const entry = rows.get(key);

		if (!entry)
		{
			throw new PipeError('Unknown component catalogue key', { code: 'UNKNOWN_CATALOGUE_KEY', field: 'catalogueKey', value: key });
		}

		const geometry = entry.geometry;
		const connection = options.connection ?? (geometry?.connections?.length === 1 ? geometry.connections[0] : undefined);
		const port = Port.fromPipe(options.pipe, { connection, nominalSize: options.nominalSize });
		const flowPath = geometry?.flowPath ?? ['inlet', 'outlet'] as const;
		const hydraulics: HydraulicCharacteristicsInput = {
			...entry,
			flowPath,
			referencePort: flowPath[0],
			...(options.nominalDiameter === undefined ? {} : { nominalDiameter: options.nominalDiameter })
		};

		if (options.valveType !== undefined)
		{
			validateString(options.valveType, 'valveType', 'INVALID_COMPONENT');

			if (entry.category !== 'valve')
			{
				throw new PipeError('valveType is only valid for valves', { code: 'INVALID_COMPONENT', field: 'valveType', value: options.valveType });
			}
		}

		const common = { kind: entry.category, metadata: options.metadata, hydraulics };

		switch (entry.category)
		{
			case 'elbow': {
				const angle = geometry?.angle ?? 90;
				const bendRadius = geometry?.bendRadiusRatio === undefined ? undefined : port.internalDiameter.mul(geometry.bendRadiusRatio);
				checkCatalogueGeometry(hydraulics, { port, angle, bendRadius });

				return Object.freeze(Object.assign(new Component({ ...common, ports: { inlet: port, outlet: port } }), { angle, bendRadius }));
			}
			case 'valve': {
				const types = geometry?.valveTypes;
				const valveType = options.valveType ?? (types?.length === 1 ? types[0] : undefined);
				if (valveType === undefined || (types !== undefined && !types.includes(valveType)))
				{
					throw new PipeError('Select a valveType supported by the catalogue row', { code: 'INVALID_COMPONENT', field: 'valveType', value: options.valveType, allowedValues: types });
				}

				const boreDiameter = geometry?.boreRatio === undefined ? undefined : port.internalDiameter.mul(geometry.boreRatio);
				checkCatalogueGeometry(hydraulics, { port, valveType, boreDiameter });

				return Object.freeze(Object.assign(new Component({ ...common, ports: { inlet: port, outlet: port } }), { valveType, boreDiameter, faceToFaceLength: undefined }));
			}
			case 'tee': {
				const branchAngle = geometry?.angle ?? 90;
				checkCatalogueGeometry(hydraulics, { port, angle: branchAngle });

				return Object.freeze(Object.assign(new Component({ ...common, ports: { run1: port, run2: port, branch: port } }), { branchAngle }));
			}
			case 'joiner':
			case 'meter': {
				checkCatalogueGeometry(hydraulics, { port });

				return Object.freeze(new Component({ ...common, ports: { inlet: port, outlet: port } }));
			}
			default:
				throw new PipeError('Catalogue category requires explicit geometry', { code: 'INVALID_COMPONENT', field: 'catalogueKey', value: entry.catalogueKey });
		}
	} } satisfies ComponentCatalogueProvider);
}
