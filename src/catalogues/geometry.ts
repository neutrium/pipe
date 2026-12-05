import { PipeError } from '../errors.js';
import { validatePortDefinition } from '../internal/ports.js';
import type { Quantity } from '@neutrium/quantity';
import type { PortDefinition } from '../connections/Port.js';
import type { HydraulicCharacteristicsInput } from '../losses/types.js';

function invalid(message: string, value: unknown): never
{
	throw new PipeError(message, { code: 'INVALID_LOSS', field: 'catalogueKey', value });
}

/** Reject known conflicts; absent physical details stay unknown, never invented. */
export function checkCatalogueGeometry(data: HydraulicCharacteristicsInput | undefined, geometry: {
	port: PortDefinition; outlet?: PortDefinition; angle?: number; bendRadius?: Quantity;
	valveType?: string; boreDiameter?: Quantity; style?: string; length?: Quantity;
}): void
{
	if (!data?.catalogueKey)
	{
		return;
	}

	const key = data.catalogueKey;
	const constraints = data.geometry;
	const port = validatePortDefinition(geometry.port, 'ports');
	const outlet = geometry.outlet === undefined ? port : validatePortDefinition(geometry.outlet, 'ports.outlet');

	if (data.category !== 'areaChange' && !port.internalDiameter.eq(outlet.internalDiameter))
	{
		invalid('Catalogue path requires equal connection bores', key);
	}

	const connection = constraints?.connections;

	if (connection && port.connection !== undefined && !connection.includes(port.connection))
	{
		invalid('Connection does not match catalogue row', key);
	}

	if (data.category === 'elbow')
	{
		const angle = constraints?.angle;

		if (angle !== undefined && geometry.angle !== angle)
		{
			invalid('Elbow angle does not match catalogue row', key);
		}

		const ratio = constraints?.bendRadiusRatio;

		if (ratio && geometry.bendRadius)
		{
			const actual = Number(geometry.bendRadius.div(port.internalDiameter).scalar.toString());

			if (Math.abs(actual - Number(ratio)) > 1e-8 * Number(ratio))
			{
				invalid('Bend radius does not match catalogue R/D', key);
			}
		}
	}

	if (data.category === 'tee' && geometry.angle !== 90)
	{
		invalid('Catalogue tee data requires a 90-degree branch', key);
	}

	if (data.category === 'valve')
	{
		const types = constraints?.valveTypes;

		if (types && !types.includes(geometry.valveType!))
		{
			invalid('Valve type does not match catalogue row', key);
		}

		const beta = constraints?.boreRatio;

		if (beta && geometry.boreDiameter)
		{
			const actual = Number(geometry.boreDiameter.div(port.internalDiameter).scalar.toString());

			if (Math.abs(actual - Number(beta)) > 1e-8)
			{
				invalid('Valve bore ratio does not match catalogue row', key);
			}
		}
	}

	if (data.category === 'areaChange')
	{
		const kind = data.loss.kind;
		if (kind === 'thinOrifice' || kind === 'thickOrifice')
		{
			invalid('Orifice data cannot describe a reducer', key);
		}

		const expanding = kind.endsWith('Expansion');

		if (expanding ? !outlet.internalDiameter.gt(port.internalDiameter) : !port.internalDiameter.gt(outlet.internalDiameter))
		{
			invalid('Reducer direction does not match catalogue correlation', key);
		}

		if (kind.startsWith('tapered') && (geometry.style !== 'concentric' || geometry.length === undefined))
		{
			invalid('Tapered correlation requires a concentric reducer with length', key);
		}
	}
}
