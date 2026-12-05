import type { Quantity } from '@neutrium/quantity';
import type { PortOptions, PortDefinition } from '../connections/Port.js';
import type { NominalSize } from '../nominalSize.js';
import { validateObject, validateNumber, validateString } from './validation.js';
import { lengthQuantity } from '../validation.js';
import { PipeError, PipeRangeError, PipeTypeError } from '../errors.js';

/** Validate and normalize connection data without constructing a Port instance. */
export function normalizePortData(options: PortOptions): PortDefinition
{
	validateObject(options);

	// Read each input once, then validate the exact values retained by this port.
	if('diameter' in options)
	{
		throw new PipeTypeError("The diameter option has been removed; use internalDiameter", {
			code: "INVALID_PORT", field: "diameter", value: options.diameter,
		});
	}

	const { internalDiameter, outerDiameter, connection, nominalSize } = options;
	const checked: { internalDiameter: Quantity; outerDiameter?: Quantity; connection?: string; nominalSize?: NominalSize } = { internalDiameter: lengthQuantity(internalDiameter, "internalDiameter", "Port internal diameter") };

	if(outerDiameter !== undefined)
	{
		checked.outerDiameter = lengthQuantity(outerDiameter, "outerDiameter", "Port outer diameter");

		if(checked.outerDiameter.lt(checked.internalDiameter))
		{
			throw new PipeRangeError("Port outer diameter must not be less than its flow diameter", {
				code: "INVALID_PORT", field: "outerDiameter", value: outerDiameter,
			});
		}
	}

	if(connection !== undefined && (typeof connection !== "string" || !connection.trim()))
	{
		throw new PipeTypeError("Port connection must be a non-empty string", {
			code: "INVALID_PORT", field: "connection", value: connection,
		});
	}

	checked.connection = connection;

	if(nominalSize !== undefined)
	{
		const nominal = nominalSize;
		validateObject(nominal, "nominalSize", "INVALID_PORT");
		const { system, value: nominalValue } = nominal;
		validateString(system, "nominalSize.system", "INVALID_PORT");
		const systems = ["DN", "NPS", "ASTM_B88", "ASTM_B88M"];

		if(!systems.includes(system))
		{
			throw new PipeError("Unsupported nominal sizing system", {
				code: "INVALID_PORT", field: "nominalSize.system", value: system, allowedValues: systems,
			});
		}

		validateNumber(nominalValue, "nominalSize.value", "INVALID_PORT");

		if(nominalValue <= 0)
		{
			throw new PipeRangeError(
				"Nominal size must be positive",
				{ code: "INVALID_PORT", field: "nominalSize.value", value: nominalValue }
			);
		}

		checked.nominalSize = Object.freeze({ system, value: nominalValue });
	}

	return checked;
}
