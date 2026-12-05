import { PipeTypeError } from '../errors.js';
import type { HydraulicCharacteristicsInput, HydraulicModelSetInput } from '../losses/types.js';
import type { EquipmentPerformanceInput } from './performance.js';
import type { ExclusiveOptions } from './option-types.js';

type Sources = { hydraulics: HydraulicCharacteristicsInput; hydraulicModels: HydraulicModelSetInput; performance: EquipmentPerformanceInput };

/** Narrow structural definitions and forwarded options without discarding conflicting sources. */
export function equipmentOptions(input: Partial<Sources>): ExclusiveOptions<Sources>
{
	const { hydraulics, hydraulicModels, performance } = input;

	if ([hydraulics, hydraulicModels, performance].filter(value => value !== undefined).length > 1)
	{
		throw new PipeTypeError('Provide hydraulics, hydraulicModels or performance, not more than one', {
			code: 'INVALID_LOSS', field: 'hydraulics', value: hydraulics,
		});
	}

	if (hydraulics !== undefined)
	{
		return { hydraulics };
	}

	if (hydraulicModels !== undefined)
	{
		return { hydraulicModels };
	}

	if (performance !== undefined)
	{
		return { performance };
	}

	return {};
}
