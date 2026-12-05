import { equipmentOptions } from '../internal/equipment-options.js';
import type { ExclusiveOptions } from '../internal/option-types.js';
import { validateOptions } from '../internal/options.js';
import type { EquipmentPerformanceInput } from '../internal/performance.js';
import type { HydraulicCharacteristicsInput, HydraulicModelSetInput } from '../losses/types.js';
import { Component } from './Component.js';
import type { ComponentMetadata } from './Component.js';
import type { PortDefinition } from '../connections/Port.js';

export type TwoPortMap = {
	readonly inlet: PortDefinition;
	readonly outlet: PortDefinition
};

export type TwoPortComponentOptions =
{
	kind: string;
	inlet: PortDefinition;
	/** Defaults to the same connection specification as inlet. */
	outlet?: PortDefinition;
	metadata?: ComponentMetadata;

} & ExclusiveOptions<{
	hydraulics: HydraulicCharacteristicsInput;
	hydraulicModels: HydraulicModelSetInput;
	performance: EquipmentPerformanceInput;
}>;

/** Inlet/outlet are reference labels, not an imposed flow direction. */
export class TwoPortComponent extends Component<TwoPortMap>
{
	constructor(options: TwoPortComponentOptions)
	{
		validateOptions(options, ['kind', 'inlet', 'outlet', 'metadata', 'hydraulics', 'hydraulicModels', 'performance']);
		const { kind, inlet, outlet, metadata, hydraulics, hydraulicModels, performance } = options;

		super({
			kind,
			ports: {
				inlet,
				outlet: outlet === undefined ? inlet : outlet
			},
			metadata, ...equipmentOptions({ hydraulics, hydraulicModels, performance }),
		});
	}
}
