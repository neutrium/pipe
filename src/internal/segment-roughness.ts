import type { Quantity } from '@neutrium/quantity';
import type { PipeDefinition } from '../pipes/PipeDefinition.js';
import { nonNegativeLength, positiveLength } from '../validation.js';
import { PipeRangeError } from '../errors.js';

export function segmentRoughness(value: string | Quantity | undefined, pipe: PipeDefinition): Quantity | undefined
{
	if (value === undefined)
	{
		return undefined;
	}

	const roughness = nonNegativeLength(value, 'roughness', 'Absolute roughness');
	const bore = positiveLength(pipe?.internalDiameter, 'pipe.internalDiameter', 'Pipe bore');

	if (roughness.gte(bore))
	{
		throw new PipeRangeError('Absolute roughness must be smaller than the pipe bore', {
			code: 'INVALID_GEOMETRY', field: 'roughness', value,
		});
	}

	return roughness;
}
