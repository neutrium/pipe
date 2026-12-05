import { Quantity } from '@neutrium/quantity';
import type { Quantity as AnyQuantity } from '@neutrium/quantity/factory';
import { isQuantity } from '@neutrium/quantity/guards.js';
import { MathError, normalizeCurveSpecification } from '@neutrium/math/definitions';
import type { CurveSpecification } from '@neutrium/math/definitions';
import { snapshotMetadata } from '../internal/readonly.js';
import type { ComponentMetadata } from '../components/Component.js';
import { performanceFields, performanceFlowPath } from '../internal/performance-validation.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { validateObject } from '../internal/validation.js';

/** x is opening fraction (0–1); y is the named coefficient. Domain and extrapolation are stored in definition. */
export type ValveCharacteristicInput =
	| { readonly kind: 'k'; readonly definition: CurveSpecification; readonly referencePort: string }
	| { readonly kind: 'cv' | 'kv'; readonly definition: CurveSpecification;
		/** Reference water density for the coefficient convention, e.g. '1000 kg/m3'. Required, never inferred. */
		readonly referenceDensity: string | AnyQuantity<any> };
export type ValveCharacteristic =
	| Extract<ValveCharacteristicInput, { kind: 'k' }>
	| { readonly kind: 'cv' | 'kv'; readonly definition: CurveSpecification; readonly referenceDensity: Quantity };

export interface ValvePerformanceInput
{
	readonly kind: 'valve';
	/** Reference path; the characteristic describes bidirectional incompressible resistance. */
	readonly flowPath: readonly [string, string];
	readonly characteristic: ValveCharacteristicInput;
}
export interface ValvePerformance extends Omit<ValvePerformanceInput, 'characteristic'>
{
	readonly characteristic: ValveCharacteristic;
}

/** Validate and detach data without fitting or evaluating a hydraulic model. */
export function normalizeValvePerformance(input: ValvePerformanceInput, ports: Readonly<Record<string, unknown>>): ValvePerformance
{
	const data = snapshotMetadata(input as unknown as ComponentMetadata, 'performance') as unknown as ValvePerformanceInput;
	return normalizeValvePerformanceData(data, ports);
}

/** @internal Input has already been detached without invoking accessors. */
export function normalizeValvePerformanceData(data: ValvePerformanceInput, ports: Readonly<Record<string, unknown>>): ValvePerformance
{
	performanceFields('valve', data, ['kind', 'flowPath', 'characteristic'], 'performance');

	if (data.kind !== 'valve')
	{
		throw new PipeTypeError('Expected valve performance', { code: 'INVALID_INPUT', field: 'performance.kind', value: data.kind });
	}

	const flowPath = performanceFlowPath('valve', data.flowPath, ports);

	const field = 'performance.characteristic';
	validateObject(data.characteristic, field);
	const c = data.characteristic;

	if (!['k', 'cv', 'kv'].includes(c.kind))
	{
		throw new PipeTypeError('Expected k, cv or kv characteristic', { code: 'INVALID_INPUT', field: `${field}.kind`, value: c.kind });
	}

	performanceFields('valve', c, ['kind', 'definition', ...(c.kind === 'k' ? ['referencePort'] : ['referenceDensity'])], field);
	let definition: CurveSpecification;

	try
	{
		definition = normalizeCurveSpecification(c.definition);
	}
	catch (cause)
	{
		throw new PipeTypeError('Invalid valve curve specification', { code: 'INVALID_INPUT', field: `${field}.definition${cause instanceof MathError && cause.field ? '.' + cause.field : ''}`, value: c.definition, cause });
	}

	if (definition.kind === 'interpolation' || definition.kind === 'fit')
	{
		definition.points.forEach((point, i) => {
			if (new Quantity(point[1]).lt(0))
			{
				throw new PipeRangeError('Valve observations must be nonnegative', { code: 'INVALID_INPUT', field: `${field}.definition.points.${i}.1`, value: point[1] });
			}
		});
	}

	const domain = definition.domain!;

	if (new Quantity(domain[0]).lt(0) || new Quantity(domain[1]).gt(1))
	{
		throw new PipeRangeError('Valve curve domain must be within opening fractions 0–1', { code: 'INVALID_INPUT', field: `${field}.definition.domain`, value: domain });
	}

	let characteristic: ValveCharacteristic;

	if (c.kind === 'k')
	{
		if (!flowPath.includes(c.referencePort))
		{
			throw new PipeTypeError('Reference port must belong to the valve flow path', { code: 'INVALID_PORT', field: `${field}.referencePort`, value: c.referencePort });
		}

		characteristic = Object.freeze({ kind: c.kind, definition, referencePort: c.referencePort });
	}
	else
	{
		const path = `${field}.referenceDensity`;

		if (typeof c.referenceDensity !== 'string' && !isQuantity(c.referenceDensity))
		{
			throw new PipeTypeError('Reference density requires units', { code: 'INVALID_INPUT', field: path, value: c.referenceDensity });
		}

		let density: Quantity;

		try
		{
			density = new Quantity(c.referenceDensity);
		}
		catch (cause)
		{
			throw new PipeTypeError('Invalid reference density', { code: 'INVALID_INPUT', field: path, value: c.referenceDensity, cause });
		}

		if (!density.isCompatible('kg/m3'))
		{
			throw new PipeTypeError('Reference density requires density units', { code: 'INVALID_DIMENSION', field: path, value: c.referenceDensity });
		}

		if (!density.scalar.isFinite() || density.lte(0))
		{
			throw new PipeRangeError('Reference density must be finite and positive', { code: 'INVALID_INPUT', field: path, value: c.referenceDensity });
		}

		characteristic = Object.freeze({ kind: c.kind, definition, referenceDensity: density });
	}

	return Object.freeze({ kind: 'valve', flowPath, characteristic });
}
