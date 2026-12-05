import type { ComponentMetadata } from './Component.js';
import type { Quantity } from '@neutrium/quantity';
import { isQuantity } from '@neutrium/quantity/guards.js';
import { validateObject, validateString } from '../internal/validation.js';
import { PipeTypeError } from '../errors.js';

/** Serializable custom equipment law. Interpretation and supported formulations belong to the consuming solver. */
export interface CustomPerformance
{
	readonly kind: 'custom';
	/** Application-owned identifier; use a namespace such as acme/filter. */
	readonly model: string;
	readonly version: number;
	/** Ordered physical port roles. A two-port evaluator uses positive flow from the first to the second. */
	readonly ports: readonly string[];
	readonly parameters: ComponentMetadata;
}

/** @internal Input has already been detached without invoking accessors. */
export function normalizeCustomPerformance(data: CustomPerformance, ports: Readonly<Record<string, unknown>>): CustomPerformance
{
	for (const key of Reflect.ownKeys(data))
	{
		if (typeof key !== 'string' || !['kind', 'model', 'version', 'ports', 'parameters'].includes(key))
		{
			throw new PipeTypeError('Unknown custom performance field', { code: 'INVALID_INPUT', field: `performance.${String(key)}`, value: key });
		}
	}

	validateString(data.model, 'performance.model');

	if (!Number.isSafeInteger(data.version) || data.version < 1)
	{
		throw new PipeTypeError('Expected a positive safe integer version', { code: 'INVALID_INPUT', field: 'performance.version', value: data.version });
	}

	if (!Array.isArray(data.ports) || data.ports.length < 2 || data.ports.length !== Object.keys(ports).length ||
		new Set(data.ports).size !== data.ports.length || data.ports.some(name => typeof name !== 'string' || !Object.hasOwn(ports, name)))
	{
		throw new PipeTypeError('List every component port exactly once, with at least two ports', { code: 'INVALID_PORT', field: 'performance.ports', value: data.ports });
	}

	validateObject(data.parameters, 'performance.parameters');
	// normalizePerformance already detached/froze the graph. Check persistence without importing a serializer.
	serializable(data.parameters, new Set(), 0);
	const parameters = data.parameters;

	return Object.freeze({ kind: 'custom', model: data.model, version: data.version, ports: Object.freeze([...data.ports]), parameters });
}

function serializable(value: unknown, active: Set<object>, depth: number): void
{
	const invalid = (): never => { throw new PipeTypeError('Custom parameters require finite serializable data without cycles or symbols, within 256 nesting levels', {
		code: 'INVALID_INPUT', field: 'performance.parameters', value,
	}); };

	if (depth > 256 || typeof value === 'symbol' || typeof value === 'function' || typeof value === 'number' && !Number.isFinite(value))
	{
		invalid();
	}

	if (value === null || typeof value !== 'object')
	{
		return;
	}

	if (isQuantity(value))
	{
		if (!(value as Quantity).scalar.isFinite())
		{
			invalid();
		 }

		 return;
	}

	if (active.has(value))
	{
		invalid();
	}

	active.add(value);

	for (const key of Reflect.ownKeys(value))
	{
		if (typeof key !== 'string')
		{
			invalid();
		}

		if (Array.isArray(value) && key === 'length')
		{
			continue;
		}

		const descriptor = Object.getOwnPropertyDescriptor(value, key)!;

		if (!descriptor.enumerable || !('value' in descriptor))
		{
			invalid();
		}

		if (Array.isArray(value) && (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length))
		{
			invalid();
		}

		serializable(descriptor.value, active, depth + 1);
	}

	active.delete(value);
}
