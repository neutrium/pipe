import { TwoPortComponent } from '../components/TwoPortComponent.js';
import type { ComponentMetadata } from '../components/Component.js';
import type { PortDefinition } from '../connections/Port.js';
import type { PumpCurveInput, PumpPerformance } from './performance.js';
import { validateOptions } from '../internal/options.js';
import { Curve } from '@neutrium/math/decimal';
import type { Quantity } from '@neutrium/quantity';
import type { Quantity as AnyQuantity } from '@neutrium/quantity/factory';
import { pumpFlow, pumpHead } from './curves.js';
import { MathError } from '@neutrium/math/definitions';
import { PipeRangeError } from '../errors.js';

export interface PumpOptions
{
	readonly inlet: PortDefinition;
	readonly outlet?: PortDefinition;
	readonly curve: PumpCurveInput;
	readonly efficiency?: number;
	readonly metadata?: ComponentMetadata;
}

/** Physical pump with its reference performance attached in one construction call. */
export class Pump extends TwoPortComponent
{
	declare readonly performance: PumpPerformance;
	#curve?: ReturnType<typeof Curve.compile>['curve'];

	constructor(options: PumpOptions)

	{
		validateOptions(options, ['inlet', 'outlet', 'curve', 'efficiency', 'metadata']);

		super({
			kind: 'pump',
			inlet: options.inlet,
			outlet: options.outlet,
			metadata: options.metadata,
			performance: {
				kind: 'pump',
				flowPath: ['inlet', 'outlet'],
				curve: options.curve,
				...(options.efficiency === undefined ? {} : { efficiency: options.efficiency })
			}
		});
	}

	/** Evaluate reference head at a finite, nonnegative unit-bearing flow.
	 * Compiles lazily; fitting and domain/extrapolation errors propagate from the curve.
	 */
	headAt(flow: string | AnyQuantity<any>): Quantity
	{
		const quantity = pumpFlow(flow);
		const { definition, flowScale, headScale } = this.performance.curve;
		const curve = this.#curve ??= Curve.compile(definition).curve;
		const x = quantity.div(flowScale).scalar.toString();
		return headScale.mul(curve.evaluate(x).toString());
	}

	/** Return the unique flow within the reference curve domain for a given head.
	 * Throws if no flow exists or the head corresponds to multiple flows.
	 */
	flowAt(head: string | AnyQuantity<any>): Quantity
	{
		const quantity = pumpHead(head);
		const { definition, flowScale, headScale } = this.performance.curve;
		const curve = this.#curve ??= Curve.compile(definition).curve;
		const target = quantity.div(headScale).scalar.toString();
		let flows: ReturnType<typeof curve.solve>;

		try
		{
			flows = curve.solve(target);
		}
		catch (cause)
		{
			// Math reports a matching constant interval as an invalid inverse target.
			if (!(cause instanceof MathError && cause.code === 'INVALID_INPUT' && cause.field === 'y')) throw cause;
			throw new PipeRangeError('Head corresponds to multiple flows in the curve domain', {
				code: 'INVALID_INPUT', field: 'head', value: target, cause,
			});
		}

		if (flows.length !== 1)
		{
			const message = flows.length ? 'Head corresponds to multiple flows in the curve domain' : 'Head has no flow in the curve domain';
			throw new PipeRangeError(message, { code: 'INVALID_INPUT', field: 'head', value: target });
		}

		return flowScale.mul(flows[0]!.toString());
	}
}
