import type { Quantity } from '@neutrium/quantity';
import type { ComponentDefinition, ComponentMetadata } from '../components/Component.js';
import type { PortDefinition } from '../connections/Port.js';
import type { PipeSegmentDefinition } from '../pipes/PipeSegmentDefinition.js';
import type { HydraulicSelection } from '../losses/types.js';
import type { SegmentData } from '../pipes/segment-data.js';

export interface PipeNetworkOptions
{
	readonly id?: string;
	readonly name?: string;
	readonly metadata?: ComponentMetadata;
}

export interface PipeNetworkNodeOptions
{
	readonly id?: string;
	readonly name: string;
	/** Elevation relative to the assembly datum; negative elevations are permitted. */
	readonly elevation: string | Quantity;
	/** Optional declared connection dimensions; attached ports must be compatible. */
	readonly port?: PortDefinition;
	readonly metadata?: ComponentMetadata;
}

/** A physical connection location, with no pressure-boundary or demand role. */
export interface PipeNetworkNode
{
	readonly id: string;
	readonly name: string;
	readonly elevation: Quantity;
	readonly port?: PortDefinition;
	readonly metadata?: ComponentMetadata;
}

export type PipeNetworkNodeReference = string | Pick<PipeNetworkNode, 'id'>;

export interface PipeNetworkSegmentOptions
{
	readonly segment: PipeSegmentDefinition;
	/** Connect the segment's inlet and outlet respectively. */
	readonly from: PipeNetworkNodeReference;
	readonly to: PipeNetworkNodeReference;
}

export interface PipeNetworkComponentOptions
{
	readonly id?: string;
	/** Defaults to the hydraulic characteristic name, or the component kind. */
	readonly name?: string;
	readonly definition: ComponentDefinition;
	/** Exactly one connection node per named component port. */
	readonly ports: Readonly<Record<string, PipeNetworkNodeReference>>;
	/** Optional characteristic/path selection; never an operating state. */
	readonly selection?: HydraulicSelection;
}

export interface PipeNetworkSegment
{
	readonly kind: 'segment';
	/** The installed segment's identity and label are retained. */
	readonly id: string;
	readonly name: string;
	readonly segment: PipeSegmentDefinition;
	readonly ports: {
		readonly inlet: string;
		readonly outlet: string
	};
}

export interface PipeNetworkComponent
{
	readonly kind: 'component';
	readonly id: string;
	readonly name: string;
	readonly definition: ComponentDefinition;
	readonly ports: Readonly<Record<string, string>>;
	readonly selection?: HydraulicSelection;
}

export type PipeNetworkPlacement = PipeNetworkSegment | PipeNetworkComponent;

export interface PipeNetworkDefinition
{
	readonly id: string;
	readonly name: string;
	readonly metadata?: ComponentMetadata;
	readonly nodes: readonly PipeNetworkNode[];
	readonly placements: readonly PipeNetworkPlacement[];
}

export interface PipeNetworkJSON
{
	readonly schemaVersion: 1;
	readonly kind: 'pipeNetwork';
	readonly data: SegmentData;
}

/** Replace equipment while retaining its placement ID, connections and inline orientation. */
export interface PipeNetworkComponentReplacement
{
	readonly definition: ComponentDefinition;
	/** Omit to retain the current label. */
	readonly name?: string;
	/** Omit to retain; explicitly undefined clears the selection. */
	readonly selection?: HydraulicSelection;
}

export interface PipeNetworkNodeRemovalOptions
{
	/** Default reject. remove deletes entire attached placements, including segment fittings. */
	readonly attachments?: 'reject' | 'remove';
}

/** Boundary between ordered inline components; index 0 is before the first component. */
export type PipeNetworkSegmentCut =
	| { readonly beforeComponent: string; readonly afterComponent?: never; readonly componentIndex?: never }
	| { readonly afterComponent: string; readonly beforeComponent?: never; readonly componentIndex?: never }
	| { readonly componentIndex: number; readonly beforeComponent?: never; readonly afterComponent?: never };

export interface PipeNetworkSplitOptions
{
	/** Straight-pipe length allocated upstream; downstream receives the remainder. */
	readonly upstreamLength: string | Quantity;
	readonly cut: PipeNetworkSegmentCut;
	/** A new node with explicit elevation; existing node IDs cannot be reused. */
	readonly node: PipeNetworkNodeOptions;
	/** Defaults to a new ID and a label derived from the original segment. */
	readonly downstream?: Pick<PipeNetworkOptions, 'id' | 'name'>;
}

export interface PipeNetworkExposeOptions
{
	readonly upstreamLength: string | Quantity;
	/** Locations along the original segment, independent of component orientation. */
	readonly nodes: { readonly upstream: PipeNetworkNodeOptions; readonly downstream: PipeNetworkNodeOptions };
	readonly downstream?: Pick<PipeNetworkOptions, 'id' | 'name'>;
}

/** Physical ID mapping only; hydraulic overrides and operating scenarios are not rewritten. */
export interface PipeNetworkRefinementMapping
{
	readonly originalSegmentId: string;
	readonly segmentIds: readonly [string, string];
	/** null means the component is now a standalone network placement. */
	readonly components: readonly { readonly componentId: string; readonly segmentId: string | null }[];
}

export interface PipeNetworkSplitResult
{
	readonly upstream: PipeNetworkSegment;
	readonly node: PipeNetworkNode;
	readonly downstream: PipeNetworkSegment;
	readonly mapping: PipeNetworkRefinementMapping;
}

export interface PipeNetworkExposeResult
{
	readonly upstream: PipeNetworkSegment;
	readonly component: PipeNetworkComponent;
	readonly nodes: { readonly upstream: PipeNetworkNode; readonly downstream: PipeNetworkNode };
	readonly downstream: PipeNetworkSegment;
	readonly mapping: PipeNetworkRefinementMapping;
}

/** Ordered batch commands. Individual definitions stay valid; cross-placement connectivity is checked at final commit. */
export type PipeNetworkEdit =
	| { readonly type: 'addNode'; readonly options: PipeNetworkNodeOptions }
	| { readonly type: 'addSegment'; readonly options: PipeNetworkSegmentOptions }
	| { readonly type: 'addComponent'; readonly options: PipeNetworkComponentOptions }
	| { readonly type: 'replaceNode'; readonly id: string; readonly options: Omit<PipeNetworkNodeOptions, 'id'> }
	| { readonly type: 'replaceSegment'; readonly id: string; readonly segment: PipeSegmentDefinition }
	| { readonly type: 'replaceComponent'; readonly id: string; readonly options: PipeNetworkComponentReplacement }
	| { readonly type: 'reconnectSegment'; readonly id: string; readonly options: Pick<PipeNetworkSegmentOptions, 'from' | 'to'> }
	| { readonly type: 'reconnectComponent'; readonly id: string; readonly options: Pick<PipeNetworkComponentOptions, 'ports'> }
	| { readonly type: 'removeNode'; readonly id: string; readonly options?: PipeNetworkNodeRemovalOptions }
	| { readonly type: 'removeSegment'; readonly id: string }
	| { readonly type: 'removeComponent'; readonly id: string }
	| { readonly type: 'splitSegment'; readonly id: string; readonly options: PipeNetworkSplitOptions }
	| { readonly type: 'exposeComponent'; readonly segmentId: string; readonly componentId: string; readonly options: PipeNetworkExposeOptions };
