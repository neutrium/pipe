// Consumer declarations: features own their contracts; shared types use their canonical entry point.
import { Quantity } from '@neutrium/quantity';
import * as root from '@neutrium/pipe';
import * as pipes from '@neutrium/pipe/pipes';
import * as connections from '@neutrium/pipe/connections';
import * as components from '@neutrium/pipe/components';
import * as fittings from '@neutrium/pipe/fittings';
import * as valves from '@neutrium/pipe/valves';
import * as errors from '@neutrium/pipe/errors';
import { Curve, type CurveSpecification } from '@neutrium/math';
import type { PumpCurveInput, PumpCurveDefinitionInput } from '@neutrium/pipe/pumps';
import { Pump, normalizePumpPerformance } from '@neutrium/pipe/pumps';
import type { PumpPerformance, PumpCurvePointInput } from '@neutrium/pipe/pumps';
import { normalizeHydraulicSelection } from '@neutrium/pipe/losses';
import { resolveSegmentComponentOrientation, type OrientedSegmentSelection } from '@neutrium/pipe/segments';

const oriented: OrientedSegmentSelection = resolveSegmentComponentOrientation({ orientation: 'reverse' });
const selectedPath: readonly [string, string] = oriented.flowPath;
root.resolveSegmentComponentOrientation({ orientation: 'forward', selection: { model: 'pending' } });
pipes.resolveSegmentComponentOrientation({ orientation: 'forward' });
// @ts-expect-error Resolved paths are immutable.
oriented.flowPath[0] = 'outlet';
// @ts-expect-error Inline orientation has exactly two supported values.
resolveSegmentComponentOrientation({ orientation: 'sideways' });
void selectedPath;

const pipe: pipes.PipeDefinition = new pipes.Pipe('25mm', '2mm');
const portPipe: pipes.PipeDefinition = pipe;
const nominalSize: connections.NominalSize = { system: 'DN', value: 20 };
const portDetails: connections.PortDetails = { nominalSize, connection: 'flanged' };
const portOptions: connections.PortOptions = { ...portDetails, internalDiameter: pipe.internalDiameter };
const port: connections.PortDefinition = new connections.Port(portOptions);

const componentPipe: pipes.PipeDefinition = portPipe;
const componentPort: connections.PortDefinition = port;
const componentNominal: connections.NominalSize = nominalSize;
const componentDetails: connections.PortDetails = portDetails;
const componentMetadata: components.ComponentMetadata = { model: 'Example' };
const componentOptions: components.ComponentOptions = { kind: 'custom', ports: { supply: componentPort }, metadata: componentMetadata };
const twoPortOptions: components.TwoPortComponentOptions = { kind: 'custom', inlet: componentPort };
const adapterOptions: pipes.PipeComponentOptions = { ...componentDetails, metadata: componentMetadata };
const componentMap: components.PortMap = new components.Component(componentOptions).ports;
const twoPortMap: components.TwoPortMap = new components.TwoPortComponent(twoPortOptions).ports;
const component: components.ComponentDefinition = new pipes.PipeComponent(componentPipe, adapterOptions);
const readonlyPipe: components.DeepReadonly<typeof componentPipe> = new pipes.PipeComponent(componentPipe).pipe;

const fittingPort: connections.PortDefinition = port;
const fittingNominal: connections.NominalSize = nominalSize;
const fittingMetadata: components.ComponentMetadata = componentMetadata;
const elbowOptions: fittings.ElbowOptions = { port: fittingPort, metadata: fittingMetadata };
const teeOptions: fittings.TeeOptions = { run: fittingPort };
const reducerOptions: fittings.ReducerOptions = { inlet: fittingPort, outlet: { internalDiameter: new Quantity('10mm') } };
const fittingMap: components.DeepReadonly<components.TwoPortMap> = new fittings.Elbow(elbowOptions).ports;
const teeMap: fittings.TeePortMap = new fittings.Tee(teeOptions).ports;
const fitting: components.ComponentDefinition = new fittings.Reducer(reducerOptions);

const valvePort: connections.PortDefinition = port;
const valveNominal: connections.NominalSize = nominalSize;
const valveMetadata: components.ComponentMetadata = componentMetadata;
const valveOptions: valves.ValveOptions = { valveType: 'ball', inlet: valvePort, metadata: valveMetadata };
const valveMap: components.DeepReadonly<components.TwoPortMap> = new valves.Valve(valveOptions).ports;
const valve: components.ComponentDefinition = new valves.Valve(valveOptions);

const errorCode: errors.PipeErrorCode = 'INVALID_PORT';
const errorDetails: errors.PipeErrorDetails = { code: errorCode, field: 'port', value: null };
const error: root.PipeError = new errors.PipeError('Invalid port', errorDetails);
const rootOptions: root.ValveOptions = valveOptions;
const rootDefinition: root.ComponentDefinition = valve;
const rootMap: root.TeePortMap = teeMap;

// Implementation helpers and source layout are not part of the public API.
// @ts-expect-error tableKeys is an internal catalogue helper.
import { tableKeys } from '@neutrium/pipe/validation';
// @ts-expect-error Deep implementation imports are not exported by the package.
import { freezeDefinition } from '@neutrium/pipe/dist/internal/readonly.js';

// Cross-feature convenience exports have been removed; use the owner or root.
// @ts-expect-error TwoPortMap belongs to components.
import type { TwoPortMap as ValvePortMap } from '@neutrium/pipe/valves';
// @ts-expect-error Shared metadata belongs to components.
import type { ComponentMetadata as FittingMetadata } from '@neutrium/pipe/fittings';
// @ts-expect-error PortDefinition belongs to connections.
import type { PortDefinition as ComponentPort } from '@neutrium/pipe/components';
// @ts-expect-error PipeDefinition belongs to pipes.
import type { PipeDefinition as ConnectionPipe } from '@neutrium/pipe/connections';
// @ts-expect-error NominalSize belongs to connections.
import type { NominalSize as PipeNominalSize } from '@neutrium/pipe/pipes';
const rootPortMap: root.TwoPortMap = twoPortMap;
const rootMetadata: root.ComponentMetadata = componentMetadata;
const rootNominalSize: root.NominalSize = nominalSize;
const rootPipe: root.PipeDefinition = pipe;
const rootPort: root.PortDefinition = port;


const point: PumpCurvePointInput = { flow: new Quantity('1L/s'), head: '20m' };
const physicalPump = new Pump({ inlet: port, curve: [{ flow: '0L/s', head: '30m' }, point] });
const performance: PumpPerformance = physicalPump.performance;
const evaluatedFlow: Quantity = physicalPump.flowAt('20m');
const evaluatedQuantityFlow: Quantity = physicalPump.flowAt(new Quantity('20m'));
// @ts-expect-error Inverse evaluation requires unit-bearing head.
physicalPump.flowAt(20);

const mathCurve: PumpCurveDefinitionInput = {
	definition: Curve.polynomial({ coefficients: [40, -3, -.5], domain: [0, 6] }).toDefinition(),
	flowScale: '10m3/h', headScale: '1m',
};
const equationPump = new Pump({ inlet: port, curve: mathCurve });

const specification: CurveSpecification = equationPump.performance.curve.definition;
const head: number = Curve.compile(specification).curve.evaluate(2);
const canonicalSampleCurve: root.PumpCurve = physicalPump.performance.curve;
// @ts-expect-error Normalized curves are generic specifications, not point arrays.
const normalizedPoints: readonly PumpCurvePointInput[] = physicalPump.performance.curve;
// @ts-expect-error The old normalized physical point type has been removed.
import type { PumpCurvePoint } from '@neutrium/pipe/pumps';

const pendingFit: PumpCurveInput = {
	definition: { kind: 'fit', model: 'polynomial', degree: 2, points: [[0, 40], [2, 32], [4, 20]] },
	flowScale: new Quantity('1L/s'), headScale: '1m',
};
new Pump({ inlet: port, curve: pendingFit });
// @ts-expect-error A mathematical curve still requires unit-bearing physical scales.
new Pump({ inlet: port, curve: { definition: mathCurve.definition, flowScale: 1, headScale: '1m' } });
// @ts-expect-error Executable callbacks cannot be serialized as a pump curve.
new Pump({ inlet: port, curve: { definition: (q: number) => 40 - q * q, flowScale: '1L/s', headScale: '1m' } });
const structuralPump: root.ComponentDefinition = physicalPump;
normalizePumpPerformance({ kind: 'pump', curve: [{ flow: '0L/s', head: '30m' }, point], flowPath: ['inlet', 'outlet'] }, physicalPump.ports);
normalizeHydraulicSelection({ flowPath: ['inlet', 'outlet'] }, physicalPump.ports);
// @ts-expect-error Attached performance is immutable.
performance.curve.push(point);
// @ts-expect-error Pump data must have units.
new Pump({ inlet: port, curve: [{ flow: 1, head: '20m' }] });

// Canonical curve names and distinct assembly entry points.
import { SegmentBuilder } from '@neutrium/pipe/segments';
import { SegmentBuilder as RootSegmentBuilder } from '@neutrium/pipe';
const builderConstructor: typeof SegmentBuilder = RootSegmentBuilder;
const leanBuilder = new SegmentBuilder({ pipe: new root.Pipe('100mm', '5mm'), length: '1m' });
// @ts-expect-error Lightweight builders do not expose built-in valve shortcuts.
leanBuilder.addValve({ valveType: 'gate' });
// @ts-expect-error The lightweight export has an explicit, distinct name.
import { PipeSegment as OldLightweightSegment } from '@neutrium/pipe/segments';
// @ts-expect-error Use PumpCurve for the canonical output.
import type { PumpCurveSpecification } from '@neutrium/pipe/pumps';
// @ts-expect-error Use PumpCurveDefinitionInput for a generic specification input.
import type { PumpCurveSpecificationInput } from '@neutrium/pipe/pumps';

const staticLoss: root.HydraulicCharacteristicsInput = {
    name: 'Resistance', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'],
};
const modelSet: root.HydraulicModelSetInput = { kind: 'paths', models: [{ ...staticLoss, id: 'default' }] };
const valveCurve: root.ValveCharacteristicInput = {
    kind: 'k', referencePort: 'inlet', definition: { kind: 'polynomial', coefficients: [2], domain: [0, 1] },
};
const sharedPorts = { inlet: port, outlet: port };
const pumpPerformance: root.PumpPerformanceInput = { kind: 'pump', flowPath: ['inlet', 'outlet'], curve: mathCurve };
new root.Component({ kind: 'custom', ports: sharedPorts });
new root.Component({ kind: 'custom', ports: sharedPorts, hydraulics: staticLoss });
new root.Component({ kind: 'custom', ports: sharedPorts, hydraulicModels: modelSet });
new root.Component({ kind: 'custom', ports: sharedPorts, performance: pumpPerformance });
// @ts-expect-error Static characteristics and model sets are mutually exclusive.
new root.Component({ kind: 'custom', ports: sharedPorts, hydraulics: staticLoss, hydraulicModels: modelSet });
// @ts-expect-error Performance and static characteristics are mutually exclusive.
new root.Component({ kind: 'custom', ports: sharedPorts, hydraulics: staticLoss, performance: pumpPerformance });
// @ts-expect-error Performance and model sets are mutually exclusive.
new root.TwoPortComponent({ kind: 'custom', inlet: port, hydraulicModels: modelSet, performance: pumpPerformance });
// @ts-expect-error The named options type also enforces exclusivity.
const conflictingOptions: root.ComponentOptions = { kind: 'custom', ports: sharedPorts, hydraulicModels: modelSet, performance: pumpPerformance };
new root.Valve({ valveType: 'gate', inlet: port, characteristic: valveCurve });
root.Valve.fromPipe(port, { valveType: 'gate', characteristic: valveCurve });
const fullRun = new root.PipeSegment({ pipe: new root.Pipe('100mm', '5mm'), length: '1m' });
fullRun.addValve({ valveType: 'gate', characteristic: valveCurve });
// @ts-expect-error A valve curve and catalogue loss cannot both describe its resistance.
new root.Valve({ valveType: 'gate', inlet: port, characteristic: valveCurve, catalogueKey: 'threeK/valve-gate' });
// @ts-expect-error Convenience options retain the same exclusive union.
root.Valve.fromPipe(port, { valveType: 'gate', characteristic: valveCurve, hydraulics: staticLoss });
// @ts-expect-error Segment convenience options retain the same exclusive union.
fullRun.addValve({ valveType: 'gate', characteristic: valveCurve, hydraulicModels: modelSet });
// @ts-expect-error Catalogue and explicit data conflict for fittings as well.
root.Elbow.fromPipe(port, { catalogueKey: 'fixedK/elbow-45-r1', hydraulics: staticLoss });
// @ts-expect-error Segment elbow options retain exclusivity.
fullRun.addElbow({ hydraulics: staticLoss, hydraulicModels: modelSet });
// @ts-expect-error Pipe adapters cannot carry two resistance sources.
new root.PipeComponent(new root.Pipe('100mm', '5mm'), { hydraulics: staticLoss, hydraulicModels: modelSet });
const unnamedNetworkComponent: root.PipeNetworkComponentOptions = { definition: physicalPump, ports: { inlet: 'a', outlet: 'b' } };
new root.PipeNetwork().addComponent(unnamedNetworkComponent);
