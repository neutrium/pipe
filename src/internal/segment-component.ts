import { compatiblePorts } from './port-compatibility.js';
import { validatedComponents } from './component-cache.js';
import { validateOptions } from './options.js';
import { Component } from '../components/Component.js';
import type { ComponentDefinition } from '../components/Component.js';
import type { TwoPortMap } from '../components/TwoPortComponent.js';
import { PipeTypeError } from '../errors.js';
import { validateObject, validateString, atField } from './validation.js';
import { validatePortDefinition, rememberFrozenPort } from './ports.js';
import { freezeDefinition, snapshotMetadata } from './readonly.js';
import { normalizeHydraulicSelection } from '../losses/selection.js';
import { normalizePerformance } from './performance.js';
import { normalizeHydraulicModels } from '../losses/resolve.js';
import { prepareHydraulics } from '../losses/prepare.js';
import { snapshotSegmentData } from '../pipes/segment-data.js';
import type { SegmentComponent, SegmentComponentOptions } from '../pipes/PipeSegmentDefinition.js';

/** Shared by the appendable builder and detached structural normalisation. */
export function prepareSegmentComponent<C extends ComponentDefinition<TwoPortMap>>(
	options: SegmentComponentOptions<C>, selectedId: string, segmentPorts: TwoPortMap,
): SegmentComponent<C> {
	validateOptions(options, ['id', 'name', 'orientation', 'selection', 'definition']);
	const { definition } = options;
	validateObject(definition, 'definition', 'INVALID_COMPONENT');
	const { kind, ports, metadata, hydraulics, hydraulicModels, performance } = definition;
	validateString(kind, 'definition.kind', 'INVALID_COMPONENT');
	validateObject(ports, 'definition.ports', 'INVALID_PORT');
	const keys = Reflect.ownKeys(ports);

	if(keys.length !== 2 || !keys.includes('inlet') || !keys.includes('outlet'))
	{
		throw new PipeTypeError('Inline components require exactly inlet and outlet ports', {
			code: 'INVALID_PORT', field: 'definition.ports', value: ports,
		});
	}

	const { inlet, outlet } = ports;
	const checked = {
		inlet: validatePortDefinition(inlet, 'definition.ports.inlet'),
		outlet: validatePortDefinition(outlet, 'definition.ports.outlet'),
	};

	for(const name of ['inlet', 'outlet'] as const)
	{
		compatiblePorts(segmentPorts[name], checked[name], `definition.ports.${name}`);
	}

	const name = options.name === undefined ? (hydraulics?.name ?? kind) : options.name;
	validateString(name, 'name', 'INVALID_COMPONENT');
	const orientation = options.orientation === undefined ? 'forward' : options.orientation;

	if (orientation !== 'forward' && orientation !== 'reverse')
	{
		throw new PipeTypeError('Expected forward or reverse', { code: 'INVALID_INPUT', field: 'orientation', value: orientation });
	}

	const selection = options.selection === undefined ? undefined : normalizeHydraulicSelection(options.selection, ports);

	// Standard constructor fields are locked and normalized. Connection and
	// placement checks above still run for every attachment; custom fields below
	// still undergo recursive adoption. Structural and dynamic inputs stay checked.
	let resolved = definition;

	if (!validatedComponents.has(definition))
	{
		if(metadata !== undefined)
		{
			snapshotMetadata(metadata, 'definition.metadata');
		}

		if ([hydraulics, hydraulicModels, performance].filter(value => value !== undefined).length > 1)
		{
			throw new PipeTypeError('Provide hydraulics, hydraulicModels or performance', { code: 'INVALID_LOSS', field: 'definition', value: definition });
		}

		const normalized = hydraulics === undefined ? undefined : atField('definition', () => prepareHydraulics(hydraulics, checked));
		const models = hydraulicModels === undefined ? undefined : atField('definition', () => normalizeHydraulicModels(hydraulicModels, checked));
		const equipment = performance === undefined ? undefined : atField('definition', () => normalizePerformance(performance, checked));
		// Constructors already retain normalized data. Raw structural input needs a normalized snapshot.
		resolved = definition instanceof Component || (normalized === undefined && models === undefined && equipment === undefined) ? definition :
			{ ...definition, ...(normalized === undefined ? {} : { hydraulics: normalized }), ...(models === undefined ? {} : { hydraulicModels: models }), ...(equipment === undefined ? {} : { performance: equipment }) } as C;
	}

	const placement: SegmentComponent<C> = Object.freeze({ id: selectedId, name, orientation,
		...(selection === undefined ? {} : { selection: snapshotSegmentData(selection) }), definition: freezeDefinition(resolved, 'definition') });

	rememberFrozenPort(inlet, checked.inlet);
	rememberFrozenPort(outlet, checked.outlet);

	return placement;
}
