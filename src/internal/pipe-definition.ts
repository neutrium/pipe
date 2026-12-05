import type { PortDefinition } from '../connections/Port.js';
import { normalizePortData } from './port-data.js';
import { freezeDefinition } from './readonly.js';
import type { DeepReadonly } from '../readonly.js';
import { Quantity } from '@neutrium/quantity';
import type { PipeDefinition } from '../pipes/PipeDefinition.js';
import { validateObject, validateQuantity } from './validation.js';
import { positiveLength } from '../validation.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';

/** Check the shared geometry contract without adopting caller-owned data. */
export function validatePipeDefinition(pipe: PipeDefinition): void
{
	validateObject(pipe, "pipe");

	const params = ['internalDiameter', 'internalCrossSectionalArea', 'outerDiameter', 'wallThickness', 'externalCrossSectionalArea', 'materialCrossSectionalArea'] as const;

	for(const field of params)
	{
		validateQuantity(pipe[field], field);
	}

	positiveLength(pipe.wallThickness, 'wallThickness', 'Pipe wall thickness');

	for(const field of ['internalCrossSectionalArea', 'externalCrossSectionalArea', 'materialCrossSectionalArea'] as const)
	{
		let area: Quantity;

		try
		{
			area = new Quantity(pipe[field]);
		}
		catch(cause)
		{
			throw new PipeTypeError('Pipe area must be a valid quantity', {
				code: 'INVALID_INPUT', field, value: pipe[field], cause,
			});
		}

		if(!area.isCompatible('m^2'))
		{
			throw new PipeTypeError('Pipe area must have area units', {
				code: 'INVALID_DIMENSION', field, value: pipe[field],
			});
		}

		if(!area.scalar.isFinite() || !area.gt(0))
		{
			throw new PipeRangeError('Pipe area must be finite and positive', {
				code: 'INVALID_GEOMETRY', field, value: pipe[field],
			});
		}
	}
}

/** Adopt a catalogue result with the same geometry and designation checks as PipeComponent. */
export function adoptPipeDefinition<P extends PipeDefinition>(pipe: P): DeepReadonly<P>
{
	validatePipeDefinition(pipe);
	const port: PortDefinition = pipe;
	const { internalDiameter, outerDiameter } = port;
	validateQuantity(internalDiameter, 'internalDiameter');

	if (outerDiameter !== undefined)
	{
		validateQuantity(outerDiameter, 'outerDiameter');
	}

	normalizePortData({ internalDiameter, outerDiameter, nominalSize: port.nominalSize });

	return freezeDefinition(pipe, 'pipe');
}
