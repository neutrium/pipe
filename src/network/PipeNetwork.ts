import { registerAssemblyReader } from '../internal/assembly-input.js';
import { applyEdit } from './edits.js';
import { prepareSplit, prepareExposure } from './refine.js';
import type { PipeSegmentDefinition, SegmentComponent } from '../pipes/PipeSegmentDefinition.js';
import type { ComponentMetadata } from '../components/Component.js';
import { lockProperties, snapshotMetadata } from '../internal/readonly.js';
import { validateObject, validateString, atField } from '../internal/validation.js';
import { snapshotSegmentData, encodeSegmentData, decodeSegmentData } from '../pipes/segment-data.js';
import { normalizePipeSegmentDefinition } from '../pipes/normalizePipeSegmentDefinition.js';
import { PipeTypeError } from '../errors.js';
import { normalizePipeNetworkDefinition } from './normalize.js';
import { AssemblyIndex, fields, identity, nodeReference, normalizeNode, normalizePlacement } from './validation.js';
import type { PipeNetworkOptions, PipeNetworkNodeOptions, PipeNetworkNode, PipeNetworkSegmentOptions,
	PipeNetworkComponentOptions, PipeNetworkSegment, PipeNetworkComponent, PipeNetworkPlacement, PipeNetworkDefinition, PipeNetworkJSON, PipeNetworkComponentReplacement, PipeNetworkNodeRemovalOptions, PipeNetworkSplitOptions, PipeNetworkSplitResult, PipeNetworkExposeOptions, PipeNetworkExposeResult, PipeNetworkEdit } from './types.js';

/** Editable physical assembly. Fluid, boundary roles, solver models and operating state belong to the consuming application. */
export class PipeNetwork implements PipeNetworkDefinition
{
	readonly id: string;
	readonly name: string;
	readonly metadata?: ComponentMetadata;
	#index: AssemblyIndex;
	#nodes: PipeNetworkNode[] = [];
	#placements: PipeNetworkPlacement[] = [];
	#snapshot?: PipeNetworkDefinition;
	#nodeView?: readonly PipeNetworkNode[];
	#placementView?: readonly PipeNetworkPlacement[];
	#deferConnections = false;
	#draftPositions?: { nodes: Map<string, number>; placements: Map<string, number> };

	constructor(options: PipeNetworkOptions = {})
	{
		fields(options, ['id', 'name', 'metadata'], 'network');
		const item = identity(options.id, options.name === undefined ? 'Pipe network' : options.name);
		this.id = item.id;
		this.name = item.name;
		this.metadata = options.metadata === undefined ? undefined : snapshotSegmentData(snapshotMetadata(options.metadata));
		this.#index = new AssemblyIndex(this.id);
		lockProperties(this, ['id', 'name', 'metadata', 'nodes', 'placements']);
		registerAssemblyReader(this, 'network', () => ({ id: this.id, name: this.name, metadata: this.metadata,
			nodes: this.#nodeView ??= Object.freeze([...this.#nodes]),
			placements: this.#placementView ??= Object.freeze([...this.#placements]) }));
	}

	get nodes(): readonly PipeNetworkNode[]
	{
		return this.#nodeView ??= Object.freeze([...this.#nodes]);
	}

	get placements(): readonly PipeNetworkPlacement[]
	{
		return this.#placementView ??= Object.freeze([...this.#placements]);
	}

	addNode(options: PipeNetworkNodeOptions): PipeNetworkNode
	{
		const node = normalizeNode(options);
		this.#index.addNode(node);
		this.#draftPositions?.nodes.set(node.id, this.#nodes.length);
		this.#nodes.push(node);
		this.#nodeView = undefined;
		this.#snapshot = undefined;

		return node;
	}

	/** Connect a complete segment. Its ID, name and nested fitting identities are preserved. */
	addSegment(options: PipeNetworkSegmentOptions): PipeNetworkSegment
	{
		fields(options, ['segment', 'from', 'to'], 'segment');
		const segment = normalizePipeSegmentDefinition(options.segment);

		return this.addPlacement({
			kind: 'segment',
			id: segment.id,
			name: segment.name,
			segment,
			ports: {
				inlet: nodeReference(options.from),
				outlet: nodeReference(options.to)
			}
		}) as PipeNetworkSegment;
	}

	/** Place reusable equipment and connect every named port to a physical node. */
	addComponent(options: PipeNetworkComponentOptions): PipeNetworkComponent
	{
		fields(options, ['id', 'name', 'definition', 'ports', 'selection'], 'component');
		validateObject(options.ports, 'ports');
		fields(options.ports, Object.keys(options.ports), 'ports');
		const ports = Object.fromEntries(Object.entries(options.ports).map(([name, node]) => [name, nodeReference(node)]));
		validateObject(options.definition, 'definition');
		const name = options.name === undefined ? (options.definition.hydraulics?.name ?? options.definition.kind) : options.name;

		return this.addPlacement({
			...identity(options.id, name),
			kind: 'component',
			definition: options.definition,
			ports,
			...(options.selection === undefined ? {} : { selection: options.selection })
		}) as PipeNetworkComponent;
	}

	private addPlacement(input: PipeNetworkPlacement): PipeNetworkPlacement
	{
		const placement = normalizePlacement(input);
		this.#index.addPlacement(placement);
		this.#draftPositions?.placements.set(placement.id, this.#placements.length);
		this.#placements.push(placement);
		this.#placementView = undefined;
		this.#snapshot = undefined;

		return placement;
	}

	/** Lookup a physical node. Missing IDs return undefined. */
	getNode(id: string): PipeNetworkNode | undefined
	{
		validateString(id, 'id');
		return this.#index.nodes.get(id);
	}

	/** Lookup a top-level segment or equipment placement; excludes inline fittings. */
	getPlacement(id: string): PipeNetworkPlacement | undefined
	{
		validateString(id, 'id');
		return this.#index.placements.get(id);
	}

	getSegment(id: string): PipeNetworkSegment | undefined
	{
		const placement = this.getPlacement(id);
		return placement?.kind === 'segment' ? placement : undefined;
	}

	/** Lookup standalone equipment or an inline component by its globally unique placement ID. */
	getComponent(id: string): PipeNetworkComponent | SegmentComponent | undefined
	{
		validateString(id, 'id');
		return this.#index.components.get(id)?.component;
	}

	/** Replace node data, preserving its ID and all attached equipment. */
	replaceNode(id: string, options: Omit<PipeNetworkNodeOptions, 'id'>): PipeNetworkNode
	{
		this.require(this.getNode(id), id);
		fields(options, ['name', 'elevation', 'port', 'metadata'], 'node');
		const node = normalizeNode({ ...options, id });

		if (this.#draftPositions)
		{
			this.#index.replaceDraftNode(node);
			this.#nodes[this.#draftPositions.nodes.get(id)!] = node;
			this.#nodeView = undefined; this.#snapshot = undefined;
		}
		else
		{
			this.commit(this.#nodes.map(item => item.id === id ? node : item), this.#placements);
		}

		return node;
	}

	/** Replace a complete run, adopting its data and nested IDs but retaining the installed segment ID and connections. */
	replaceSegment(id: string, input: PipeSegmentDefinition): PipeNetworkSegment
	{
		const current = this.require(this.getSegment(id), id);
		const supplied = normalizePipeSegmentDefinition(input);
		const segment = supplied.id === id ? supplied : normalizePipeSegmentDefinition({ ...supplied, id });
		const placement = normalizePlacement({ ...current, name: segment.name, segment }) as PipeNetworkSegment;
		this.replacePlacement(placement);

		return placement;
	}

	/** Replace standalone or inline equipment. Omitted label/selection retain their current values. */
	replaceComponent(id: string, options: PipeNetworkComponentReplacement): PipeNetworkComponent | SegmentComponent
	{
		validateString(id, 'id');
		const target = this.require(this.#index.components.get(id), id);
		fields(options, ['definition', 'name', 'selection'], 'component');
		validateObject(options.definition, 'definition');
		const updated = { ...target.component, ...options, name: options.name === undefined ? target.component.name : options.name };

		if (target.segmentId !== undefined)
		{
			const parent = this.getSegment(target.segmentId)!;
			const result = this.replaceSegment(parent.id, { ...parent.segment,
				components: parent.segment.components.map(item => item.id === id ? updated as SegmentComponent : item) });
			return result.segment.components.find(item => item.id === id)!;
		}

		const placement = normalizePlacement(updated as PipeNetworkComponent) as PipeNetworkComponent;
		this.replacePlacement(placement);

		return placement;
	}

	/** Reconnect both ends of an installed segment atomically. */
	reconnectSegment(id: string, options: Pick<PipeNetworkSegmentOptions, 'from' | 'to'>): PipeNetworkSegment
	{
		const current = this.require(this.getSegment(id), id);
		fields(options, ['from', 'to'], 'segment');

		const placement = normalizePlacement({
			...current,
			ports: {
				inlet: nodeReference(options.from),
				outlet: nodeReference(options.to)
			}
		}) as PipeNetworkSegment;

		this.replacePlacement(placement);

		return placement;
	}

	/** Reconnect every named port of standalone equipment. Inline components follow their parent segment. */
	reconnectComponent(id: string, options: Pick<PipeNetworkComponentOptions, 'ports'>): PipeNetworkComponent
	{
		const current = this.require(this.getPlacement(id), id);

		if (current.kind !== 'component')
		{
			throw new PipeTypeError('Expected standalone component ID', { code: 'INVALID_INPUT', field: 'id', value: id });
		}

		fields(options, ['ports'], 'component');
		validateObject(options.ports, 'ports');
		fields(options.ports, Object.keys(options.ports), 'ports');
		const ports = Object.fromEntries(Object.entries(options.ports).map(([name, node]) => [name, nodeReference(node)]));
		const placement = normalizePlacement({ ...current, ports } as PipeNetworkComponent) as PipeNetworkComponent;
		this.replacePlacement(placement);

		return placement;
	}

	/** Remove an installed segment and all its inline components. Connection nodes remain. */
	removeSegment(id: string): PipeNetworkSegment
	{
		const current = this.require(this.getSegment(id), id);
		this.commit(this.#nodes, this.#placements.filter(item => item.id !== id));

		return current;
	}

	/** Remove standalone or inline equipment. Connection nodes and parent pipe remain. */
	removeComponent(id: string): PipeNetworkComponent | SegmentComponent
	{
		validateString(id, 'id');
		const target = this.require(this.#index.components.get(id), id);

		if (target.segmentId !== undefined)
		{
			const parent = this.getSegment(target.segmentId)!;
			this.replaceSegment(parent.id, { ...parent.segment, components: parent.segment.components.filter(item => item.id !== id) });
		}
		else
		{
			this.commit(this.#nodes, this.#placements.filter(item => item.id !== id));
		}

		return target.component;
	}

	/** Reject attached equipment by default; explicitly remove whole attached placements when requested. */
	removeNode(id: string, options: PipeNetworkNodeRemovalOptions = {}): PipeNetworkNode
	{
		const current = this.require(this.getNode(id), id);
		fields(options, ['attachments'], 'options');
		const mode = options.attachments === undefined ? 'reject' : options.attachments;

		if (mode !== 'reject' && mode !== 'remove')
		{
			throw new PipeTypeError('Expected reject or remove', { code: 'INVALID_INPUT', field: 'options.attachments', value: mode });
		}

		const attached = this.#placements.filter(item => Object.values(item.ports).includes(id));

		if (attached.length && mode === 'reject')
		{
			throw new PipeTypeError('Node has attached equipment; reconnect or remove it, or specify attachments: remove', { code: 'INVALID_PORT', field: 'id', value: id });
		}

		const removed = new Set(attached.map(item => item.id));
		this.commit(this.#nodes.filter(item => item.id !== id), this.#placements.filter(item => !removed.has(item.id)));

		return current;
	}

	/** Split an installed run at an explicit pipe length and component boundary, preserving its ID upstream. */
	splitSegment(id: string, options: PipeNetworkSplitOptions): PipeNetworkSplitResult
	{
		const original = this.require(this.getSegment(id), id);
		const result = prepareSplit(original, options);

		this.commit([...this.#nodes, result.node], this.#placements.flatMap(item => item.id === id ? [result.upstream, result.downstream] : [item]));
		return result;
	}

	/** Promote an inline component to a standalone placement with pressure nodes on each side. */
	exposeComponent(segmentId: string, componentId: string, options: PipeNetworkExposeOptions): PipeNetworkExposeResult
	{
		const original = this.require(this.getSegment(segmentId), segmentId);
		const result = prepareExposure(original, componentId, options);
		this.commit([...this.#nodes, result.nodes.upstream, result.nodes.downstream],
			this.#placements.flatMap(item => item.id === segmentId ? [result.upstream, result.component, result.downstream] : [item]));

		return result;
	}

	/** Apply an ordered batch to a private draft, then validate all connections and commit once. */
	edit(edits: readonly PipeNetworkEdit[]): this
	{
		if (!Array.isArray(edits))
		{
			throw new PipeTypeError('Expected an edits array', { code: 'INVALID_INPUT', field: 'edits', value: edits });
		}

		for (const key of Reflect.ownKeys(edits))
		{
			if (key === 'length')
			{
				continue;
			}

			if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= edits.length || !('value' in Object.getOwnPropertyDescriptor(edits, key)!))
			{
				throw new PipeTypeError('Edits require ordinary array entries', { code: 'INVALID_INPUT', field: `edits.${String(key)}`, value: edits });
			}
		}

		if (!edits.length)
		{
			return this;
		}

		const draft = new PipeNetwork({ id: this.id, name: this.name, metadata: this.metadata });
		draft.#deferConnections = true;
		draft.commit([...this.#nodes], [...this.#placements]);

		for (let i = 0; i < edits.length; i++)
		{
			if (!Object.hasOwn(edits, i))
			{
				throw new PipeTypeError('Edits cannot contain missing entries', { code: 'INVALID_INPUT', field: `edits[${i}]`, value: edits });
			}

			atField(`edits[${i}]`, () => applyEdit(draft, edits[i]!));
		}

		// The draft never escapes; failure leaves indexes, views and snapshots of this network untouched.
		this.commit(draft.#nodes, draft.#placements);
		return this;
	}

	private require<T>(value: T | undefined, id: string): T
	{
		if (value === undefined)
		{
			throw new PipeTypeError('Unknown ID or wrong entity kind', { code: 'INVALID_INPUT', field: 'id', value: id });
		}

		return value;
	}

	private replacePlacement(placement: PipeNetworkPlacement): void
	{
		if (this.#draftPositions)
		{
			// A rejected command discards the entire private draft, so no local
			// rollback is needed while releasing/reclaiming nested identities.
			this.#index.removeDraftPlacement(placement.id);
			this.#index.addPlacement(placement);
			this.#placements[this.#draftPositions.placements.get(placement.id)!] = placement;
			this.#placementView = undefined; this.#snapshot = undefined;
		}
		else
		{
			this.commit(this.#nodes, this.#placements.map(item => item.id === placement.id ? placement : item));
		}
	}

	/** Rebuild inferred connection constraints from retained equipment, then swap state only after validation. */
	private commit(nodes: PipeNetworkNode[], placements: PipeNetworkPlacement[]): void
	{
		if (this.#draftPositions)
		{
			// Structural edits (remove, split, expose) change ordering. Diff only
			// changed collections and update identities without rebuilding the index.
			const nextNodes = nodes === this.#nodes ? this.#index.nodes : new Map(nodes.map(item => [item.id, item]));
			const nextPlacements = placements === this.#placements ? this.#index.placements : new Map(placements.map(item => [item.id, item]));

			if (nodes !== this.#nodes)
			{
				for (const node of this.#nodes)
				{
					if (nextNodes.get(node.id) !== node)
					{
						this.#index.removeDraftNode(node.id);
					}
				}
			}

			if (placements !== this.#placements)
			{
				for (const placement of this.#placements)
				{
					if (nextPlacements.get(placement.id) !== placement)
					{
						this.#index.removeDraftPlacement(placement.id);
					}
				}
			}

			if (nodes !== this.#nodes)
			{
				for (const node of nodes)
				{
					if (this.#index.nodes.get(node.id) !== node)
					{
						this.#index.addNode(node);
					}
				}
			}

			if (placements !== this.#placements)
			{
				for (const placement of placements)
				{
					if (this.#index.placements.get(placement.id) !== placement)
					{
						this.#index.addPlacement(placement);
					}
				}
			}
		}
		else
		{
			const index = new AssemblyIndex(this.id, !this.#deferConnections);

			for (const node of nodes)
			{
				index.addNode(node);
			}

			for (const placement of placements)
			{
				index.addPlacement(placement);
			}

			this.#index = index;
		}

		if (this.#deferConnections)
		{
			this.#draftPositions = {
				nodes: nodes === this.#nodes && this.#draftPositions ? this.#draftPositions.nodes : new Map(nodes.map((item, i) => [item.id, i])),
				placements: placements === this.#placements && this.#draftPositions ? this.#draftPositions.placements : new Map(placements.map((item, i) => [item.id, i])),
			};
		}

		if (nodes !== this.#nodes)
		{
			this.#nodeView = undefined;
		}

		if (placements !== this.#placements)
		{
			this.#placementView = undefined;
		}

		this.#nodes = nodes;
		this.#placements = placements;
		this.#snapshot = undefined;
	}

	/** Immutable snapshot; repeated calls reuse it until the next successful edit. */
	toDefinition(): PipeNetworkDefinition
	{
		return this.#snapshot ??= normalizePipeNetworkDefinition(this);
	}

	toJSON(): PipeNetworkJSON
	{
		return Object.freeze({ schemaVersion: 1, kind: 'pipeNetwork', data: encodeSegmentData(this.toDefinition()) });
	}

	static fromDefinition(input: PipeNetworkDefinition): PipeNetwork
	{
		const definition = normalizePipeNetworkDefinition(input);
		const network = new PipeNetwork({ id: definition.id, name: definition.name, metadata: definition.metadata });

		for (const node of definition.nodes)
		{
			network.#index.addNode(node);
		}

		for (const placement of definition.placements)
		{
			network.#index.addPlacement(placement);
		}

		network.#nodes = [...definition.nodes];
		network.#nodeView = definition.nodes;
		network.#placementView = definition.placements;
		network.#placements = [...definition.placements];
		network.#snapshot = definition;

		return network;
	}

	static fromJSON(input: unknown): PipeNetwork
	{
		const value = typeof input === 'string' ? JSON.parse(input) : input;
		fields(value, ['schemaVersion', 'kind', 'data'], 'network');
		const json = value as PipeNetworkJSON;

		if (json.schemaVersion !== 1 || json.kind !== 'pipeNetwork')
		{
			throw new PipeTypeError('Unsupported physical network schema', { code: 'INVALID_INPUT', field: 'schemaVersion', value });
		}

		return PipeNetwork.fromDefinition(decodeSegmentData(json.data) as PipeNetworkDefinition);
	}
}
