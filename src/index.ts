// Keep the public API explicit; supporting contracts have one feature owner.
export { Pipe, PipeComponent, PipeSegment, normalizePipeSegmentDefinition, ASME_B36_10_Pipe, ASTM_B88_Tube, ASTM_B88M_Tube, ISO_11922_Pipe, BWG_Tube } from './pipes/index.js';
export type {
	RawPipe, PipeDefinition, PipeComponentOptions, PipeSearchOptions, ASMEPipeSearchOptions, NominalSizingSystem,
	PipeSegmentOptions, PipeSegmentCatalogueOptions, SegmentComponent, SegmentComponentOptions, SegmentComponentReplacement, SegmentValveOptions, SegmentElbowOptions, SegmentCatalogueOptions, PipeSegmentDefinition, PipeSegmentJSON,
	ASTMB88SearchOptions, ASTMB88Type, ASTMB88MSearchOptions, ASTMB88MType,
	ISOPipeSearchOptions, PECompound, PressureRating, BWGSearchOptions, BWGGauge,
} from './pipes/index.js';
export { Port } from './connections/index.js';
export type { PortOptions, PortDetails, PortDefinition, NominalSize } from './connections/index.js';
export { Component, TwoPortComponent } from './components/index.js';
export type {
	ComponentDefinition, ComponentOptions, ComponentMetadata, ComponentMetadataValue, PortMap,
	TwoPortComponentOptions, TwoPortMap, DeepReadonly, EquipmentPerformance, EquipmentPerformanceInput, CustomPerformance,
} from './components/index.js';
export { Elbow, Tee, Reducer } from './fittings/index.js';
export type { ElbowOptions, ElbowFromPipeOptions, TeeOptions, TeePortMap, ReducerOptions } from './fittings/index.js';
export { Valve, normalizeValvePerformance } from './valves/index.js';
export type { ValveOptions, ValveFromPipeOptions, ValveCharacteristicInput, ValveCharacteristic, ValvePerformanceInput, ValvePerformance } from './valves/index.js';
export { positiveLength, nonNegativeLength, finiteNumber, lengthQuantity, densityQuantity } from './validation.js';
export { PipeError, PipeTypeError, PipeRangeError, isPipeError } from './errors.js';
export type { PipeErrorCode, PipeErrorDetails } from './errors.js';
export * from './losses/index.js';
export * from './pumps/index.js';

export { reducerTaperAngle } from './geometry.js';
export type { ReducerGeometry } from './geometry.js';

export * from './network/index.js';
export type { CatalogueBinding, InjectedPipeSegmentCatalogueOptions } from './pipes/SegmentBuilder.js';

export { SegmentBuilder } from './pipes/SegmentBuilder.js';
export { resolveSegmentComponentOrientation } from './pipes/orientation.js';
export type { OrientedSegmentSelection } from './pipes/orientation.js';
