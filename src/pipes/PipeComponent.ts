import type { ExclusiveOptions } from '../internal/option-types.js';
import { equipmentOptions } from '../internal/equipment-options.js';
import { validateOptions } from '../internal/options.js';
import type { DeepReadonly } from '../readonly.js';
import { lockProperties, freezeDefinition } from '../internal/readonly.js';
import { validatePipeDefinition } from '../internal/pipe-definition.js';
import type { PipeDefinition } from './PipeDefinition.js';
import { Port } from '../connections/Port.js';
import type { PortDetails } from '../connections/Port.js';
import { TwoPortComponent } from '../components/TwoPortComponent.js';
import type { HydraulicCharacteristicsInput, HydraulicModelSetInput } from '../losses/types.js';
import type { ComponentMetadata } from '../components/Component.js';

export type PipeComponentOptions = Omit<PortDetails, 'outerDiameter'> &
{
	metadata?: ComponentMetadata;

} & ExclusiveOptions<{ hydraulics: HydraulicCharacteristicsInput; hydraulicModels: HydraulicModelSetInput }>;

/**
 * A two-port view of a shared pipe specification, without segment length or state.
 * Adopts and recursively freezes the completed pipe definition's data in place.
 */
export class PipeComponent<P extends PipeDefinition = PipeDefinition> extends TwoPortComponent
{
	readonly pipe: DeepReadonly<P>;

	constructor(pipe: P, options: PipeComponentOptions = {})
	{
		validateOptions(options, ['connection', 'nominalSize', 'metadata', 'hydraulics', 'hydraulicModels']);
		validatePipeDefinition(pipe);

		super({
			kind: 'pipe',
			inlet: Port.fromPipe(pipe, options),
			metadata: options.metadata,
			...equipmentOptions(options)
		});

		// Adopt the completed shared definition, retaining its identity and methods.
		// Its author is responsible for consistency between all dimensions and areas.
		this.pipe = freezeDefinition(pipe, 'pipe');
		lockProperties(this, ["pipe"]);
	}
}
