import type { Quantity } from '@neutrium/quantity';
import { SegmentBuilder } from './SegmentBuilder.js';
import type { CatalogueBinding, InjectedPipeSegmentCatalogueOptions } from './SegmentBuilder.js';
import type { PipeDefinition } from './PipeDefinition.js';
import type { PipeSegmentOptions, PipeSegmentCatalogueOptions, PipeSegmentDefinition, SegmentComponent, SegmentValveOptions, SegmentElbowOptions } from './PipeSegmentDefinition.js';
import { validateOptions } from '../internal/options.js';
import { Elbow } from '../fittings/Elbow.js';
import { Valve } from '../valves/Valve.js';
import { builtInInlineCatalogue } from '../catalogues/built-in-inline.js';
import type { CataloguePipe, CataloguePipeOptions } from '../catalogues/createPipeFromCatalogue.js';
export type { PipeSegmentOptions, PipeSegmentCatalogueOptions, SegmentComponent, SegmentComponentOptions, SegmentComponentReplacement, SegmentValveOptions, SegmentElbowOptions, SegmentCatalogueOptions, PipeSegmentDefinition, PipeSegmentJSON } from './PipeSegmentDefinition.js';
export type { CatalogueBinding, InjectedPipeSegmentCatalogueOptions } from './SegmentBuilder.js';

/** Convenience builder with built-in catalogue factories and valve/elbow shortcuts. */
export class PipeSegment<P extends PipeDefinition = PipeDefinition> extends SegmentBuilder<P>
{
	constructor(options: PipeSegmentOptions<P>)
	{
		validateOptions(options, ['id', 'name', 'pipe', 'length', 'roughness', 'connection', 'nominalSize', 'metadata', 'catalogue']);

		super({ ...options, catalogue: options.catalogue === undefined ? builtInInlineCatalogue : options.catalogue });
	}

	/**
	 * Create a run from a dimensional catalogue, e.g. `fromCatalogue('100mm',
	 * { method: 'ASME_B36_10_Pipe', schedule: 40, length: '10m' })`.
	 * Size selection follows the catalogue constructor; length is the straight pipe length.
	 */
	static fromCatalogue<M extends CataloguePipeOptions['method']>(size: string | Quantity, options: Extract<PipeSegmentCatalogueOptions, { method: M }> & { method: M }): PipeSegment<CataloguePipe<M>>;
	static fromCatalogue(size: string | Quantity, options: InjectedPipeSegmentCatalogueOptions): PipeSegment;
	static fromCatalogue(size: string | Quantity, options: PipeSegmentCatalogueOptions | InjectedPipeSegmentCatalogueOptions): PipeSegment
	{
		validateOptions(options, ['catalogue', 'method', 'schedule', 'type', 'pressureRating', 'compound', 'gauge', 'parameters',
			'id', 'name', 'length', 'roughness', 'connection', 'nominalSize', 'metadata']);

		return super.fromCatalogue(size, { ...options,
			catalogue: options.catalogue === undefined ? builtInInlineCatalogue : options.catalogue }) as PipeSegment;
	}

	/** Create and append a valve using the segment's connection dimensions and default details. */
	addValve(options: SegmentValveOptions): SegmentComponent<Valve>
	{
		validateOptions(options, ['id', 'name', 'orientation', 'selection', 'valveType', 'characteristic', 'boreDiameter', 'faceToFaceLength', 'metadata', 'catalogueKey', 'nominalDiameter', 'hydraulics', 'hydraulicModels', 'connection', 'nominalSize']);

		const { id, name, orientation, selection, ...valveOptions } = options;
		const selectedId = this.selectId(id);
		const definition = Valve.fromPipe(this.ports.inlet, {
			...valveOptions,
			connection: valveOptions.connection === undefined ? this.ports.inlet.connection : valveOptions.connection,
		});

		return this.addComponent({ id: selectedId, name, orientation, selection, definition });
	}

	/** Append an elbow with inherited connection dimensions and catalogue characteristics. */
	addElbow(options: SegmentElbowOptions = {}): SegmentComponent<Elbow>
	{
		validateOptions(options, ['id', 'name', 'orientation', 'selection', 'angle', 'bendRadius', 'metadata', 'catalogueKey', 'nominalDiameter', 'hydraulics', 'hydraulicModels', 'connection', 'nominalSize']);

		const { id, name, orientation, selection, ...elbowOptions } = options;
		const selectedId = this.selectId(id);
		const definition = Elbow.fromPipe(this.ports.inlet, { ...elbowOptions,
			connection: elbowOptions.connection === undefined ? this.ports.inlet.connection : elbowOptions.connection });

		return this.addComponent({ id: selectedId, name, orientation, selection, definition });
	}

	static fromDefinition(input: PipeSegmentDefinition, options: CatalogueBinding = {}): PipeSegment
	{
		return super.fromDefinition(input, options) as PipeSegment;
	}

	static fromJSON(input: unknown, options: CatalogueBinding = {}): PipeSegment
	{
		return super.fromJSON(input, options) as PipeSegment;
	}
}
