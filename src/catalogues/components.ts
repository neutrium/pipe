import { getFitting, getAreaChange } from './lookup.js';
import { PipeError } from '../errors.js';
import type { CatalogueLossOptions, FittingCategory, HydraulicCharacteristicsInput } from '../losses/types.js';

function invalid(message: string, value: unknown): never
{
	throw new PipeError(message, { code: 'INVALID_LOSS', field: 'catalogueKey', value });
}

/** Resolve once at construction; tables remain outside generic Component and Pipe. */
export function catalogueHydraulics(options: CatalogueLossOptions, category: FittingCategory): HydraulicCharacteristicsInput | undefined
{
	const { catalogueKey, hydraulics, hydraulicModels, nominalDiameter } = options;

	if ([catalogueKey, hydraulics, hydraulicModels].filter(v => v !== undefined).length > 1)
	{
		invalid('Provide exactly one of catalogueKey, hydraulics or hydraulicModels', options);
	}

	if (catalogueKey === undefined)
	{
		if (nominalDiameter !== undefined)
		{
			invalid('Use hydraulics.nominalDiameter for custom data', nominalDiameter);
		}

		return hydraulics;
	}

	if (hydraulics !== undefined)
	{
		invalid('Provide catalogueKey or custom hydraulics, not both', catalogueKey);
	}

	const entry = category === 'areaChange' ? getAreaChange(catalogueKey) : getFitting(catalogueKey);

	if (entry.category !== category)
	{
		invalid('Catalogue category does not match component', catalogueKey);
	}

	const flowPath = entry.geometry?.flowPath ?? ['inlet', 'outlet'] as const;

	return { ...entry, flowPath, referencePort: flowPath[0], ...(nominalDiameter === undefined ? {} : { nominalDiameter }) };
}

export { checkCatalogueGeometry } from './geometry.js';
