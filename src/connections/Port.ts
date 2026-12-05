import { lockProperties } from '../internal/readonly.js';
import { verifiedPorts } from '../internal/portCache.js';
import { validateObject, validateQuantity } from '../internal/validation.js';
import type { Quantity } from '@neutrium/quantity';
import { normalizePortData } from '../internal/port-data.js';
import type { NominalSize } from '../nominalSize.js';
export type { NominalSize } from '../nominalSize.js';

/** Structural port contract usable by custom component implementations. */
export interface PortDefinition
{
	/** Actual internal flow diameter at the connection. */
	readonly internalDiameter: Quantity;
	readonly outerDiameter?: Quantity;
	/** Open identifier, e.g. "flanged", "threaded", or a user-defined connection. */
	readonly connection?: string;
	readonly nominalSize?: NominalSize;
}

export interface PortOptions extends PortDetails
{
	internalDiameter: string | Quantity;
}

export interface PortDetails
{
	outerDiameter?: string | Quantity;
	connection?: string;
	nominalSize?: NominalSize;
}

/** Physical connection definition; port names belong to the containing component. */
export class Port implements PortDefinition
{
	readonly internalDiameter: Quantity;
	readonly outerDiameter?: Quantity;
	readonly connection?: string;
	readonly nominalSize?: NominalSize;

	constructor(options: PortOptions)
	{
		const checked = normalizePortData(options);
		this.internalDiameter = checked.internalDiameter;

		if (checked.outerDiameter !== undefined)
		{
			this.outerDiameter = checked.outerDiameter;
		}

		this.connection = checked.connection;

		if (checked.nominalSize !== undefined)
		{
			this.nominalSize = checked.nominalSize;
		}

		lockProperties(this, ["internalDiameter", "outerDiameter", "connection", "nominalSize"]);

		// Canonical fields are locked and nominalSize is copied and frozen.
		// Subclasses may introduce custom accessors and must be checked on attachment.
		if(new.target === Port)
		{
			verifiedPorts.set(this, this);
		}
	}

	/** Use actual dimensions and preserve a pipe nominal designation when available. */
	static fromPipe(pipe: Pick<PortDefinition, "internalDiameter" | "outerDiameter" | "nominalSize">, options: Omit<PortDetails, "outerDiameter"> = {}): Port
	{
		validateObject(options);
		validateObject(pipe, "pipe");
		const { internalDiameter, outerDiameter } = pipe;
		validateQuantity(internalDiameter, "internalDiameter");

		if(outerDiameter !== undefined)
		{
			validateQuantity(outerDiameter, "outerDiameter");
		}

		return new Port({
			...options,
			nominalSize: options.nominalSize === undefined ? pipe.nominalSize : options.nominalSize,
			internalDiameter, outerDiameter
		});
	}
}
