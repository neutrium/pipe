import type { PortDefinition } from '../connections/Port.js';
import { PipeRangeError } from '../errors.js';

/** Compare only known connection dimensions; nominal designation does not imply compatibility. */
export function compatiblePorts(a: PortDefinition, b: PortDefinition, field: string): void
{
	const dimension = !a.internalDiameter.eq(b.internalDiameter) ? 'internalDiameter' :
		a.outerDiameter !== undefined && b.outerDiameter !== undefined && !a.outerDiameter.eq(b.outerDiameter) ? 'outerDiameter' :
		a.connection !== undefined && b.connection !== undefined && a.connection !== b.connection ? 'connection' : undefined;

	if (dimension !== undefined)
	{
		throw new PipeRangeError('Connected ports must have compatible bores, outer diameters and connection types; use an explicit transition component', {
			code: 'INVALID_GEOMETRY', field: `${field}.${dimension}`, value: b[dimension],
		});
	}
}
