/** Lightweight assembly builder. Catalogue construction requires an injected catalogue. */
export { SegmentBuilder } from './pipes/SegmentBuilder.js';
export type { CatalogueBinding, InjectedPipeSegmentCatalogueOptions } from './pipes/SegmentBuilder.js';
export { normalizePipeSegmentDefinition } from './pipes/normalizePipeSegmentDefinition.js';
export { resolveSegmentComponentOrientation } from './pipes/orientation.js';
export type { OrientedSegmentSelection } from './pipes/orientation.js';
export type { PipeSegmentOptions, PipeSegmentDefinition, PipeSegmentJSON, SegmentComponent, SegmentComponentOptions, SegmentComponentReplacement, SegmentCatalogueOptions } from './pipes/PipeSegmentDefinition.js';
