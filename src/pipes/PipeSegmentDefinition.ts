import type { Catalogue, ComponentCatalogueSelection } from '../catalogues/core.js';
import type { Quantity } from '@neutrium/quantity';
import type { ComponentDefinition, ComponentMetadata } from '../components/Component.js';
import type { TwoPortMap } from '../components/TwoPortComponent.js';
import type { PortDetails } from '../connections/Port.js';
import type { DeepReadonly } from '../readonly.js';
import type { HydraulicSelection } from '../losses/types.js';
import type { ElbowFromPipeOptions } from '../fittings/Elbow.js';
import type { ValveFromPipeOptions } from '../valves/Valve.js';
import type { PipeDefinition } from './PipeDefinition.js';
import type { SegmentData } from './segment-data.js';
import type { CataloguePipeOptions } from '../catalogues/createPipeFromCatalogue.js';

export interface PipeSegmentOptions<P extends PipeDefinition = PipeDefinition> extends Pick<PortDetails, 'connection' | 'nominalSize'>
{
	pipe: P;
	/** Optional immutable catalogue used for future construction, excluded from snapshots. */
	catalogue?: Catalogue;
	id?: string;
	/** Defaults to Pipe segment. */
	name?: string;
	/** Straight pipe length, excluding installed components' face-to-face lengths. Zero is allowed. */
	length: string | Quantity;
	/** Optional absolute wall roughness; a hydraulic model may override it. */
	roughness?: string | Quantity;
	metadata?: ComponentMetadata;
}

/** A distinct placement of a reusable definition; operating state belongs to the application. */
export interface SegmentComponent<C extends ComponentDefinition<TwoPortMap> = ComponentDefinition<TwoPortMap>>
{
	readonly id: string;
	readonly name: string;
	readonly orientation: 'forward' | 'reverse';
	readonly selection?: HydraulicSelection;
	readonly definition: DeepReadonly<C>;
}

export interface SegmentComponentOptions<C extends ComponentDefinition<TwoPortMap> = ComponentDefinition<TwoPortMap>>
{
	/** Omit to generate a UUID. Preserve the ID when restoring a placement. */
	id?: string;
	name?: string;
	orientation?: 'forward' | 'reverse';
	selection?: HydraulicSelection;
	definition: C;
}

/** Replacement keeps the placement ID, label and orientation unless explicitly changed; undefined clears selection. */
export type SegmentComponentReplacement<C extends ComponentDefinition<TwoPortMap> = ComponentDefinition<TwoPortMap>> = Omit<SegmentComponentOptions<C>, 'id'>;

export type SegmentValveOptions = ValveFromPipeOptions & Omit<SegmentComponentOptions, 'definition'>;
export type SegmentElbowOptions = ElbowFromPipeOptions & Omit<SegmentComponentOptions, 'definition'>;
export interface SegmentCatalogueOptions extends Omit<ComponentCatalogueSelection, 'pipe'>, Omit<SegmentComponentOptions, 'definition'> {}
/** Dimensional catalogue selection plus the length and details of the resulting run. */
export type PipeSegmentCatalogueOptions = CataloguePipeOptions & Omit<PipeSegmentOptions, 'pipe' | 'catalogue'> & { catalogue?: never };
export interface PipeSegmentDefinition
{
	readonly id: string;
	readonly name: string;
	readonly pipe: DeepReadonly<PipeDefinition>;
	readonly length: Quantity;
	/** Physical default; undefined means unspecified, not hydraulically smooth. */
	readonly roughness?: Quantity;
	readonly ports: DeepReadonly<TwoPortMap>;
	readonly metadata?: ComponentMetadata;
	readonly components: readonly SegmentComponent[];
}

export interface PipeSegmentJSON
{
	readonly schemaVersion: 1;
	readonly kind: 'pipeSegment';
	readonly data: SegmentData;
}

