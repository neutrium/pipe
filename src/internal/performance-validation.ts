import { PipeTypeError } from '../errors.js';
import { normalizeHydraulicSelection } from '../losses/selection.js';
import { validateObject } from './validation.js';

/** Shared checks for detached pump and valve performance data. */
export function performanceFields(kind: 'pump' | 'valve', value: unknown, allowed: readonly string[], field: string): asserts value is Record<string, unknown>
{
	validateObject(value, field);

	for (const key of Reflect.ownKeys(value as object))
	{
		if (typeof key !== 'string' || !allowed.includes(key))
		{
			throw new PipeTypeError(`Unknown ${kind} performance field`, { code: 'INVALID_INPUT', field: `${field}.${String(key)}`, value });
		}
	}
}

export function performanceFlowPath(kind: 'pump' | 'valve', value: readonly [string, string], ports: Readonly<Record<string, unknown>>): readonly [string, string]
{
	let flowPath: readonly [string, string] | undefined;

	try
	{
		flowPath = normalizeHydraulicSelection({ flowPath: value }, ports).flowPath;
	}
	catch (cause)
	{
		throw new PipeTypeError(`Invalid ${kind} flow path`, { code: 'INVALID_PORT', field: 'performance.flowPath', value, cause });
	}

	if (!flowPath)
	{
		throw new PipeTypeError(`${kind === 'pump' ? 'Pump' : 'Valve'} performance requires a flow path`, { code: 'INVALID_PORT', field: 'performance.flowPath', value });
	}

	return flowPath;
}
