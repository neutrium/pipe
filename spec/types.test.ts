// Compile-only consumer tests against the shipped declarations.
import { Quantity } from '@neutrium/quantity';
import {
	Pipe, ASME_B36_10_Pipe, ASTM_B88_Tube, ASTM_B88M_Tube, ISO_11922_Pipe, BWG_Tube,
	type RawPipe, type ASTMB88Type, type ASTMB88MType, type PECompound,
	type PressureRating, type BWGGauge,
	type ASTMB88SearchOptions, type ASTMB88MSearchOptions, type ISOPipeSearchOptions,
} from '@neutrium/pipe/pipes';
import { isPipeError, PipeTypeError, PipeRangeError, type PipeErrorCode } from '@neutrium/pipe';

const raw: RawPipe = new Pipe("100mm", "6mm").raw("m");
const internalDiameter: number = raw.internalDiameter;
const quantityPipe = new Pipe(new Quantity("100mm"), new Quantity("6mm"));
const materialArea: Quantity = quantityPipe.materialCrossSectionalArea;
const rawMaterialArea: number = quantityPipe.raw().materialCrossSectionalArea;
const internalVolume: Quantity = quantityPipe.internalVolume("2m");
const materialVolume: Quantity = quantityPipe.materialVolume(new Quantity("200cm"));
const internalSurface: Quantity = quantityPipe.internalSurfaceArea("2m");
const externalSurface: Quantity = quantityPipe.externalSurfaceArea("2m");
const materialMass: Quantity = quantityPipe.mass("2m", new Quantity("7850kg/m3"));
const imperialTypes: ASTMB88Type[] = ASTM_B88_Tube.availableTypes();
const metricTypes: ASTMB88MType[] = ASTM_B88M_Tube.availableTypes();
const compounds: PECompound[] = ISO_11922_Pipe.availableCompounds();
const ratings: PressureRating[] = ISO_11922_Pipe.availablePressureRatings();
const gauges: BWGGauge[] = BWG_Tube.availableGauges();
const imperialOptions: ASTMB88SearchOptions = { type: "L" };
const metricOptions: ASTMB88MSearchOptions = { type: "B" };
const peOptions: ISOPipeSearchOptions = { pressureRating: "10", compound: "PE100" };
const imperial: ASTMB88Type = new ASTM_B88_Tube("1in", "L").type;
const metric: ASTMB88MType = new ASTM_B88M_Tube("10mm", "A").type;
const compound: PECompound = new ISO_11922_Pipe("200mm", "10", "PE80").compound;
const gauge: BWGGauge = new BWG_Tube("1in", "16").gauge;
ASME_B36_10_Pipe.find({ sizingSystem: "NPS", minimumInternalDiameter: "1in" });
ASTM_B88_Tube.find(imperialOptions);
ASTM_B88M_Tube.find(metricOptions);
ISO_11922_Pipe.find(peOptions);

// @ts-expect-error A bare number has no length units.
new Pipe("100mm", 6);
// @ts-expect-error Metric and imperial copper grades are distinct.
new ASTM_B88_Tube("1in", "A");
// @ts-expect-error Metric and imperial copper grades are distinct.
new ASTM_B88M_Tube("10mm", "K");
// @ts-expect-error Unknown PE compound.
new ISO_11922_Pipe("200mm", "10", "PE50");
// @ts-expect-error PN is a string designation from the supported set.
new ISO_11922_Pipe("200mm", "99");
// @ts-expect-error Unknown BWG gauge.
new BWG_Tube("1in", "100");
// @ts-expect-error Invalid grades are also rejected in searches.
ASTM_B88_Tube.find({ type: "X" });
// @ts-expect-error Invalid compounds are also rejected in searches.
ISO_11922_Pipe.find({ compound: "PE50" });
// @ts-expect-error BWG searches require an outer internalDiameter.
BWG_Tube.find({ minimumInternalDiameter: "1mm" });
// @ts-expect-error raw() returns numbers, not Quantity objects.
raw.internalDiameter.scalar;
// @ts-expect-error Length inputs require units.
quantityPipe.internalVolume(2);
// @ts-expect-error Material density inputs require units.
quantityPipe.mass("2m", 7850);

function inspectError(error: unknown): void {
	if(isPipeError(error)) {
		const code: PipeErrorCode = error.code;
		const field: string = error.field;
		const rejected: unknown = error.value;
		const alternatives: readonly (string | number)[] = error.allowedValues;
		// @ts-expect-error Alternative lists must not be mutated.
		error.allowedValues.push("other");
	}
	if(error instanceof PipeTypeError) {
		const builtIn: TypeError = error;
	}
	if(error instanceof PipeRangeError) {
		const builtIn: RangeError = error;
	}
}

// Public component entry points and third-party extension contracts.
import { Port, type PortDefinition } from '@neutrium/pipe/connections';
import { Component, TwoPortComponent, type ComponentDefinition } from '@neutrium/pipe/components';
import { Elbow, Tee, Reducer } from '@neutrium/pipe/fittings';
import { Valve } from '@neutrium/pipe/valves';

const port = Port.fromPipe(quantityPipe, { nominalSize: { system: 'DN', value: 100 } });
const structuralPort: PortDefinition = { internalDiameter: new Quantity('20mm') };
const elbow = new Elbow({ port, angle: 90 });
const tee = new Tee({ run: port, branch: structuralPort });
new Reducer({ inlet: port, outlet: structuralPort });
new Valve({ valveType: 'custom-valve', inlet: port });

class Strainer extends TwoPortComponent {
	readonly meshSize: Quantity;
	constructor(connection: PortDefinition, meshSize: Quantity) {
		super({ kind: 'strainer', inlet: connection });
		this.meshSize = meshSize;
	}
}

interface ManifoldPorts { supply: PortDefinition; drain: PortDefinition; vent: PortDefinition }
class Manifold extends Component<ManifoldPorts> {
	readonly model = 'M1';
	constructor() {
		super({ kind: 'manifold', ports: { supply: port, drain: structuralPort, vent: structuralPort } });
	}
}
// Interface-only implementations need no inheritance or registration.
const custom: ComponentDefinition<{ customPort: PortDefinition }> = {
	kind: 'my-component', ports: { customPort: structuralPort },
};
const definitions: ComponentDefinition[] = [elbow, tee, new Strainer(port, new Quantity('1mm')), new Manifold(), custom];
const customPort = new Component({ kind: 'custom', ports: { connection: { ...structuralPort, coating: 'PTFE' } } }).ports.connection;
const coating: string = customPort.coating;
// @ts-expect-error Port names remain specific to the component.
elbow.ports.branch;
// @ts-expect-error Port mappings are readonly.
tee.ports.branch = port;
// @ts-expect-error A port definition uses Quantity dimensions; Port handles string parsing.
new Elbow({ port: { internalDiameter: '20mm' } });
// @ts-expect-error Nominal designations require a known sizing system.
new Port({ internalDiameter: '20mm', nominalSize: { system: 'metric', value: 20 } });

import type { PipeDefinition } from '@neutrium/pipe';
import { PipeComponent } from '@neutrium/pipe/pipes';
import { positiveLength, nonNegativeLength, finiteNumber } from '@neutrium/pipe/validation';

const physicalPipe: PipeDefinition = quantityPipe;
const customPipe = { ...quantityPipe, model: 'custom' } satisfies PipeDefinition & { model: string };
const requiredOuterDiameter: Quantity = physicalPipe.outerDiameter;
const requiredWallThickness: Quantity = physicalPipe.wallThickness;
const requiredExternalArea: Quantity = physicalPipe.externalCrossSectionalArea;
const requiredMaterialArea: Quantity = physicalPipe.materialCrossSectionalArea;
type SameKeys<A, B> = [keyof A] extends [keyof B] ? [keyof B] extends [keyof A] ? true : false : false;
const matchingGeometryFields: SameKeys<PipeDefinition, RawPipe> = true;
// @ts-expect-error All six geometry fields are required in custom definitions.
const incompletePipe: PipeDefinition = { internalDiameter: quantityPipe.internalDiameter, internalCrossSectionalArea: quantityPipe.internalCrossSectionalArea };
// @ts-expect-error All six geometry fields are required in raw snapshots.
const incompleteRaw: RawPipe = { internalDiameter: 90, internalCrossSectionalArea: 6361.7 };
// @ts-expect-error Shared definition geometry is readonly.
physicalPipe.wallThickness = new Quantity('1mm');
const adaptedPipe = new PipeComponent(customPipe);
const retainedModel: string = adaptedPipe.pipe.model;
const adaptedDefinition: ComponentDefinition = adaptedPipe;
const optionalOuterDiameter: Quantity | undefined = adaptedPipe.ports.inlet.outerDiameter;
const customConnection = Port.fromPipe(customPipe);
// A connection still needs only bore geometry, even though a pipe definition is complete.
Port.fromPipe({ internalDiameter: quantityPipe.internalDiameter });
const positive: Quantity = positiveLength('1mm', 'meshSize');
const nonNegative: Quantity = nonNegativeLength(new Quantity('0m'), 'length');
const scalar: number = finiteNumber(0.5, 'opening');
// @ts-expect-error Custom pipes must supply their flow area.
new PipeComponent({ internalDiameter: quantityPipe.internalDiameter });
// @ts-expect-error Definitions use Quantity objects, not bare scalar dimensions.
const badPipe: PipeDefinition = { internalDiameter: 10, internalCrossSectionalArea: 20 };
// @ts-expect-error Known port names are retained for the adapter.
adaptedPipe.ports.branch;
// @ts-expect-error Unitless numbers are not length inputs.
positiveLength(10);
// @ts-expect-error Finite scalar validation does not coerce strings.
finiteNumber('1');

// Numeric schedules are accepted at every input boundary; outputs stay strings.
const numericSchedule: string = new ASME_B36_10_Pipe('100mm', 40).schedule;
const numericDNSchedule: string = ASME_B36_10_Pipe.fromDN(100, 40).schedule;
const numericNPSSchedule: string = ASME_B36_10_Pipe.fromNPS(4, 40).schedule;
const numericScheduleMatches: ASME_B36_10_Pipe[] = ASME_B36_10_Pipe.find({ schedule: 40 });
const numericScheduleSizes: number[] = ASME_B36_10_Pipe.availableSizes('DN', 40);
// @ts-expect-error Schedule inputs are strings or numbers, not booleans.
ASME_B36_10_Pipe.fromDN(100, true);

// Canonical names work across feature entry points and structural implementations.
import type { NominalSize } from '@neutrium/pipe/connections';
const designation: NominalSize = new ASTM_B88M_Tube('22mm', 'B').nominalSize;
const canonicalPort: PortDefinition = new Port({ internalDiameter: '20mm' });
const canonicalPortDiameter: Quantity = canonicalPort.internalDiameter;
const canonicalPressure: PressureRating = new ISO_11922_Pipe('200mm', '10').pressureRating;
ISO_11922_Pipe.find({ pressureRating: '10' });
const canonicalGauge: BWGGauge = new BWG_Tube('1in', '16').gauge;
// @ts-expect-error Canonical structural port dimensions are required.
const oldStructuralPort: PortDefinition = { diameter: new Quantity('20mm') };
// @ts-expect-error A canonical port must specify an internal diameter.
new Port({ outerDiameter: '20mm' });
// @ts-expect-error Pressure rating remains a typed string designation.
ISO_11922_Pipe.find({ pressureRating: 10 });

// Read-only declarations cover fields, catalogue rows and adopted custom data.
// @ts-expect-error Geometry cannot be reassigned.
quantityPipe.internalDiameter = new Quantity('1mm');
// @ts-expect-error Unspecified optional fields are also readonly.
port.outerDiameter = new Quantity('30mm');
// @ts-expect-error Custom port properties are readonly after attachment.
customPort.coating = 'steel';
// @ts-expect-error Custom pipe properties are readonly after attachment.
adaptedPipe.pipe.model = 'changed';
// @ts-expect-error The static catalogue reference cannot be replaced.
ASTM_B88_Tube.OD_DATA = [];
// @ts-expect-error Catalogue arrays cannot be extended.
ASTM_B88M_Tube.OD_DATA.push(400);
// @ts-expect-error Nested catalogue rows cannot be changed.
ASTM_B88_Tube.WT_DATA.L[0] = 1;
// @ts-expect-error Nested catalogue records cannot be changed.
ISO_11922_Pipe.SDR_DATA.PE100['10'] = 99;
// @ts-expect-error Gauge values cannot be changed.
BWG_Tube.BWG_DATA['16'] = 99;
// @ts-expect-error Component properties cannot be reassigned.
elbow.angle = 45;

import type { DeepReadonly } from '@neutrium/pipe';
const dataComponent = new Component({ kind: 'custom', ports: {
	connection: { internalDiameter: new Quantity('20mm'), coating: { layers: ['PTFE'] }, label() { return 'custom'; } },
} });
// @ts-expect-error Adopted custom data is recursively readonly.
dataComponent.ports.connection.coating.layers.push('steel');
const label: string = dataComponent.ports.connection.label();
const converted: Quantity = dataComponent.ports.connection.internalDiameter.to('m');
const readonlyDefinition: DeepReadonly<typeof customPipe> = adaptedPipe.pipe;
// Detached outputs remain mutable.
raw.internalDiameter = 0;
numericScheduleSizes.push(100);
numericScheduleMatches.splice(0);

// Symbol keys cannot name ports, including on inferred and explicit maps.
import type { ComponentOptions, PortMap } from '@neutrium/pipe/components';
const symbolPort = Symbol('outlet');
const symbolPorts = { inlet: structuralPort, [symbolPort]: structuralPort };
// @ts-expect-error Inferred maps must reject symbol-named ports.
new Component({ kind: 'custom', ports: symbolPorts });
// @ts-expect-error Explicit maps must reject symbol-named ports.
type InvalidComponent = Component<typeof symbolPorts>;
// @ts-expect-error Structural component contracts have the same restriction.
type InvalidDefinition = ComponentDefinition<typeof symbolPorts>;
// @ts-expect-error Options have the same restriction.
type InvalidOptions = ComponentOptions<typeof symbolPorts>;
// @ts-expect-error The default map must not erase symbol-keyed definitions.
const invalidPortMap: PortMap = symbolPorts;
const namedPorts: PortMap = { inlet: structuralPort, outlet: port };
new Component({ kind: 'custom', ports: namedPorts });
// Numeric JavaScript property names become strings at runtime.
new Component({ kind: 'numbered', ports: { 1: structuralPort } });

// Deprecated API names were removed in version 3.
// @ts-expect-error Use internalDiameter.
quantityPipe.id;
// @ts-expect-error Raw snapshots expose canonical dimensions only.
quantityPipe.raw().id;
// @ts-expect-error Use internalDiameter in Port options.
new Port({ diameter: '20mm' });
// @ts-expect-error Removed aliases cannot accompany canonical options.
new Port({ internalDiameter: '20mm', diameter: '20mm' });
// @ts-expect-error Use internalDiameter on Port instances.
canonicalPort.diameter;
// @ts-expect-error Use pressureRating in search filters.
ISO_11922_Pipe.find({ pn: '10' });
// @ts-expect-error Use pressureRating.
new ISO_11922_Pipe('200mm', '10').pn;
// @ts-expect-error Use standardDimensionRatio.
new ISO_11922_Pipe('200mm', '10').sdr;
// @ts-expect-error Use NOMINAL_SIZE_DATA.
ISO_11922_Pipe.NPS_DATA;
// @ts-expect-error Use gauge.
new BWG_Tube('1in', '16').bwg;
// @ts-expect-error Copper uses nominalSize.value and nominalSize.system.
new ASTM_B88_Tube('1in', 'K').nps;
// @ts-expect-error Copper uses nominalSize.value and nominalSize.system.
new ASTM_B88M_Tube('22mm', 'B').nps;

import { PipeSegment, type PipeSegmentOptions, type SegmentComponent, type SegmentValveOptions } from '@neutrium/pipe/pipes';
import type { ValveFromPipeOptions } from '@neutrium/pipe/valves';
import { normalizeHydraulics, normalizeLossSpecification, resolveComponentHydraulics, type PipeSegmentDefinition, type PipeSegmentJSON, type HydraulicModelSetInput, type FlowSectionInput, type ElbowFromPipeOptions } from '@neutrium/pipe';
import { findFittings, type FittingSearch } from '@neutrium/pipe/catalogues';
import { normalizePipeSegmentDefinition } from '@neutrium/pipe/segments';
import { reducerTaperAngle, type ReducerGeometry } from '@neutrium/pipe/geometry';
import { createComponentFromCatalogue, type CatalogueComponentOptions } from '@neutrium/pipe/catalogues';
import type { SegmentCatalogueOptions } from '@neutrium/pipe/pipes';
import type { SegmentCatalogueOptions as RootSegmentCatalogueOptions } from '@neutrium/pipe';
import { createPipeFromCatalogue, type CataloguePipeOptions } from '@neutrium/pipe/catalogues';
import { Catalogue, type PipeCatalogueProvider, type ComponentCatalogueProvider } from '@neutrium/pipe/catalogues/core';
import { asmePipeProvider } from '@neutrium/pipe/catalogues/providers/asme';
import { twoKProvider } from '@neutrium/pipe/catalogues/providers/two-k';
import { SegmentBuilder as LightweightSegment } from '@neutrium/pipe/segments';

const valveFromPipeOptions: ValveFromPipeOptions = { valveType: 'ball', connection: 'flanged' };
const derivedValve: Valve = Valve.fromPipe(quantityPipe, valveFromPipeOptions);
const segmentOptions: PipeSegmentOptions = { pipe: quantityPipe, length: '10m' };
const segment = new PipeSegment(segmentOptions);
const segmentValveOptions: SegmentValveOptions = { ...valveFromPipeOptions, id: 'isolation' };
const installedValve: SegmentComponent<Valve> = segment.addValve(segmentValveOptions);
const valveType: string = installedValve.definition.valveType;
const segmentLength: Quantity = segment.length;
const installedStrainer = segment.addComponent({ definition: new Strainer(port, new Quantity('1mm')) });
const meshSize: Quantity = installedStrainer.definition.meshSize;
// @ts-expect-error The factory derives its ports from the pipe.
Valve.fromPipe(quantityPipe, { valveType: 'ball', inlet: port });
// @ts-expect-error Pipe lengths require units.
new PipeSegment({ pipe: quantityPipe, length: 10 });
// @ts-expect-error Branching tees are not inline components.
segment.addComponent({ definition: tee });
// @ts-expect-error Placement snapshots are readonly.
segment.components.push(installedValve);
// @ts-expect-error Shared definitions are readonly after attachment.
installedStrainer.definition.meshSize = new Quantity('2mm');
// @ts-expect-error Placement identities cannot be changed.
installedValve.id = 'other';

// Segment snapshots expose structural data, never class methods removed by serialization.

const assemblyData: PipeSegmentDefinition = segment.toDefinition();
const assemblyJSON: PipeSegmentJSON = segment.toJSON();
const restoredSegment = PipeSegment.fromJSON(assemblyJSON);
const restoredName: string = restoredSegment.components[0]!.name;
const elbowFromPipe: ElbowFromPipeOptions = { catalogueKey: 'twoK/elbow-90-r1.5' };
const installedBend: SegmentComponent<Elbow> = segment.addElbow({ ...elbowFromPipe, name: 'Bend' });
const internalSection: FlowSectionInput = { name: 'Throat', area: '10cm2', hydraulicDiameter: '30mm' };
const directionalData: HydraulicModelSetInput = { kind: 'paths', models: [{ id: 'forward', name: 'Example', loss: { kind: 'fixedK', k: 2 }, flowPath: ['inlet', 'outlet'], referencePort: 'inlet', direction: 'forward', reference: { kind: 'section', section: internalSection } }] };
resolveComponentHydraulics(new Valve({ valveType: 'custom', inlet: port, hydraulicModels: directionalData }), { model: 'forward' });
normalizeHydraulics({ name: 'Example', loss: { kind: 'fixedK', k: 1 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] }, { inlet: port, outlet: port });
normalizeLossSpecification({ name: 'Example', loss: { kind: 'fixedK', k: 1 } });
const search: FittingSearch = { method: 'threeK', category: 'elbow', angle: 90, connection: 'flanged' };
findFittings(search);
// @ts-expect-error a snapshot has no executable pipe methods
assemblyData.pipe.raw('m');
// @ts-expect-error component placement identity is immutable
installedBend.name = 'Changed';
// @ts-expect-error invalid physical direction
segment.addElbow({ orientation: 'sideways' });
void restoredName;


const roughSegment = new PipeSegment({ pipe: quantityPipe, length: '10m', roughness: '0.045mm' });
const defaultRoughness: Quantity | undefined = normalizePipeSegmentDefinition(roughSegment).roughness;
const reducerGeometry: ReducerGeometry = new Reducer({ inlet: port, outlet: structuralPort, length: '20cm' });
const taperAngle: Quantity = reducerTaperAngle(reducerGeometry);
// @ts-expect-error Absolute roughness requires units.
new PipeSegment({ pipe: quantityPipe, length: '10m', roughness: 0.045 });
// @ts-expect-error Snapshot defaults are immutable.
normalizePipeSegmentDefinition(roughSegment).roughness = new Quantity('1mm');

import { PipeNetwork, normalizePipeNetworkDefinition, type PipeNetworkDefinition } from '@neutrium/pipe/network';
const physicalNetwork = new PipeNetwork({ name: 'Plant' });
const connectionA = physicalNetwork.addNode({ name: 'A', elevation: '-1m' });
const connectionB = physicalNetwork.addNode({ name: 'B', elevation: '0m' });
const installedSegment = physicalNetwork.addSegment({ segment: roughSegment, from: connectionA, to: connectionB.id });
physicalNetwork.addComponent({ name: 'Valve', definition: new Valve({ valveType: 'ball', inlet: port }), ports: { inlet: connectionA, outlet: connectionB } });
const physicalDefinition: PipeNetworkDefinition = normalizePipeNetworkDefinition(physicalNetwork);
const restoredPhysical: PipeNetwork = PipeNetwork.fromJSON(JSON.stringify(physicalNetwork));
// @ts-expect-error Hydraulic node roles are not physical assembly properties.
physicalNetwork.addNode({ name: 'A', kind: 'fixedHead', elevation: '0m' });
// @ts-expect-error Connection geometry and node arrays are immutable.
physicalDefinition.nodes.push(connectionA);
// @ts-expect-error A physical node is not a solver node.
const hydraulicRole: string = connectionA.kind;


const catalogueOptions: CatalogueComponentOptions = { pipe: quantityPipe, method: 'fixedK' };
const catalogueComponent: ComponentDefinition = createComponentFromCatalogue('elbow-45-r1', catalogueOptions);
const cataloguePlacementOptions: SegmentCatalogueOptions = { method: 'twoK', valveType: 'ball', id: 'catalogue-valve' };
const rootCatalogueOptions: RootSegmentCatalogueOptions = cataloguePlacementOptions;
const cataloguePlacement: SegmentComponent = segment.addCatalogue('valve-gate-ball-plug-beta1', rootCatalogueOptions);
segment.addCatalogue('threeK/valve-gate');
// Open method names allow an injected custom provider; unavailable names fail at runtime.
segment.addCatalogue('valve-gate', { method: 'manufacturer' });
// @ts-expect-error Segment catalogue helpers derive the pipe geometry.
segment.addCatalogue('threeK/valve-gate', { pipe: quantityPipe });
// @ts-expect-error The factory requires pipe dimensions.
createComponentFromCatalogue('valve-gate', { method: 'threeK' });
// @ts-expect-error Nominal diameter requires units.
createComponentFromCatalogue('elbow-45-r1', { ...catalogueOptions, nominalDiameter: 100 });
// @ts-expect-error The catalogue key is the first argument, not part of the options object.
createComponentFromCatalogue({ pipe: quantityPipe, catalogueKey: 'threeK/valve-gate' });
// @ts-expect-error Catalogue options cannot contain a second key.
createComponentFromCatalogue('elbow-45-r1', { ...catalogueOptions, catalogueKey: 'fixedK/elbow-90-square' });


const customPipeProvider: PipeCatalogueProvider = { method: 'custom', create: () => quantityPipe };
const customComponentProvider: ComponentCatalogueProvider = { method: 'supplier', keys: ['valve'], create: (_key, options) => ({
    kind: 'custom-valve', ports: { inlet: Port.fromPipe(options.pipe), outlet: Port.fromPipe(options.pipe) },
}) };
const injectedCatalogue = new Catalogue({ pipes: [asmePipeProvider, customPipeProvider], components: [twoKProvider, customComponentProvider],
    defaults: { pipeMethod: 'ASME_B36_10_Pipe', componentMethod: 'twoK' } });
const lightSegment: LightweightSegment = LightweightSegment.fromCatalogue('100mm', { catalogue: injectedCatalogue, length: '1m', schedule: 40 });
lightSegment.addCatalogue('valve-globe');
lightSegment.addCatalogue('valve', { method: 'supplier', parameters: { model: 'test' } });
LightweightSegment.fromJSON('{}', { catalogue: injectedCatalogue });
LightweightSegment.fromDefinition(lightSegment.toDefinition(), { catalogue: injectedCatalogue });
const injectedConvenience: PipeSegment = PipeSegment.fromCatalogue('100mm', { catalogue: injectedCatalogue, length: '1m', schedule: 40 });
injectedConvenience.addValve({ valveType: 'gate' });
// @ts-expect-error A lightweight catalogue factory requires explicit catalogue context.
LightweightSegment.fromCatalogue('100mm', { length: '1m', schedule: 40 });
// @ts-expect-error The lightweight builder has no implicitly bundled valve factory.
lightSegment.addValve({ valveType: 'gate' });
// @ts-expect-error Defaults are immutable.
injectedCatalogue.defaults.componentMethod = 'supplier';
// @ts-expect-error Registration keys are immutable.
injectedCatalogue.componentKeys.push('supplier/other');
// @ts-expect-error Components still require physical pipe dimensions.
injectedCatalogue.createComponent('supplier/valve', {});
// @ts-expect-error Unknown options are not provider parameters.
injectedCatalogue.createPipe('100mm', { random: 'value' });
// @ts-expect-error Injected providers return structural geometry, not a guaranteed ASME concrete class.
const injectedASME: ASME_B36_10_Pipe = injectedConvenience.pipe;
import type { PipeSegmentCatalogueOptions } from '@neutrium/pipe/pipes';
import type { PipeSegmentCatalogueOptions as RootPipeSegmentCatalogueOptions } from '@neutrium/pipe';
const cataloguePipeOptions: CataloguePipeOptions = { method: 'ASME_B36_10_Pipe', schedule: 40 };
const cataloguePipe: PipeDefinition = createPipeFromCatalogue('100mm', cataloguePipeOptions);
const catalogueRunOptions: PipeSegmentCatalogueOptions = { ...cataloguePipeOptions, length: '10m' };
const rootCatalogueRunOptions: RootPipeSegmentCatalogueOptions = catalogueRunOptions;
const catalogueRun: PipeSegment = PipeSegment.fromCatalogue('100mm', rootCatalogueRunOptions);
createPipeFromCatalogue('1in', { method: 'ASTM_B88_Tube', type: 'L' });
createPipeFromCatalogue('22mm', { method: 'ASTM_B88M_Tube', type: 'B' });
createPipeFromCatalogue('200mm', { method: 'ISO_11922_Pipe', pressureRating: '10', compound: 'PE80' });
createPipeFromCatalogue('1in', { method: 'BWG_Tube', gauge: '16' });
// @ts-expect-error ASME selection requires a schedule.
createPipeFromCatalogue('100mm', { method: 'ASME_B36_10_Pipe' });
// @ts-expect-error B88 tube types differ from B88M tube types.
createPipeFromCatalogue('1in', { method: 'ASTM_B88_Tube', type: 'B' });
// @ts-expect-error A segment must have a length.
PipeSegment.fromCatalogue('100mm', cataloguePipeOptions);
// @ts-expect-error Size requires units.
createPipeFromCatalogue(100, cataloguePipeOptions);
// @ts-expect-error The factory derives pipe geometry from the dimensional catalogue.
PipeSegment.fromCatalogue('100mm', { ...catalogueRunOptions, pipe: quantityPipe });

// Catalogue method literals retain concrete return types, including segment geometry.
const inferredSteel = createPipeFromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40 });
const inferredSchedule: string = inferredSteel.schedule;
const inferredDN: number = PipeSegment.fromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40, length: '1m' }).pipe.dn;
const inferredCopperType: 'K' | 'L' | 'M' = createPipeFromCatalogue('1in', { method: 'ASTM_B88_Tube', type: 'L' }).type;
const inferredMetricType: 'A' | 'B' | 'C' = createPipeFromCatalogue('22mm', { method: 'ASTM_B88M_Tube', type: 'B' }).type;
const inferredCompound: 'PE80' | 'PE100' = createPipeFromCatalogue('200mm', { method: 'ISO_11922_Pipe', pressureRating: '10' }).compound;
const inferredGauge: string = createPipeFromCatalogue('1in', { method: 'BWG_Tube', gauge: '16' }).gauge;
// @ts-expect-error Steel is not a copper tube.
inferredSteel.type;
const dynamicCatalogueOptions: CataloguePipeOptions = Math.random() < .5 ? { method: 'ASME_B36_10_Pipe', schedule: 40 } : { method: 'ASTM_B88M_Tube', type: 'B' };
const dynamicPipe = createPipeFromCatalogue('100mm', dynamicCatalogueOptions);
// @ts-expect-error A dynamic method requires narrowing before using steel-only fields.
dynamicPipe.schedule;

import type { ValveCharacteristicInput, ValvePerformance, EquipmentPerformance } from '@neutrium/pipe';
const openingCharacteristic = { kind: 'kv', referenceDensity: '1000kg/m3', definition: {
    kind: 'interpolation', method: 'pchip', points: [[0, 0], [.5, 20], [1, 40]],
} } satisfies ValveCharacteristicInput;
const curveValve = Valve.fromPipe(new Pipe('110mm', '5mm'), { valveType: 'globe', characteristic: openingCharacteristic });
const valvePerformance: ValvePerformance | undefined = curveValve.performance;
const equipmentPerformance: EquipmentPerformance | undefined = valvePerformance;
// @ts-expect-error Capacity coefficients require an explicit water-density convention.
const ambiguousCapacity: ValveCharacteristicInput = { kind: 'cv', definition: openingCharacteristic.definition };
// @ts-expect-error K requires a velocity reference port.
const ambiguousK: ValveCharacteristicInput = { kind: 'k', definition: openingCharacteristic.definition };
void equipmentPerformance; void ambiguousCapacity; void ambiguousK;

import type { PortResistanceJunction, JunctionModel, JunctionPortResistance } from '@neutrium/pipe/losses';
const portResistance: JunctionPortResistance = { inflowK: 1, outflowK: 2 };
const typedJunction = { kind: 'junction', model: 'portResistance', version: 1, ports: ['run1', 'run2', 'branch'],
    parameters: { headBasis: 'piezometric', coefficients: { run1: portResistance, run2: portResistance, branch: portResistance } },
} satisfies PortResistanceJunction;
const genericJunction: JunctionModel = typedJunction;
// @ts-expect-error The port resistance model has an explicit piezometric-head basis.
const wrongBasis: PortResistanceJunction['parameters']['headBasis'] = 'total';
void genericJunction; void wrongBasis;


// Network editing retains typed immutable placements, including inline components.
const editableNetwork = new PipeNetwork();
const lookupNode: import('@neutrium/pipe/network').PipeNetworkNode | undefined = editableNetwork.getNode('node');
const lookupSegment: import('@neutrium/pipe/network').PipeNetworkSegment | undefined = editableNetwork.getSegment('run');
const lookupComponent: import('@neutrium/pipe/network').PipeNetworkComponent | import('@neutrium/pipe').SegmentComponent | undefined = editableNetwork.getComponent('valve');
const replacementOptions: import('@neutrium/pipe/network').PipeNetworkComponentReplacement = { definition: new Valve({ valveType: 'gate', inlet: new Port({ internalDiameter: '90mm' }) }) };
editableNetwork.replaceComponent('valve', replacementOptions);
editableNetwork.replaceNode('node', { name: 'Updated', elevation: '1m' });
editableNetwork.reconnectSegment('run', { from: 'a', to: { id: 'b' } });
editableNetwork.reconnectComponent('valve', { ports: { inlet: 'a', outlet: 'b' } });
editableNetwork.removeNode('node', { attachments: 'remove' });
// @ts-expect-error Node replacement cannot assign a new ID.
editableNetwork.replaceNode('node', { id: 'different', name: 'N', elevation: '0m' });
// @ts-expect-error Attachments require an explicit supported policy.
editableNetwork.removeNode('node', { attachments: 'ignore' });
// @ts-expect-error Reconnection requires both segment ends.
editableNetwork.reconnectSegment('run', { from: 'a' });
if (lookupNode) {
    // @ts-expect-error Lookup nodes are immutable.
    lookupNode.name = 'Changed';
}
void lookupSegment; void lookupComponent;


const customPerformance: import('@neutrium/pipe/components').CustomPerformance = {
    kind: 'custom', model: 'example/filter', version: 1, ports: ['inlet', 'outlet'], parameters: { resistance: 10 },
};
const customEquipment = new Component({ kind: 'filter', ports: { inlet: new Port({ internalDiameter: '90mm' }), outlet: new Port({ internalDiameter: '90mm' }) }, performance: customPerformance });
// @ts-expect-error Custom model version is required.
const unversionedCustom: import('@neutrium/pipe').CustomPerformance = { kind: 'custom', model: 'example/filter', ports: ['inlet', 'outlet'], parameters: {} };
// @ts-expect-error Performance ports are readonly.
customPerformance.ports.push('extra');
void customEquipment; void unversionedCustom;

const pressureSplit: import('@neutrium/pipe/network').PipeNetworkSplitResult = editableNetwork.splitSegment('run', {
    upstreamLength: '20m', cut: { afterComponent: 'v1' }, node: { name: 'Tap', elevation: '3m' }, downstream: { id: 'tail' },
});
const exposedDevice: import('@neutrium/pipe/network').PipeNetworkExposeResult = editableNetwork.exposeComponent('run', 'v1', {
    upstreamLength: '5m', nodes: { upstream: { name: 'Before', elevation: '2m' }, downstream: { name: 'After', elevation: '2m' } },
});
const relocatedParent: string | null | undefined = exposedDevice.mapping.components[0]?.segmentId;
// @ts-expect-error Component boundary cannot specify multiple alternatives.
const ambiguousCut: import('@neutrium/pipe/network').PipeNetworkSegmentCut = { beforeComponent: 'v1', componentIndex: 0 };
// @ts-expect-error Pressure nodes require an explicit elevation.
editableNetwork.splitSegment('run', { upstreamLength: '2m', cut: { componentIndex: 0 }, node: { name: 'Tap' } });
// @ts-expect-error Result mapping is readonly.
pressureSplit.mapping.segmentIds[0] = 'changed';
void relocatedParent; void ambiguousCut;

const batchEdits: readonly import('@neutrium/pipe/network').PipeNetworkEdit[] = [
    { type: 'addNode', options: { id: 'new', name: 'New', elevation: '0m' } },
    { type: 'reconnectSegment', id: 'run', options: { from: 'new', to: 'b' } },
    { type: 'replaceComponent', id: 'valve', options: replacementOptions },
];
const batchResult: import('@neutrium/pipe').PipeNetwork = editableNetwork.edit(batchEdits);
// @ts-expect-error Batch reconnect requires both segment ends.
editableNetwork.edit([{ type: 'reconnectSegment', id: 'run', options: { from: 'a' } }]);
// @ts-expect-error The batch API accepts commands, not callbacks.
editableNetwork.edit(() => {});
const editableRun = new PipeSegment({ pipe: new Pipe('100mm', '5mm'), length: '1m' });
const segmentReplacement: import('@neutrium/pipe/segments').SegmentComponentReplacement<Valve> = { definition: new Valve({ valveType: 'gate', inlet: new Port({ internalDiameter: '90mm' }) }) };
const insertedValve: import('@neutrium/pipe').SegmentComponent<Valve> = editableRun.insertComponent(0, { id: 'v', ...segmentReplacement });
const replacedValve: import('@neutrium/pipe/pipes').SegmentComponent<Valve> = editableRun.replaceComponent('v', segmentReplacement);
const movedValve: import('@neutrium/pipe/segments').SegmentComponent = editableRun.moveComponent('v', 0);
const foundValve: import('@neutrium/pipe').SegmentComponent | undefined = editableRun.getComponent('v');
editableRun.removeComponent('v');
// @ts-expect-error Replacement cannot change a placement's identity.
editableRun.replaceComponent('v', { ...segmentReplacement, id: 'different' });
// @ts-expect-error Replacement requires a definition.
editableRun.replaceComponent('v', { name: 'Label' });
void batchResult; void insertedValve; void replacedValve; void movedValve; void foundValve;
