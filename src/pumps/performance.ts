import { normalizePumpCurve } from './curves.js';
import type { PumpCurveInput, PumpCurve } from './curves.js';
export type { PumpCurvePointInput, PumpCurveInput, PumpCurve, PumpCurveDefinitionInput } from './curves.js';
import type { ComponentMetadata } from '../components/Component.js';
import { snapshotMetadata } from '../internal/readonly.js';
import { validateNumber } from '../internal/validation.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { performanceFields, performanceFlowPath } from '../internal/performance-validation.js';

/** Reference-speed equipment data. Actual speed and operating state belong to a simulation. */
export interface PumpPerformanceInput
{
	readonly kind: 'pump';
	readonly flowPath: readonly [string, string];
	readonly curve: PumpCurveInput;
	/** Optional constant hydraulic-to-shaft efficiency, in (0, 1]. */
	readonly efficiency?: number;
}
export interface PumpPerformance extends Omit<PumpPerformanceInput, 'curve'>
{
	readonly curve: PumpCurve;
}

/**
 * Validate physical data without imposing an evaluator's curve shape or minimum
 * operating range. Unit-bearing samples become sorted generic linear interpolation
 * data; non-monotone heads and curves without a shutoff sample remain supported.
 */
export function normalizePumpPerformance(input: PumpPerformanceInput, ports: Readonly<Record<string, unknown>>): PumpPerformance
{
	const data = snapshotMetadata(input as unknown as ComponentMetadata, 'performance') as unknown as PumpPerformanceInput;
	return normalizePumpPerformanceData(data, ports);
}

/** @internal Input has already been detached without invoking accessors. */
export function normalizePumpPerformanceData(data: PumpPerformanceInput, ports: Readonly<Record<string, unknown>>): PumpPerformance
{
	performanceFields('pump', data, ['kind', 'flowPath', 'curve', 'efficiency'], 'performance');

	if (data.kind !== 'pump')
	{
		throw new PipeTypeError('Expected pump performance', { code: 'INVALID_INPUT', field: 'performance.kind', value: data.kind });
	}

	const flowPath = performanceFlowPath('pump', data.flowPath, ports);

	const curve = normalizePumpCurve(data.curve);

	if (data.efficiency !== undefined)
	{
		validateNumber(data.efficiency, 'performance.efficiency', 'INVALID_INPUT');

		if (data.efficiency <= 0 || data.efficiency > 1)
		{
			throw new PipeRangeError('Efficiency must be in (0, 1]', { code: 'INVALID_INPUT', field: 'performance.efficiency', value: data.efficiency });
		}
	}

	return Object.freeze({
		kind: 'pump',
		flowPath,
		curve,
		...(data.efficiency === undefined ? {} : { efficiency: data.efficiency })
	});
}
