import { Quantity } from '@neutrium/quantity';
import { isQuantity } from '@neutrium/quantity/guards.js';
import { PipeTypeError } from '../errors.js';

/** Tagged data avoids confusing user metadata with quantities or losing undefined/bigint. */
export type SegmentData = null | boolean | string | number |
	{ readonly type: 'undefined' } | { readonly type: 'bigint'; readonly value: string } |
	{ readonly type: 'quantity'; readonly scalar: string; readonly units: string } |
	{ readonly type: 'array'; readonly values: readonly SegmentData[] } |
	{ readonly type: 'record'; readonly entries: readonly (readonly [string, SegmentData])[] };
const snapshots = new WeakMap<object, unknown>();
const maxDepth = 256;

interface EncodingContext
{
	active: Set<object>;
	immutable: boolean
}

function invalid(value: unknown, cause?: unknown): never
{
	throw new PipeTypeError('Segment snapshots require finite data without cycles, accessors, symbols or functions, within 256 nesting levels', {
		code: 'INVALID_INPUT', field: 'segment', value, cause,
	});
}

/** Read only own data properties; never invoke an array iterator or indexed getter. */
function arrayValues(input: unknown): unknown[]
{
	if (!Array.isArray(input))
	{
		invalid(input);
	}

	for (const key of Reflect.ownKeys(input))
	{
		const descriptor = Object.getOwnPropertyDescriptor(input, key)!;

		if (typeof key !== 'string' || !('value' in descriptor))
		{
			invalid(input);
		}

		if (key !== 'length' && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= input.length))
		{
			invalid(input);
		}
	}

	return Array.from({ length: input.length }, (_, i) => Object.getOwnPropertyDescriptor(input, String(i))?.value);
}

function encode(input: unknown, context: EncodingContext, depth: number): SegmentData
{
	if (depth > maxDepth)
	{
		invalid(input);
	}

	if (input === undefined)
	{
		return Object.freeze({ type: 'undefined' });
	}

	if (input === null || typeof input === 'boolean' || typeof input === 'string')
	{
		return input;
	}

	if (typeof input === 'number')
	{
		if (!Number.isFinite(input))
		{
			invalid(input);
		}

		return input;
	}

	if (typeof input === 'bigint')
	{
		return Object.freeze({ type: 'bigint', value: input.toString() });
	}

	if (isQuantity(input))
	{
		if (!(input as Quantity).scalar.isFinite())
		{
			invalid(input);
		}

		return Object.freeze({
			type: 'quantity',
			scalar: String(input.scalar),
			units: input.units()
		});
	}

	if (typeof input !== 'object' || context.active.has(input))
	{
		invalid(input);
	}

	if (!Array.isArray(input) && (Symbol.toStringTag in input || Object.prototype.toString.call(input) !== '[object Object]'))
	{
		invalid(input);
	}

	for (const key of Reflect.ownKeys(input))
	{
		const descriptor = Object.getOwnPropertyDescriptor(input, key)!;

		// Derived, non-enumerable class getters (e.g. reducer taperAngle) are not serialized.
		if (typeof key !== 'string' || ((descriptor.enumerable || Array.isArray(input)) && !('value' in descriptor)))
		{
			invalid(input);
		}
	}

	if (!Object.isFrozen(input))
	{
		context.immutable = false;
	}

	context.active.add(input);

	try
	{
		if (Array.isArray(input))
		{
			return Object.freeze({ type: 'array', values: Object.freeze(arrayValues(input).map(value => encode(value, context, depth + 1))) });
		}

		const entries = Object.keys(input).map(key => Object.freeze([
			key, encode(Object.getOwnPropertyDescriptor(input, key)!.value, context, depth + 1),
		] as const));

		return Object.freeze({ type: 'record', entries: Object.freeze(entries) });
	}
	finally
	{
		context.active.delete(input);
	}
}

export function encodeSegmentData(input: unknown): SegmentData
{
	return encode(input, { active: new Set(), immutable: true }, 0);
}

export function decodeSegmentData(input: unknown): unknown
{
	const active = new Set<object>();

	function decode(input: unknown, depth: number): unknown
	{
		if (depth > maxDepth)
		{
			invalid(input);
		}

		if (input === null || typeof input === 'string' || typeof input === 'boolean')
		{
			return input;
		}

		if (typeof input === 'number' && Number.isFinite(input))
		{
			return input;
		}

		if (!input || typeof input !== 'object' || Array.isArray(input) || active.has(input))
		{
			invalid(input);
		}

		const value = input as Record<string, unknown>;
		const ownKeys = Reflect.ownKeys(value);

		for (const key of ownKeys) if (typeof key !== 'string' || !('value' in Object.getOwnPropertyDescriptor(value, key)!))
		{
			invalid(input);
		}

		function keys(expected: string[]): void
		{
			if (ownKeys.length !== expected.length || ownKeys.some(key => !expected.includes(String(key))))
			{
				invalid(input);
			}
		}

		// Require an own tag before reading it, even on objects with custom prototypes.
		const type = Object.getOwnPropertyDescriptor(value, 'type')?.value;
		active.add(input);

		try
		{
			let result: unknown;

			if(type === 'undefined')
			{
				keys(['type']);

				return undefined;
			}
			else if(type ===  'bigint')
			{
				keys(['type', 'value']);

				if (typeof value.value !== 'string' || !/^-?\d+$/.test(value.value))
				{
					invalid(input);
				}

				return BigInt(value.value);
			}
			else if(type ===  'quantity')
			{
				keys(['type', 'scalar', 'units']);

				if (typeof value.scalar !== 'string' || typeof value.units !== 'string')
				{
					invalid(input);
				}

				let quantity: Quantity;

				try
				{
					quantity = new Quantity(value.scalar, value.units);
				}
				catch (cause)
				{
					invalid(input, cause);
				}

				if (!quantity.scalar.isFinite())
				{
					invalid(input);
				}

				return quantity;
			}
			else if(type ===  'array')
			{
				keys(['type', 'values']);

				result = Object.freeze(arrayValues(value.values).map(item => decode(item, depth + 1)));
			}
			else if(type ===  'record')
			{
				keys(['type', 'entries']);
				const record: Record<string, unknown> = {};

				for (const rawEntry of arrayValues(value.entries))
				{
					const entry = arrayValues(rawEntry);

					if (entry.length !== 2 || typeof entry[0] !== 'string' || Object.hasOwn(record, entry[0]))
					{
						invalid(input);
					}

					Object.defineProperty(record, entry[0], { value: decode(entry[1], depth + 1), enumerable: true });
				}

				result = Object.freeze(record);
			}
			else
			{
				return invalid(input);
			}

			snapshots.set(result as object, result);

			return result;
		}
		finally
		{
			active.delete(input);
		}
	}

	return decode(input, 0);
}

/** Detach data, reusing only validated snapshots or graphs proven immutable during encoding. */
export function snapshotSegmentData<T>(value: T): T
{
	if (value !== null && typeof value === 'object' && snapshots.has(value))
	{
		return snapshots.get(value) as T;
	}

	const context: EncodingContext = { active: new Set(), immutable: true };
	const result = decodeSegmentData(encode(value, context, 0)) as T;

	if (value !== null && typeof value === 'object' && context.immutable && !isQuantity(value))
	{
		snapshots.set(value, result);
	}

	return result;
}
