import { registerAssemblyReader } from '../internal/assembly-input.js';
import type { Catalogue, PipeCatalogueSelection } from '../catalogues/core.js';
import type { Quantity } from '@neutrium/quantity';
import type { ComponentDefinition, ComponentMetadata } from '../components/Component.js';
import type { TwoPortMap } from '../components/TwoPortComponent.js';
import type { DeepReadonly } from '../readonly.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { validateObject, validateString } from '../internal/validation.js';
import { lockProperties } from '../internal/readonly.js';
import { prepareSegmentComponent } from '../internal/segment-component.js';
import { segmentRoughness } from '../internal/segment-roughness.js';
import { validateOptions } from '../internal/options.js';
import { encodeSegmentData, decodeSegmentData } from './segment-data.js';
import { normalizePipeSegmentDefinition } from './normalizePipeSegmentDefinition.js';
import { nonNegativeLength } from '../validation.js';
import { PipeComponent } from './PipeComponent.js';
import type { PipeDefinition } from './PipeDefinition.js';
import type { PipeSegmentOptions, SegmentComponent, SegmentComponentOptions, SegmentComponentReplacement, SegmentCatalogueOptions, PipeSegmentDefinition, PipeSegmentJSON } from './PipeSegmentDefinition.js';

export type { PipeSegmentOptions, SegmentComponent, SegmentComponentOptions, SegmentComponentReplacement, SegmentCatalogueOptions, PipeSegmentDefinition, PipeSegmentJSON } from './PipeSegmentDefinition.js';

/** Catalogue context for future additions; restoration itself never performs a lookup. */
export interface CatalogueBinding { catalogue?: Catalogue; }
export type InjectedPipeSegmentCatalogueOptions = PipeCatalogueSelection & Omit<PipeSegmentOptions, 'pipe' | 'catalogue'> & { catalogue: Catalogue };

/**
 * A uniform pipe run with an ordered, editable collection of inline components.
 * Pipe geometry and component definitions are shared and frozen on attachment.
 * This assembly does not evaluate pressure loss, operating state or network topology.
 */
export class SegmentBuilder<P extends PipeDefinition = PipeDefinition> implements PipeSegmentDefinition
{
	readonly id: string;
	readonly name: string;
	readonly pipe: DeepReadonly<P>;
	readonly length: Quantity;
	readonly roughness?: Quantity;
	readonly ports: DeepReadonly<TwoPortMap>;
	readonly metadata?: ComponentMetadata;
	#catalogue?: Catalogue;
	#components: SegmentComponent[] = [];
	#componentMap = new Map<string, SegmentComponent>();
	#componentView?: readonly SegmentComponent[];
	#snapshot?: PipeSegmentDefinition;

	/** Catalogue is construction context and is never part of a data snapshot. */
	protected get catalogue(): Catalogue | undefined { return this.#catalogue; }
	#ids = new Set<string>();


	constructor(options: PipeSegmentOptions<P>)
	{
		validateOptions(options, ['id', 'name', 'pipe', 'length', 'roughness', 'connection', 'nominalSize', 'metadata', 'catalogue']);

		if (options.catalogue !== undefined)
		{
			requireCatalogue(options.catalogue);
		}

		this.#catalogue = options.catalogue;
		const { pipe, length, connection, nominalSize, metadata } = options;
		this.id = options.id === undefined ? globalThis.crypto.randomUUID() : options.id;
		this.name = options.name === undefined ? 'Pipe segment' : options.name;

		validateString(this.id, 'id', 'INVALID_COMPONENT');
		validateString(this.name, 'name', 'INVALID_COMPONENT');

		this.#ids.add(this.id);
		// Reject invalid length before adopting caller-owned geometry.
		this.length = nonNegativeLength(length, 'length', 'Segment length');
		this.roughness = segmentRoughness(options.roughness, pipe);
		const adapter = new PipeComponent(pipe, { connection, nominalSize, metadata });
		this.pipe = adapter.pipe;
		this.ports = adapter.ports;
		this.metadata = adapter.metadata;

		lockProperties(this, ['id', 'name', 'pipe', 'length', 'roughness', 'ports', 'metadata', 'components']);

		registerAssemblyReader(this, 'segment', () => ({ id: this.id, name: this.name, pipe: this.pipe,
			length: this.length, roughness: this.roughness, ports: this.ports, metadata: this.metadata,
			components: this.#componentView ??= Object.freeze([...this.#components]) }));
	}

	/** Create a run with an explicitly supplied catalogue and its configured default method. */
	static fromCatalogue(size: string | Quantity, options: InjectedPipeSegmentCatalogueOptions): SegmentBuilder
	{
		validateOptions(options, ['catalogue', 'method', 'schedule', 'type', 'pressureRating', 'compound', 'gauge', 'parameters',
			'id', 'name', 'length', 'roughness', 'connection', 'nominalSize', 'metadata']);

		const { catalogue, id, name, length, roughness, connection, nominalSize, metadata, ...pipeOptions } = options;
		const pipe = requireCatalogue(catalogue).createPipe(size, pipeOptions);

		return new this({ pipe, catalogue, id, name, length, roughness, connection, nominalSize, metadata });
	}

	/** Frozen snapshot in inlet-to-outlet insertion order; previous snapshots remain unchanged. */
	get components(): readonly SegmentComponent[]
	{
		return this.#componentView ??= Object.freeze([...this.#components]);
	}

	/**
	 * Create and append an inline fitting by catalogue key, inheriting the segment's port details.
	 * Short keys require a method or configured catalogue default. Tees need explicit network connections and cannot be appended.
	 * Returns the placement; failed additions leave the segment unchanged.
	 */
	addCatalogue(catalogueKey: string, options: SegmentCatalogueOptions = {}): SegmentComponent
	{
		validateOptions(options, ['id', 'name', 'orientation', 'selection', 'method', 'valveType',
			'nominalDiameter', 'metadata', 'connection', 'nominalSize', 'parameters']);

		const { id, name, orientation, selection, ...componentOptions } = options;
		const selectedId = this.selectId(id);
		const definition = requireCatalogue(this.#catalogue).createComponent(catalogueKey, { ...componentOptions, pipe: this.ports.inlet,
			connection: componentOptions.connection === undefined ? this.ports.inlet.connection : componentOptions.connection });

		return this.addComponent({ id: selectedId, name, orientation, selection, definition: definition as ComponentDefinition<TwoPortMap> });
	}

	/** Detached, immutable data; later builder edits do not change this snapshot. */
	toDefinition(): PipeSegmentDefinition
	{
		return this.#snapshot ??= normalizePipeSegmentDefinition(this);
	}

	/**
	 * Return a versioned JSON-compatible snapshot. Called automatically by `JSON.stringify(segment)`.
	 * Quantities retain their values and units. Custom data must not contain cycles, symbols, functions, or accessors.
	 */
	toJSON(): PipeSegmentJSON
	{
		return Object.freeze({ schemaVersion: 1, kind: 'pipeSegment', data: encodeSegmentData(this.toDefinition()) });
	}

	/**
	 * Restore a segment from JSON text or a {@link PipeSegmentJSON} object, preserving IDs and saved coefficients.
	 * No catalogue lookup is performed. Restored component definitions contain data rather than class methods.
	 * @throws SyntaxError for invalid JSON text, or a validation error for invalid assembly data.
	 */
	static fromJSON(input: unknown, options: CatalogueBinding = {}): SegmentBuilder
	{
		const value = typeof input === 'string' ? JSON.parse(input) : input;
		validateOptions(value, ['schemaVersion', 'kind', 'data']);

		if (value.schemaVersion !== 1 || value.kind !== 'pipeSegment' || Object.keys(value).some(key => !['schemaVersion', 'kind', 'data'].includes(key)))
		{
			throw new PipeTypeError('Unsupported segment schema', { code: 'INVALID_INPUT', field: 'schemaVersion', value });
		}

		return this.fromDefinition(decodeSegmentData(value.data) as PipeSegmentDefinition, options);
	}

	/** Restore an editable segment from a data snapshot, preserving IDs without modifying the supplied data. */
	static fromDefinition(input: PipeSegmentDefinition, options: CatalogueBinding = {}): SegmentBuilder
	{
		validateOptions(options, ['catalogue']);

		const value = normalizePipeSegmentDefinition(input);
		const inlet = value.ports.inlet;
		const segment = new this({ id: value.id, name: value.name, pipe: value.pipe, length: value.length, roughness: value.roughness,
			metadata: value.metadata, catalogue: options.catalogue, connection: inlet.connection, nominalSize: inlet.nominalSize });
		segment.#components = [...value.components];
		segment.#componentMap = new Map(value.components.map(item => [item.id, item]));
		segment.#componentView = value.components;
		segment.#snapshot = value;
		segment.#ids = new Set([value.id, ...value.components.map(placement => placement.id)]);

		return segment;
	}

	/** Append equipment; all known connection details must match the segment. */
	addComponent<C extends ComponentDefinition<TwoPortMap>>(options: SegmentComponentOptions<C>): SegmentComponent<C>
	{
		return this.insertComponent(this.#components.length, options);
	}

	/** Insert before the current item at index; component count appends. */
	insertComponent<C extends ComponentDefinition<TwoPortMap>>(index: number, options: SegmentComponentOptions<C>): SegmentComponent<C>
	{
		this.checkIndex(index, this.#components.length);
		validateOptions(options, ['id', 'name', 'orientation', 'selection', 'definition']);
		const selectedId = this.selectId(options.id);
		const placement = prepareSegmentComponent(options, selectedId, this.ports);

		// All validation precedes mutation. Append retains O(1) index maintenance.
		this.#components.splice(index, 0, placement);
		this.#ids.add(selectedId);
		this.#componentMap.set(selectedId, placement);
		this.invalidate();

		return placement;
	}

	getComponent(id: string): SegmentComponent | undefined
	{
		validateString(id, 'id');
		return this.#componentMap.get(id);
	}

	/** Keep ID and position; omitted name/orientation/selection retain their values. Explicit undefined clears selection. */
	replaceComponent<C extends ComponentDefinition<TwoPortMap>>(id: string, options: SegmentComponentReplacement<C>): SegmentComponent<C>
	{
		const current = this.requireComponent(id);

		validateOptions(options, ['name', 'orientation', 'selection', 'definition']);
		validateObject(options.definition, 'definition');

		const placement = prepareSegmentComponent({ ...current, ...options,
			name: options.name === undefined ? current.name : options.name,
			orientation: options.orientation === undefined ? current.orientation : options.orientation }, id, this.ports);

		this.#components[this.#components.indexOf(current)] = placement;
		this.#componentMap.set(id, placement);
		this.invalidate();

		return placement;
	}

	removeComponent(id: string): SegmentComponent
	{
		const current = this.requireComponent(id);
		this.#components.splice(this.#components.indexOf(current), 1);
		this.#componentMap.delete(id); this.#ids.delete(id);
		this.invalidate();

		return current;
	}

	/** Move an existing item to its final zero-based index, without changing identity or orientation. */
	moveComponent(id: string, index: number): SegmentComponent
	{
		const current = this.requireComponent(id);
		this.checkIndex(index, this.#components.length - 1);
		const previous = this.#components.indexOf(current);

		if (previous !== index)
		{
			this.#components.splice(previous, 1); this.#components.splice(index, 0, current); this.invalidate();
		}

		return current;
	}

	private requireComponent(id: string): SegmentComponent
	{
		const current = this.getComponent(id);

		if (!current)
		{
			throw new PipeTypeError('Unknown component ID', { code: 'INVALID_INPUT', field: 'id', value: id });
		}

		return current;
	}

	private checkIndex(index: number, maximum: number): void
	{
		if (!Number.isSafeInteger(index) || index < 0 || index > maximum)
		{
			throw new PipeRangeError('Component index is outside the allowed range', { code: 'INVALID_INPUT', field: 'index', value: index });
		}
	}

	private invalidate(): void
	{
		this.#componentView = undefined; this.#snapshot = undefined;
	}

	protected selectId(id: string | undefined): string
	{
		if(id !== undefined)
		{
			validateString(id, 'id', 'INVALID_COMPONENT');

			if(this.#ids.has(id))
			{
				throw new PipeRangeError('Component ID must be unique within the segment', { code: 'INVALID_COMPONENT', field: 'id', value: id });
			}

			return id;
		}

		let generated: string;

		do
		{
			generated = globalThis.crypto.randomUUID();
		}
		while (this.#ids.has(generated));

		return generated;
	}
}

function requireCatalogue(catalogue: Catalogue | undefined): Catalogue
{
	if (!catalogue || typeof catalogue.createPipe !== 'function' || typeof catalogue.createComponent !== 'function')
	{
		throw new PipeTypeError('Supply a catalogue for catalogue construction', { code: 'INVALID_INPUT', field: 'catalogue', value: catalogue });
	}

	return catalogue;
}
