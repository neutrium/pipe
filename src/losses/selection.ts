import type { HydraulicSelection } from './types.js';
import { snapshotMetadata } from '../internal/readonly.js';
import { validateObject, validateString } from '../internal/validation.js';
import type { ComponentMetadata } from '../components/Component.js';
import { PipeTypeError } from '../errors.js';

/**
 * Validate and detach a physical selection without resolving a correlation.
 * Missing characteristics, ambiguous alternatives and coupled models remain
 * valid source data; the consuming evaluator resolves them when needed.
 */
export function normalizeHydraulicSelection(input: HydraulicSelection, ports: Readonly<Record<string, unknown>>): HydraulicSelection
{
	validateObject(ports, 'ports', 'INVALID_PORT');

	const value = snapshotMetadata(input as ComponentMetadata, 'selection') as HydraulicSelection;

	for (const key of Reflect.ownKeys(value))
	{
		if (key !== 'model' && key !== 'flowPath')
		{
			throw new PipeTypeError('Unknown selection field', {
				code: 'INVALID_LOSS', field: 'selection', value: key,
			});
		}
	}

	if (value.model !== undefined)
	{
		validateString(value.model, 'selection.model', 'INVALID_LOSS');
	}

	if (value.flowPath !== undefined)
	{
		const path = value.flowPath;

		if (!Array.isArray(path) || path.length !== 2 || path[0] === path[1] ||
			Array.from(path).some(name => typeof name !== 'string' || !Object.hasOwn(ports, name))
		){
			throw new PipeTypeError('Select two distinct component ports', {
				code: 'INVALID_PORT', field: 'selection.flowPath', value: path,
			});
		}
	}
	return value;
}
