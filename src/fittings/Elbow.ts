import { equipmentOptions } from '../internal/equipment-options.js';
import type { DistributiveOmit } from '../internal/option-types.js';
import { validateOptions } from '../internal/options.js';
import type { CatalogueLossOptions } from '../losses/types.js';
import { catalogueHydraulics, checkCatalogueGeometry } from '../catalogues/components.js';
import { lockProperties } from '../internal/readonly.js';
import { validateNumber } from '../internal/validation.js';
import type { Quantity } from '@neutrium/quantity';
import { TwoPortComponent } from '../components/TwoPortComponent.js';
import type { ComponentMetadata } from '../components/Component.js';
import { Port } from '../connections/Port.js';
import type { PortDetails } from '../connections/Port.js';
import type { PortDefinition } from '../connections/Port.js';
import { lengthQuantity } from '../validation.js';
import { PipeRangeError } from '../errors.js';

export type ElbowOptions = CatalogueLossOptions &
{
	port: PortDefinition;
	/** Change in direction in degrees, greater than zero and at most 180. Defaults to the catalogue angle, or 90 without a catalogue. */
	angle?: number;
	/** Centreline bend radius; omitted when unknown. */
	bendRadius?: string | Quantity;
	metadata?: ComponentMetadata;
}

export type ElbowFromPipeOptions = DistributiveOmit<ElbowOptions, 'port'> & Pick<PortDetails, 'connection' | 'nominalSize'>;

export class Elbow extends TwoPortComponent
{
	readonly angle: number;
	readonly bendRadius?: Quantity;

	/** Derive connection dimensions and nominal size in the same call as loss selection. */
	static fromPipe(pipe: Pick<PortDefinition, 'internalDiameter' | 'outerDiameter' | 'nominalSize'>, options: ElbowFromPipeOptions = {}): Elbow
	{
		validateOptions(options, ['connection', 'nominalSize', 'angle', 'bendRadius', 'metadata', 'catalogueKey', 'nominalDiameter', 'hydraulics', 'hydraulicModels']);
		const { connection, nominalSize, ...elbowOptions } = options;

		return new Elbow({ ...elbowOptions, port: Port.fromPipe(pipe, { connection, nominalSize }) });
	}

	constructor(options: ElbowOptions)
	{
		validateOptions(options, ['port', 'angle', 'bendRadius', 'metadata', 'catalogueKey', 'nominalDiameter', 'hydraulics', 'hydraulicModels']);
		const { port, bendRadius, metadata, angle: suppliedAngle } = options;
		const hydraulics = catalogueHydraulics(options, 'elbow');
		const catalogueAngle = hydraulics?.geometry?.angle;
		const angle = suppliedAngle === undefined ? (catalogueAngle === undefined ? 90 : Number(catalogueAngle)) : suppliedAngle;
		validateNumber(angle, "angle", "INVALID_ANGLE");

		if(angle <= 0 || angle > 180)
		{
			throw new PipeRangeError("Elbow angle must be greater than zero and at most 180 degrees", {
				code: "INVALID_ANGLE", field: "angle", value: angle,
			});
		}

		const radius = bendRadius === undefined ? undefined : lengthQuantity(bendRadius, "bendRadius", "Bend radius");
		checkCatalogueGeometry(options.catalogueKey === undefined ? undefined : hydraulics, { port, angle, bendRadius: radius });
		super({ kind: "elbow", inlet: port, metadata, ...equipmentOptions({ hydraulics, hydraulicModels: options.hydraulicModels }) });
		this.angle = angle;
		this.bendRadius = radius;
		lockProperties(this, ["angle", "bendRadius"]);
	}
}
