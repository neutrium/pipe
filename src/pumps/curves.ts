import { Quantity } from '@neutrium/quantity';
import type { Quantity as AnyQuantity } from '@neutrium/quantity/factory';
import { isQuantity } from '@neutrium/quantity/guards.js';
import { MathError, normalizeCurveSpecification } from '@neutrium/math/definitions';
import type { CurveSpecification, Point } from '@neutrium/math/definitions';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { validateObject } from '../internal/validation.js';
import { validateOptions } from '../internal/options.js';

export interface PumpCurvePointInput
{
	readonly flow: string | AnyQuantity<any>;
	readonly head: string | AnyQuantity<any>;
}

/** Numeric x = flow / flowScale; physical head = numeric y * headScale. Fitting is deferred. */
export interface PumpCurveDefinitionInput
{
	readonly definition: CurveSpecification;
	readonly flowScale: string | AnyQuantity<any>;
	readonly headScale: string | AnyQuantity<any>;
}

/** Canonical stored curve: a generic math specification with physical axis scales. */
export interface PumpCurve
{
	readonly definition: CurveSpecification;
	readonly flowScale: Quantity;
	readonly headScale: Quantity;
}

/** Unit-bearing sample arrays are a convenience input, normalized to linear interpolation. */
export type PumpCurveInput = readonly PumpCurvePointInput[] | PumpCurveDefinitionInput;

/** Validate a physical flow for evaluation using the same contract as curve samples. */
export function pumpFlow(value: unknown): Quantity
{
	return dimension(value, 'm3/s', 'flow');
}

export function pumpHead(value: unknown): Quantity
{
	return dimension(value, 'm', 'head');
}

function dimension(value: unknown, unit: string, field: string, positive = false): Quantity
{
	if (typeof value !== 'string' && !isQuantity(value))
	{
		throw new PipeTypeError('Pump data requires units', { code: 'INVALID_INPUT', field, value });
	}

	let quantity: Quantity;

	try
	{
		quantity = new Quantity(value);
	}
	catch (cause)
	{
		throw new PipeTypeError('Invalid pump quantity', { code: 'INVALID_INPUT', field, value, cause });
	}

	if (!quantity.isCompatible(unit))
	{
		throw new PipeTypeError('Incompatible pump units', { code: 'INVALID_DIMENSION', field, value });
	}

	if (!quantity.scalar.isFinite() || (positive ? quantity.lte(0) : quantity.lt(0)))
	{
		throw new PipeRangeError(positive ? 'Curve scales must be finite and positive' : 'Pump data must be finite and nonnegative', { code: 'INVALID_INPUT', field, value });
	}

	return quantity;
}

/** Input has already been detached and checked for accessors by performance normalization. */
export function normalizePumpCurve(input: PumpCurveInput): PumpCurve
{
	const path = 'performance.curve';

	if (Array.isArray(input))
	{
		if (input.length < 2)
		{
			throw new PipeTypeError('Pump interpolation requires at least two samples', { code: 'INVALID_INPUT', field: path, value: input });
		}

		const points: Point[] = Array.from(input, (point, i) => {
			const field = `${path}[${i}]`;
			validateObject(point, field);

			for (const key of Reflect.ownKeys(point)) if (typeof key !== 'string' || !['flow', 'head'].includes(key))
			{
				throw new PipeTypeError('Unknown pump curve point field', { code: 'INVALID_INPUT', field: `${field}.${String(key)}`, value: point });
			}

			const flow = dimension(point.flow, 'm3/s', `${field}.flow`);
			const head = dimension(point.head, 'm', `${field}.head`);

			// Decimal strings retain precision without a round-trip through Number.
			return [flow.to('m3/s').scalar.toString(), head.to('m').scalar.toString()];
		});

		input = { definition: { kind: 'interpolation', method: 'linear', points, extrapolation: 'error' },
			flowScale: '1m3/s', headScale: '1m' };
	}

	validateObject(input, path);

	try
	{
		validateOptions(input, ['definition', 'flowScale', 'headScale']);
	}
	catch (cause)
	{
		if (cause instanceof PipeTypeError)
		{
			throw new PipeTypeError(cause.message, { code: cause.code, field: `${path}.${cause.field}`, value: cause.value, cause });
		}

		throw cause;
	}

	const curve = input as PumpCurveDefinitionInput;
	const flowScale = dimension(curve.flowScale, 'm3/s', `${path}.flowScale`, true);
	const headScale = dimension(curve.headScale, 'm', `${path}.headScale`, true);
	let definition: CurveSpecification;

	try
	{
		definition = normalizeCurveSpecification(curve.definition);
	}
	catch (cause)
	{
		if (cause instanceof MathError)
		{
			throw new PipeTypeError(cause.message, { code: 'INVALID_INPUT', field: `${path}.definition${cause.field ? '.' + cause.field : ''}`, value: curve.definition, cause });
		}

		throw cause;
	}

	function nonnegative(value: string | number, field: string): void
	{
		// Compare decimal strings without rounding through a JS number.
		if (new Quantity(value).lt(0))
		{
			throw new PipeRangeError('Pump coordinates must be nonnegative', { code: 'INVALID_INPUT', field, value });
		}
	}

	if (definition.domain)
	{
		nonnegative(definition.domain[0], `${path}.definition.domain.0`);
	}

	if (definition.kind === 'interpolation' || definition.kind === 'fit')
	{
		definition.points.forEach((point, i) => {
			nonnegative(point[0], `${path}.definition.points.${i}.0`);
			nonnegative(point[1], `${path}.definition.points.${i}.1`);
		});
	}

	return Object.freeze({ definition, flowScale, headScale });
}
