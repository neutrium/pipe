import { Quantity } from '@neutrium/quantity';
import { PipeError, PipeTypeError } from '../errors.js';
import { snapshotMetadata } from '../internal/readonly.js';
import { validateObject, validateString, validateNumber } from '../internal/validation.js';
import { asmeSizes } from '../internal/asmeSizes.js';
import { validatePortDefinition } from '../internal/ports.js';
import { lengthQuantity } from '../validation.js';
import type { ComponentMetadata } from '../components/Component.js';
import type { PortDefinition } from '../connections/Port.js';
import type { HydraulicCharacteristics, HydraulicCharacteristicsInput, HydraulicLossModel, LossSpecification, HydraulicReference } from './types.js';
import { NormalizedCache } from './cache.js';

const normalizedHydraulics = new NormalizedCache<HydraulicCharacteristicsInput>();

export function invalid(field: string, value: unknown, message: string): never
{
	throw new PipeError(message, { code: 'INVALID_LOSS', field, value });
}

/** Validate and detach characteristics, including structural/custom definitions. */
export function prepareHydraulics(input: HydraulicCharacteristicsInput, ports: Readonly<Record<string, PortDefinition>>): HydraulicCharacteristics
{
	validateObject(input, 'hydraulics', 'INVALID_LOSS');
	validateObject(ports, 'ports', 'INVALID_PORT');

	if (normalizedHydraulics.matches(input, ports))
	{
		return input as HydraulicCharacteristics;
	}

	// Reject accessors/non-data objects and snapshot before reading fields.
	const value = snapshotMetadata(input as unknown as ComponentMetadata, 'hydraulics') as unknown as HydraulicCharacteristicsInput;
	const allowed = ['name', 'loss', 'catalogueKey', 'category', 'source', 'notes', 'referencePort', 'flowPath', 'nominalDiameter', 'direction', 'reference', 'geometry', 'applicability'];

	for (const key of Reflect.ownKeys(value))
	{
		if (!allowed.includes(String(key)) || typeof key === 'symbol')
		{
			invalid('hydraulics', key, 'Unknown characteristic field');
		}
	}

	normalizeLossSpecification(Object.fromEntries(lossSpecificationKeys.filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]])) as unknown as LossSpecification<HydraulicLossModel>);
	const loss = value.loss;

	function port(name: string, field: string): PortDefinition
	{
		validateString(name, field, 'INVALID_LOSS');

		if (!Object.hasOwn(ports, name))
		{
			invalid(field, name, 'Unknown reference/path port');
		}

		return validatePortDefinition(ports[name]!, 'ports.' + name);
	}

	const reference = port(value.referencePort, 'hydraulics.referencePort');

	if (!Array.isArray(value.flowPath) || value.flowPath.length !== 2 || value.flowPath[0] === value.flowPath[1])
	{
		invalid('hydraulics.flowPath', value.flowPath, 'Expected two distinct port names');
	}

	Array.from(value.flowPath).forEach((name, i) => port(name, `hydraulics.flowPath[${i}]`));

	if (!value.flowPath.includes(value.referencePort))
	{
		invalid('hydraulics.referencePort', value.referencePort, 'Reference port must belong to the selected path');
	}

	if (value.direction !== undefined && value.direction !== 'both' && value.direction !== 'forward')
	{
		invalid('hydraulics.direction', value.direction, 'Expected both or forward');
	}

	let referenceSection: HydraulicReference | undefined;
	const inputReference = value.reference;

	if (inputReference?.kind === 'port')
	{
		referenceSection = inputReference;
	}
	else if (inputReference?.kind === 'section')
	{
		referenceSection = inputReference as HydraulicReference;
	}
	else if (inputReference !== undefined)
	{
		invalid('hydraulics.reference', inputReference, 'Unknown reference kind');
	}

	if (referenceSection !== undefined)
	{
		validateObject(referenceSection, 'hydraulics.reference', 'INVALID_LOSS');

		if (referenceSection.kind === 'port')
		{
			keys(referenceSection, ['kind', 'port'], 'hydraulics.reference');
			port(referenceSection.port, 'hydraulics.reference.port');

			if (referenceSection.port !== value.referencePort)
			{
				invalid('hydraulics.reference', referenceSection, 'Port reference must agree with referencePort');
			}
		}
		else if (referenceSection.kind === 'section')
		{
			keys(referenceSection, ['kind', 'section'], 'hydraulics.reference');
			const section = referenceSection.section;
			validateObject(section, 'hydraulics.reference.section', 'INVALID_LOSS');
			keys(section, ['name', 'area', 'hydraulicDiameter'], 'hydraulics.reference.section');
			validateString(section.name, 'hydraulics.reference.section.name', 'INVALID_LOSS');
			let area: Quantity;

			try
			{
				area = new Quantity(section.area);
			}
			catch (cause)
			{
				throw new PipeTypeError('Reference section area must be a valid quantity', {
					code: 'INVALID_LOSS', field: 'hydraulics.reference.section.area', value: section.area, cause,
				});
			}

			if (!area.isCompatible('m2') || !Number.isFinite(Number(area.to('m2').scalar.toString())) || !area.gt('0m2'))
			{
				invalid('hydraulics.reference.section.area', section.area, 'Expected a finite positive area');
			}

			referenceSection = Object.freeze({
				kind: 'section',
				section: Object.freeze({
					name: section.name,
					area,
					hydraulicDiameter: lengthQuantity(section.hydraulicDiameter, 'hydraulics.reference.section.hydraulicDiameter')
				})
			});
		}
		else
		{
			invalid('hydraulics.reference.kind', referenceSection, 'Unknown reference kind');
		}
	}

	let nominalDiameter = value.nominalDiameter === undefined ? undefined : lengthQuantity(value.nominalDiameter, 'hydraulics.nominalDiameter');

	if (loss.kind === 'threeK' && nominalDiameter === undefined)
	{
		const nominal = reference.nominalSize;

		if (nominal?.system === 'NPS')
		{
			nominalDiameter = new Quantity(nominal.value, 'in');
		}

		if (nominal?.system === 'DN')
		{
			const row = asmeSizes.find(row => row[0] === nominal.value);

			if (row)
			{
				nominalDiameter = new Quantity(row[1], 'in');
			}
		}

		if (!nominalDiameter)
		{
			invalid('hydraulics.nominalDiameter', nominal, '3K requires a DN/NPS port or an explicit nominal diameter');
		}
	}

	if (loss.kind !== 'threeK' && nominalDiameter !== undefined)
	{
		invalid('hydraulics.nominalDiameter', nominalDiameter, 'Nominal diameter applies only to 3K');
	}

	const { nominalDiameter: suppliedNominal, reference: suppliedReference, ...data } = value;
	const result = Object.freeze({ ...data, ...(referenceSection === undefined ? {} : { reference: referenceSection }), ...(nominalDiameter === undefined ? {} : { nominalDiameter }) });
	normalizedHydraulics.remember(result, ports);

	return result;
}

export const lossSpecificationKeys = Object.freeze(['name', 'loss', 'catalogueKey', 'category', 'source', 'notes', 'geometry', 'applicability'] as const);

/** Validate and snapshot a loss specification without a component or catalogue lookup. */
export function normalizeLossSpecification<M extends HydraulicLossModel>(input: LossSpecification<M>): LossSpecification<M>
{
	validateObject(input, 'hydraulics', 'INVALID_LOSS');
	const value = snapshotMetadata(input as unknown as ComponentMetadata, 'hydraulics') as unknown as LossSpecification<M>;
	keys(value, lossSpecificationKeys, 'hydraulics');
	validateString(value.name, 'hydraulics.name', 'INVALID_LOSS');
	validateObject(value.loss, 'hydraulics.loss', 'INVALID_LOSS');
	const models: Record<string, readonly string[]> = {
		fixedK: ['k'], twoK: ['k1', 'kInfinity'], threeK: ['k1', 'kInfinity', 'kD', 'diameterUnit'],
		equivalentLength: ['lengthToDiameter'], squareReduction: [], taperedReduction: [], roundedReduction: [],
		thinOrifice: [], thickOrifice: [], squareExpansion: [], taperedExpansion: [], roundedExpansion: [],
	};
	const loss = value.loss as unknown as Record<string, unknown>;
	validateString(loss.kind, 'hydraulics.loss.kind', 'INVALID_LOSS');

	if (!Object.hasOwn(models, loss.kind))
	{
		invalid('hydraulics.loss.kind', loss.kind, 'Unsupported loss model');
	}

	const fields = models[loss.kind]!;

	for (const key of Reflect.ownKeys(loss))
	{
		if (key !== 'kind' && !fields.includes(String(key)))
		{
			invalid('hydraulics.loss', key, 'Unknown coefficient');
		}
	}

	for (const key of fields)
	{
		if (key === 'diameterUnit')
		{
			if (loss[key] !== 'in' && loss[key] !== 'mm')
			{
				invalid('hydraulics.loss.diameterUnit', loss[key], '3K diameter unit must be in or mm');
			}
		}
		else
		{
			validateNumber(loss[key], 'hydraulics.loss.' + key, 'INVALID_LOSS');

			if ((loss[key] as number) < 0)
			{
				invalid('hydraulics.loss.' + key, loss[key], 'Coefficients must be nonnegative');
			}
		}
	}

	if (value.catalogueKey !== undefined)
	{
		validateString(value.catalogueKey, 'hydraulics.catalogueKey', 'INVALID_LOSS');
	}

	if (value.category !== undefined && !['elbow', 'tee', 'valve', 'joiner', 'meter', 'areaChange'].includes(value.category))
	{
		invalid('hydraulics.category', value.category, 'Unsupported category');
	}

	if (value.source !== undefined)
	{
		validateObject(value.source, 'hydraulics.source', 'INVALID_LOSS');

		for (const key of Reflect.ownKeys(value.source)) if (!['title', 'url', 'section', 'accessed', 'revision', 'tableRow'].includes(String(key)))
		{
			invalid('hydraulics.source', key, 'Unknown source field');
		}

		for (const field of ['title', 'url', 'section', 'accessed', 'revision'] as const)
		{
			validateString(value.source[field], 'hydraulics.source.' + field, 'INVALID_LOSS');
		}

		if (value.source.tableRow !== undefined && (!Number.isSafeInteger(value.source.tableRow) || value.source.tableRow < 1))
		{
			invalid('hydraulics.source.tableRow', value.source.tableRow, 'Source row must be a positive integer');
		}
	}

	if (value.notes !== undefined)
	{
		if (!Array.isArray(value.notes))
		{
			invalid('hydraulics.notes', value.notes, 'Notes must be an array');
		}

		Array.from(value.notes).forEach((note, i) => validateString(note, `hydraulics.notes[${i}]`, 'INVALID_LOSS'));
	}

	validateDetails(value);

	return value;
}

function keys(value: object, allowed: readonly string[], field: string): void
{
	for (const key of Reflect.ownKeys(value))
	{
		if (typeof key !== 'string' || !allowed.includes(key))
		{
			invalid(field, key, 'Unknown field');
		}
	}
}

function range(value: unknown, field: string): void
{
	validateObject(value, field, 'INVALID_LOSS');
	keys(value as object, ['min', 'max'], field);
	const v = value as { min?: number; max?: number };

	if (v.min === undefined && v.max === undefined)
	{
		invalid(field, value, 'Range needs a bound');
	}

	for (const bound of ['min', 'max'] as const) if (v[bound] !== undefined)
	{
		validateNumber(v[bound], field + '.' + bound, 'INVALID_LOSS');

		if (v[bound]! < 0)
		{
			invalid(field, value, 'Range must be nonnegative');
		}
	}

	if (v.min !== undefined && v.max !== undefined && v.min > v.max)
	{
		invalid(field, value, 'Inverted range');
	}
}

function validateDetails(value: LossSpecification<HydraulicLossModel>): void
{
	const g = value.geometry;

	if (g !== undefined)
	{
		validateObject(g, 'hydraulics.geometry', 'INVALID_LOSS');
		keys(g, ['connections', 'angle', 'bendRadiusRatio', 'valveTypes', 'boreRatio', 'style', 'flowPath'], 'hydraulics.geometry');

		for (const key of ['connections', 'valveTypes', 'flowPath'] as const)
		{
			if (g[key] !== undefined)
			{
				const list = g[key]!;

				if (!Array.isArray(list) || list.length === 0)
				{
					invalid('hydraulics.geometry.' + key, list, 'Expected nonempty array');
				}

				Array.from(list).forEach(v => validateString(v, 'hydraulics.geometry.' + key, 'INVALID_LOSS'));
			}
		}

		if (g.flowPath && (g.flowPath.length !== 2 || g.flowPath[0] === g.flowPath[1]))
		{
			invalid('hydraulics.geometry.flowPath', g.flowPath, 'Expected distinct ports');
		}

		for (const key of ['angle', 'bendRadiusRatio', 'boreRatio'] as const)
		{
			if (g[key] !== undefined)
			{
				validateNumber(g[key], 'hydraulics.geometry.' + key, 'INVALID_LOSS');

				if (g[key]! <= 0 || (key === 'angle' && g[key]! > 180))
				{
					invalid('hydraulics.geometry.' + key, g[key], 'Invalid geometry');
				}
			}
		}

		if (g.style !== undefined)
		{
			validateString(g.style, 'hydraulics.geometry.style', 'INVALID_LOSS');
		}
	}

	const a = value.applicability;

	if (a !== undefined)
	{
		validateObject(a, 'hydraulics.applicability', 'INVALID_LOSS');
		keys(a, ['openingFraction', 'openingAngle', 'reynoldsNumber', 'nominalDiameterMetres', 'regime'], 'hydraulics.applicability');

		for (const key of ['openingFraction', 'openingAngle'] as const)
		{
			if (a[key] !== undefined)
			{
				validateNumber(a[key], 'hydraulics.applicability.' + key, 'INVALID_LOSS');

				if (a[key]! < 0 || a[key]! > (key === 'openingFraction' ? 1 : 180))
				{
					invalid('hydraulics.applicability.' + key, a[key], 'Outside allowed range');
				}
			}
		}

		for (const key of ['reynoldsNumber', 'nominalDiameterMetres'] as const)
		{
			if (a[key] !== undefined)
			{
				range(a[key], 'hydraulics.applicability.' + key);
			}
		}

		if (a.regime !== undefined && a.regime !== 'incompressible' && a.regime !== 'compressible')
		{
			invalid('hydraulics.applicability.regime', a.regime, 'Unknown regime');
		}
	}
}
