import { equipmentOptions } from '../internal/equipment-options.js';
import type { DistributiveOmit } from '../internal/option-types.js';
import { validateOptions } from '../internal/options.js';
import type { ValveCharacteristicInput, ValvePerformance } from './performance.js';
import type { CatalogueLossOptions } from '../losses/types.js';
import { catalogueHydraulics, checkCatalogueGeometry } from '../catalogues/components.js';
import { lockProperties } from '../internal/readonly.js';
import type { Quantity } from '@neutrium/quantity';
import { TwoPortComponent } from '../components/TwoPortComponent.js';
import type { ComponentMetadata } from '../components/Component.js';
import type { PortDefinition } from '../connections/Port.js';
import { Port } from '../connections/Port.js';
import type { PortDetails } from '../connections/Port.js';
import { lengthQuantity } from '../validation.js';
import { PipeTypeError } from '../errors.js';

export type ValveOptions = (
	| (CatalogueLossOptions & { characteristic?: never })
	| { characteristic: ValveCharacteristicInput; catalogueKey?: never; hydraulics?: never; hydraulicModels?: never; nominalDiameter?: never }
) &
{
	/** Open identifier, such as "ball", "gate", "globe", or a custom valve type. */
	valveType: string;
	inlet: PortDefinition;
	outlet?: PortDefinition;
	/** Internal valve bore, distinct from connection dimensions; omitted when unknown. */
	boreDiameter?: string | Quantity;
	faceToFaceLength?: string | Quantity;
	metadata?: ComponentMetadata;
}

/** Valve options with both connections derived from a pipe's actual dimensions. */
export type ValveFromPipeOptions = DistributiveOmit<ValveOptions, 'inlet' | 'outlet'> & Pick<PortDetails, 'connection' | 'nominalSize'>;

/** Physical valve specification. Opening and control state belong to an installed hydraulic instance. */
export class Valve extends TwoPortComponent
{
	declare readonly performance?: ValvePerformance;
	readonly valveType: string;
	readonly boreDiameter?: Quantity;
	readonly faceToFaceLength?: Quantity;

	/** Derive both ports from the pipe; internal valve bore remains unspecified unless supplied. */
	static fromPipe(
		pipe: Pick<PortDefinition, 'internalDiameter' | 'outerDiameter' | 'nominalSize'>,
		options: ValveFromPipeOptions,
	): Valve
	{
		validateOptions(options, ['connection', 'nominalSize', 'valveType', 'characteristic', 'boreDiameter', 'faceToFaceLength', 'metadata', 'catalogueKey', 'nominalDiameter', 'hydraulics', 'hydraulicModels']);
		const { connection, nominalSize, ...valveOptions } = options;
		const inlet = Port.fromPipe(pipe, { connection, nominalSize });

		return new Valve({ ...valveOptions, inlet });
	}

	constructor(options: ValveOptions)
	{
		validateOptions(options, ['inlet', 'outlet', 'valveType', 'characteristic', 'boreDiameter', 'faceToFaceLength', 'metadata', 'catalogueKey', 'nominalDiameter', 'hydraulics', 'hydraulicModels']);

		const { valveType, inlet, outlet, boreDiameter, faceToFaceLength, metadata } = options;

		if(typeof valveType !== "string" || !valveType.trim())
		{
			throw new PipeTypeError("Valve type must be a non-empty string", {
				code: "INVALID_COMPONENT", field: "valveType", value: valveType,
			});
		}

		const bore = boreDiameter === undefined ? undefined : lengthQuantity(boreDiameter, "boreDiameter", "Valve bore diameter");
		const length = faceToFaceLength === undefined ? undefined : lengthQuantity(faceToFaceLength, "faceToFaceLength", "Valve face-to-face length");
		const hydraulics = catalogueHydraulics(options, 'valve');
		checkCatalogueGeometry(options.catalogueKey === undefined ? undefined : hydraulics, { port: inlet, outlet, valveType, boreDiameter: bore });

		super({
			kind: "valve",
			inlet,
			outlet,
			metadata,
			...equipmentOptions({
				hydraulics,
				hydraulicModels: options.hydraulicModels,
				performance: options.characteristic === undefined ? undefined : { kind: 'valve', flowPath: ['inlet', 'outlet'], characteristic: options.characteristic }
			})
		});

		this.valveType = valveType;
		this.boreDiameter = bore;
		this.faceToFaceLength = length;
		lockProperties(this, ["valveType", "boreDiameter", "faceToFaceLength"]);
	}
}
