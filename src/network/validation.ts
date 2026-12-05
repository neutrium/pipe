import { equipmentOptions } from '../internal/equipment-options.js';
import { compatiblePorts } from '../internal/port-compatibility.js';
import { validateOptions } from '../internal/options.js';
import { Quantity } from '@neutrium/quantity';
import { isQuantity } from '@neutrium/quantity/guards.js';
import { normalizeHydraulicSelection } from '../losses/selection.js';
import { Component } from '../components/Component.js';
import type { ComponentDefinition } from '../components/Component.js';
import type { PortDefinition } from '../connections/Port.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { validateObject, validateString, atField } from '../internal/validation.js';
import { validatePortDefinition } from '../internal/ports.js';
import { snapshotMetadata } from '../internal/readonly.js';
import { normalizePipeSegmentDefinition } from '../pipes/normalizePipeSegmentDefinition.js';
import { snapshotSegmentData } from '../pipes/segment-data.js';
import type { SegmentComponent } from '../pipes/PipeSegmentDefinition.js';
import type { PipeNetworkNode, PipeNetworkNodeOptions, PipeNetworkPlacement, PipeNetworkNodeReference } from './types.js';

export function fields(input: unknown, keys: readonly string[], field: string): void
{
	validateObject(input, field);
	atField(field, () => validateOptions(input as object, keys));
}

export function identity(id: string | undefined, name: string): { id: string; name: string }
{
	const selected = id === undefined ? globalThis.crypto.randomUUID() : id;
	validateString(selected, 'id');
	validateString(name, 'name');

	return { id: selected, name };
}

export function nodeReference(value: PipeNetworkNodeReference): string
{
	const descriptor = value !== null && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, 'id') : undefined;
	const id = typeof value === 'string' ? value : descriptor && 'value' in descriptor ? descriptor.value : undefined;
	validateString(id, 'ports');

	return id;
}

const normalizedNodes = new WeakSet<PipeNetworkNode>();

export function normalizeNode(input: PipeNetworkNodeOptions): PipeNetworkNode
{
	if (input && typeof input === 'object' && normalizedNodes.has(input as PipeNetworkNode))
	{
		return input as PipeNetworkNode;
	}

	fields(input, ['id', 'name', 'elevation', 'port', 'metadata'], 'node');
	const id = identity(input.id, input.name);

	if (typeof input.elevation !== 'string' && !isQuantity(input.elevation))
	{
		throw new PipeTypeError('Elevation requires units', { code: 'INVALID_INPUT', field: 'elevation', value: input.elevation });
	}

	let elevation: Quantity;

	try
	{
		elevation = new Quantity(input.elevation);
	}
	catch (cause)
	{
		throw new PipeTypeError('Invalid elevation', { code: 'INVALID_INPUT', field: 'elevation', value: input.elevation, cause });
	}

	if (!elevation.isCompatible('m') || !elevation.scalar.isFinite())
	{
		throw new PipeTypeError('Elevation must be a finite length', { code: 'INVALID_DIMENSION', field: 'elevation', value: input.elevation });
	}

	const port = input.port === undefined ? undefined : snapshotSegmentData(input.port);

	if (port !== undefined)
	{
		validatePortDefinition(port, 'port');
	}

	const metadata = input.metadata === undefined ? undefined : snapshotSegmentData(snapshotMetadata(input.metadata));
	const result = Object.freeze({ ...id, elevation, ...(port === undefined ? {} : { port }), ...(metadata === undefined ? {} : { metadata }) });
	normalizedNodes.add(result);

	return result;
}

/** Validate arbitrary physical equipment without catalogue resolution or caller mutation. */
const componentSnapshots = new WeakMap<ComponentDefinition, ComponentDefinition>();

function componentDefinition(input: ComponentDefinition): ComponentDefinition
{
	if (input && typeof input === 'object' && componentSnapshots.has(input))
	{
		return componentSnapshots.get(input)!;
	}

	const value = snapshotSegmentData(input);
	validateObject(value, 'definition');
	const cached = componentSnapshots.get(value);

	if (cached)
	{
		return cached;
	}

	const { kind, ports, metadata, hydraulics, hydraulicModels, performance } = value;
	const normalized = new Component({ kind, ports, metadata, ...equipmentOptions({ hydraulics, hydraulicModels, performance }) });
	const result = Object.freeze({ ...value, ...normalized });

	componentSnapshots.set(value, result);
	componentSnapshots.set(result, result);

	return result;
}

export function normalizePlacement(input: PipeNetworkPlacement): PipeNetworkPlacement
{
	fields(input, ['id', 'name', 'kind', 'segment', 'ports', 'definition', 'selection'], 'placement');
	validateString(input.id, 'id');
	validateString(input.name, 'name');

	if (input.kind === 'segment')
	{
		fields(input, ['id', 'name', 'kind', 'segment', 'ports'], 'placement');
		const segment = normalizePipeSegmentDefinition(input.segment);

		if (segment.id !== input.id || segment.name !== input.name)
		{
			throw new PipeTypeError('Segment placement must retain the segment identity and name', { code: 'INVALID_COMPONENT', field: 'segment', value: input });
		}

		fields(input.ports, ['inlet', 'outlet'], 'ports');
		validateString(input.ports.inlet, 'ports.inlet');
		validateString(input.ports.outlet, 'ports.outlet');

		return Object.freeze({
			id: segment.id,
			name: segment.name,
			kind: 'segment', segment,
			ports: Object.freeze({
				inlet: input.ports.inlet,
				outlet: input.ports.outlet
			})
		});
	}

	if (input.kind !== 'component')
	{
		throw new PipeTypeError('Unknown placement kind', { code: 'INVALID_COMPONENT', field: 'kind', value: input });
	}

	fields(input, ['id', 'name', 'kind', 'definition', 'ports', 'selection'], 'placement');
	const definition = componentDefinition(input.definition);
	const names = Object.keys(definition.ports);
	fields(input.ports, names, 'ports');

	if (Object.keys(input.ports).length !== names.length)
	{
		throw new PipeTypeError('Connect every component port', { code: 'INVALID_PORT', field: 'ports', value: input.ports });
	}

	for (const name of names)
	{
		validateString(input.ports[name], `ports.${name}`);
	}

	const selection = input.selection === undefined ? undefined : normalizeHydraulicSelection(input.selection, definition.ports);

	return Object.freeze({ id: input.id, name: input.name, kind: 'component', definition, ports: snapshotSegmentData(input.ports),
		...(selection === undefined ? {} : { selection: snapshotSegmentData(selection) }) });
}

function placementIds(placement: PipeNetworkPlacement): string[]
{
	return [placement.id, ...(placement.kind === 'segment' ? placement.segment.components.map(item => item.id) : [])];
}

/** Indexes support incremental O(ports + nested placements) assembly validation. */
export class AssemblyIndex
{
	readonly ids = new Set<string>();
	readonly nodes = new Map<string, PipeNetworkNode>();
	readonly connections = new Map<string, PortDefinition>();
	readonly placements = new Map<string, PipeNetworkPlacement>();
	readonly components = new Map<string, { readonly component: import('./types.js').PipeNetworkComponent | SegmentComponent; readonly segmentId?: string }>();

	constructor(id: string, private readonly checkConnections = true)
	{
		this.ids.add(id);
	}

	addNode(node: PipeNetworkNode): void
	{
		this.unique([node.id]);
		this.ids.add(node.id);
		this.nodes.set(node.id, node);

		if (node.port)
		{
			this.connections.set(node.id, node.port);
		}
	}

	addPlacement(placement: PipeNetworkPlacement): void
	{
		const ids = placementIds(placement);
		this.unique(ids);
		const ports: Readonly<Record<string, PortDefinition>> = placement.kind === 'segment' ? placement.segment.ports : placement.definition.ports;
		const pending = new Map<string, PortDefinition>();
		const destinations = new Set<string>();

		if (this.checkConnections) for (const [name, node] of Object.entries(placement.ports))
		{
			if (!this.nodes.has(node))
			{
				throw new PipeTypeError('Unknown connection node', { code: 'INVALID_PORT', field: `ports.${name}`, value: node });
			}

			if (destinations.has(node))
			{
				throw new PipeTypeError('A placement cannot connect two of its ports to the same node', { code: 'INVALID_PORT', field: `ports.${name}`, value: node });
			}

			destinations.add(node);
			const port = ports[name]!;
			const previous = this.connections.get(node);

			if (previous)
			{
				compatiblePorts(previous, port, `ports.${name}`);
			}

			// Keep known optional details when another port leaves them unspecified.
			pending.set(node, previous === undefined ? port : Object.freeze({ ...port,
				...(previous.outerDiameter === undefined ? {} : { outerDiameter: previous.outerDiameter }),
				...(previous.connection === undefined ? {} : { connection: previous.connection }) }));
		}

		// Commit only after the entire placement validates.
		for (const id of ids)
		{
			this.ids.add(id);
		}

		this.placements.set(placement.id, placement);

		if (placement.kind === 'component')
		{
			this.components.set(placement.id, { component: placement });
		}
		else for (const component of placement.segment.components)
		{
			this.components.set(component.id, { component, segmentId: placement.id });
		}

		for (const [node, port] of pending)
		{
			this.connections.set(node, port);
		}
	}

	/** Draft-only removals: connection constraints are rebuilt at final commit. */
	removeDraftNode(id: string): void
	{
		this.requireDraft();
		this.nodes.delete(id); this.ids.delete(id); this.connections.delete(id);
	}

	replaceDraftNode(node: PipeNetworkNode): void
	{
		this.requireDraft();
		this.nodes.set(node.id, node);
	}

	removeDraftPlacement(id: string): void
	{
		this.requireDraft();
		const placement = this.placements.get(id)!;

		for (const itemId of placementIds(placement))
		{
			this.ids.delete(itemId); this.components.delete(itemId);
		}

		this.placements.delete(id);
	}

	private requireDraft(): void
	{
		if (this.checkConnections)
		{
			throw new Error('Incremental removals require a private draft index');
		}
	}

	private unique(ids: readonly string[]): void
	{
		if (new Set(ids).size !== ids.length || ids.some(id => this.ids.has(id)))
		{
			throw new PipeRangeError('IDs must be unique across the assembly, nodes, placements and segment fittings', { code: 'INVALID_COMPONENT', field: 'id', value: ids });
		}
	}
}
