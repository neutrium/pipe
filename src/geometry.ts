import { Quantity } from '@neutrium/quantity';
import type { Quantity as AnyQuantity } from '@neutrium/quantity/factory';
import { PipeTypeError, PipeRangeError } from './errors.js';
import { validateObject } from './internal/validation.js';
import { positiveLength } from './validation.js';

/** Minimum geometry needed for a concentric reducer's included cone angle. */
export interface ReducerGeometry
{
	readonly style?: string;
	readonly length?: string | AnyQuantity<any>;
	readonly ports: Readonly<Record<string, { readonly internalDiameter: AnyQuantity<any> }>>;
}

/**
 * Included angle in radians, using actual internal bores and axial length.
 * Independent of flow direction; requires a concentric reducer and positive length.
 * Accepts a class instance or structural snapshot and performs no hydraulic calculation.
 */
export function reducerTaperAngle(input: ReducerGeometry): Quantity
{
	validateObject(input, 'reducer');

	if (input.style !== 'concentric')
	{
		throw new PipeTypeError('Taper angle requires a concentric reducer', {
			code: 'INVALID_GEOMETRY', field: 'style', value: input.style,
		});
	}

	const length = positiveLength(input.length as string | Quantity, 'length', 'Reducer length');
	const inlet = positiveLength(input.ports?.inlet?.internalDiameter as Quantity, 'ports.inlet.internalDiameter', 'Inlet bore');
	const outlet = positiveLength(input.ports?.outlet?.internalDiameter as Quantity, 'ports.outlet.internalDiameter', 'Outlet bore');

	if (inlet.eq(outlet))
	{
		throw new PipeRangeError('Reducer ports must have different flow diameters', {
			code: 'INVALID_GEOMETRY', field: 'ports.outlet.internalDiameter', value: input.ports.outlet?.internalDiameter,
		});
	}

	const ratio = inlet.sub(outlet).div(length.mul(2)).scalar;

	return new Quantity(2 * Math.atan(Math.abs(Number(ratio))), 'rad');
}
