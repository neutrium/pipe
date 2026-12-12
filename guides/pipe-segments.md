# Assembling pipe runs

Use `PipeSegment` to describe a uniform pipe run with an ordered list of inline components. Start with a pipe definition and straight-pipe length, then append fittings or valves. The segment stores the physical assembly for your application to display, save, or pass to a hydraulic evaluator.

## Create a run from a pipe catalogue

Use the same size-first, options-second form to select the pipe and create its run:

```ts
import { PipeSegment } from '@neutrium/pipe/pipes';

const run = PipeSegment.fromCatalogue('100mm', {
    method: 'ASME_B36_10_Pipe',
    schedule: 40,
    length: '12m',
    name: 'Pump discharge',
    connection: 'flanged',
    roughness: '0.045mm',
});
run.addCatalogue('valve-globe', { method: 'twoK' });
```

Here `method` selects a dimensional catalogue; on `addCatalogue()` it selects a fitting loss method. The segment factory supports all five pipe and tube catalogues and their existing size policies. Size requires units, such as `'100mm'` for ASME DN100 or `'4in'` for NPS4. See [pipe catalogue factories](pipe.md#catalogue-factory) for the options for each catalogue. A segment also requires `length` and accepts the usual `id`, `name`, `roughness`, `connection`, `nominalSize` and `metadata`.

This synchronous method can select any pipe catalogue by name, so `PipeSegment` includes all five dimensional datasets when bundled. Focused pipe class imports remain independently tree-shakable. For selected datasets, use the lightweight `SegmentBuilder` from `/segments` with an injected catalogue.

## Create a run and add fittings

```ts
import { ASME_B36_10_Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({
    name: 'Pump discharge',
    pipe: ASME_B36_10_Pipe.fromDN(100, 40),
    length: '12m',
    roughness: '0.045mm', // Optional physical default for this run.
    connection: 'flanged',
    metadata: { service: 'Cooling water' },
});

const bend = run.addElbow({
    name: 'Outlet bend',
    catalogueKey: 'threeK/elbow-90-flanged-r2',
});

const isolation = run.addValve({
    name: 'Isolation valve',
    valveType: 'ball',
    catalogueKey: 'threeK/valve-ball',
});

console.log(run.length.to('m').scalar.toNumber()); // 12
console.log(run.components.map(item => item.name)); // Outlet bend, Isolation valve
console.log(isolation.definition.hydraulics?.loss);
```

The helpers derive inlet and outlet dimensions from the segment pipe. They also carry its nominal size and default connection label into the component. You can supply `connection` or `nominalSize` in the helper options. A known connection type must agree with the segment; an override cannot bypass compatibility checks. `addElbow()` can be called without options for a 90° elbow with unknown loss data; `addValve()` requires a `valveType`.

Choose a correlation with `catalogueKey`, or supply `hydraulics` or `hydraulicModels` as described in [choosing loss correlations](loss-characteristics.md). An elbow's omitted angle follows the selected catalogue row. A valve's internal bore and face-to-face length remain unspecified unless you supply them.

`length` accepts a unit-bearing string or Quantity. It must be finite and nonnegative and represents straight pipe only; component lengths are not added automatically. A zero-length run can hold a fitting-only assembly.

## Add fittings by catalogue key

`addCatalogue()` selects a component definition and fills in the geometry stated by the catalogue. It returns the same placement shape as `addValve()` and `addElbow()`.

```ts
import { ASME_B36_10_Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({ pipe: ASME_B36_10_Pipe.fromDN(100, 40), length: '12m' });
const bend = run.addCatalogue('fixedK/elbow-45-r1');
const isolation = run.addCatalogue('threeK/valve-gate', { id: 'isolation' });
const globe = run.addCatalogue('valve-globe', { method: 'twoK' });
const ball = run.addCatalogue('twoK/valve-gate-ball-plug-beta0.8', {
    valveType: 'ball', // This source row covers gate, ball and plug valves.
});
```

Full keys distinguish `fixedK`, `twoK`, `threeK` and `equivalentLength` data. Without an injected catalogue, short keys require `method`. An injected catalogue can configure a default component method; neither path falls back to another row. A full key and an explicit method must agree. Unknown keys and ambiguous valve types produce structured errors, with available alternatives where applicable.

Elbow angle and radius ratio, valve type and bore ratio come from structured catalogue data. Radius and bore ratios use the actual pipe internal diameter; hydraulic nominal diameter remains separate. Missing radius, bore or face-to-face dimensions remain unspecified. The selected coefficients, source, notes and applicability conditions are retained. Opening conditions describe the correlation, not the valve's live operating state.

The helper accepts placement `id`, `name`, `orientation` and `selection`, plus `connection`, `nominalSize`, `nominalDiameter` and `metadata`. Segment connection details are inherited unless overridden. A row with exactly one connection type fills that type in when no connection is supplied; multiple alternatives remain unspecified. Known conflicts are rejected. Failed additions leave the segment and its available IDs unchanged. Unsupported options are rejected rather than ignored. Use the explicit component constructors when you need dimensions such as `boreDiameter` or `faceToFaceLength` that the catalogue helper does not accept.

Use the standalone factory when constructing reusable definitions or network fittings. It can also return a tee, so check for a two-port definition before installing it inline:

```ts
import { createComponentFromCatalogue } from '@neutrium/pipe/catalogues';
import { TwoPortComponent } from '@neutrium/pipe/components';
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({ pipe: new Pipe('100mm', '5mm'), length: '5m' });
const definition = createComponentFromCatalogue('valve-globe', {
    pipe: run.pipe,
    method: 'twoK',
});

if (definition instanceof TwoPortComponent)
{
    run.addComponent({ definition });
}
```

Both helpers take the catalogue component key first and options second: `run.addCatalogue('valve-globe', { method: 'twoK' })` and `createComponentFromCatalogue('valve-globe', { pipe: run.pipe, method: 'twoK' })`. The standalone factory needs `pipe` in its options; the segment already supplies that geometry. The catalogue key identifies the component specification; use `options.id` on `addCatalogue()` to identify an installed placement.

The factory also creates equal tees with `run1`, `run2` and `branch` ports, and generic two-port joiners and meters. A tee retains only the loss path stated by its selected row; it is not a complete branching-flow model. Connect tees through `PipeNetwork.addComponent()`; `addCatalogue()` rejects them as inline placements. Area changes require explicit inlet/outlet geometry and their existing constructors. Use the component constructors for custom dimensions or hydraulic models.

## Reuse a component definition

Call `addComponent()` when you already have a valve, fitting, or custom two-port definition. A reusable definition can be installed more than once, with a separate identity and name for each placement.

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';

const pipe = new Pipe('100mm', '5mm');
const valve = Valve.fromPipe(pipe, {
    valveType: 'ball',
    hydraulics: {
        name: 'Measured full-open valve',
        loss: { kind: 'fixedK', k: 0.12 },
        referencePort: 'inlet',
        flowPath: ['inlet', 'outlet'],
    },
});

const run = new PipeSegment({ name: 'Bypass', pipe, length: '5m' });
const upstream = run.addComponent({ id: 'bypass-upstream', name: 'Upstream isolation', definition: valve });
const downstream = run.addComponent({ id: 'bypass-downstream', name: 'Downstream isolation', definition: valve });

console.log(upstream.definition === downstream.definition); // true
console.log(upstream.id === downstream.id); // false
```

An installed definition must have exactly `inlet` and `outlet` ports, and both internal diameters must equal the pipe bore. Known outer diameters and connection types must also agree, using the same checks as network connections. An omitted optional dimension or connection type remains unspecified. Tees and reducers therefore need separate network connections rather than placement in a uniform segment. Connection labels describe the ports; they do not establish mechanical compatibility.

Complete custom definitions before installation. The segment freezes attached component definitions. For structural objects with hydraulic input data, it stores a normalized copy so reference dimensions are ready for use.

## Identify and orient installed components

Each placement exposes these properties:

| Property | How to use it |
| --- | --- |
| `id` | Key application data such as valve opening or calculated results by this installed-item ID. |
| `name` | Display label; defaults to the correlation name or component kind. |
| `definition` | Read-only physical component and its optional loss data. |
| `orientation` | `forward` by default; `reverse` places the component outlet toward the segment inlet. |
| `selection` | Optional `{ model, flowPath }` choice for a definition with hydraulic alternatives. |

Segments also have an `id` and `name`; the default segment name is `Pipe segment`. Omitted IDs are generated UUIDs. Supplied IDs must be nonempty and unique within the segment, including the segment's own ID. Retain them when restoring the same installation. Use new IDs for distinct installed items. Automatic ID generation uses Web Crypto, available in Node.js 24+ and secure browser contexts.

`selection.flowPath` uses the component's own port names. It requests a flow direction through a model; `orientation` describes how the component is physically installed. Selecting a reverse orientation does not make a forward-only loss correlation valid in both directions. See [model selection](hydraulic-data.md#select-one-model-and-flow-direction) for resolving a supported path.

Use the shared orientation resolver when adapting an inline placement for evaluation:

```ts
import { resolveSegmentComponentOrientation } from '@neutrium/pipe/segments';

const selection = resolveSegmentComponentOrientation(isolation);
// Forward: ['inlet', 'outlet']; reverse: ['outlet', 'inlet'].
console.log(selection.flowPath);
```

This function accepts a segment component or an object with `orientation` and optional `selection`. It returns a detached, frozen `OrientedSegmentSelection` with a required flow path, retaining any model ID. An explicit path must match the orientation or it throws `INVALID_PORT` at `selection.flowPath`. It validates selection shape and port names without requiring performance data or resolving a loss model. Physical network exposure uses this same rule. Pump and custom performance retain their own reference directions; the result describes physical placement, not the operating flow.

Components are ordered from segment inlet to outlet. There is no automatic position along the pipe; ordering does not imply a distance.

## Edit a standalone segment

Both the lightweight and convenience builders support the same editing methods:

| Method | Result and behavior |
| --- | --- |
| `getComponent(id)` | Returns the current placement, or `undefined` when absent. |
| `insertComponent(index, options)` | Inserts a definition at a zero-based position; the current count appends. |
| `replaceComponent(id, options)` | Requires a new `definition`; retains ID and position. |
| `removeComponent(id)` | Returns the removed placement and releases its ID. |
| `moveComponent(id, index)` | Moves the existing placement to its final zero-based index. |

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';

const run = new PipeSegment({ pipe: new Pipe('100mm', '5mm'), length: '5m' });
const definition = Valve.fromPipe(run.pipe, { valveType: 'gate' });
const first = run.addComponent({ id: 'isolation', definition });
const second = run.insertComponent(0, { id: 'spare', definition });

run.moveComponent(second.id, 1);
run.replaceComponent(first.id, { definition, name: 'Main isolation' });
run.removeComponent(second.id);
```

Replacement retains omitted `name`, `orientation` and `selection`; an explicit `selection: undefined` clears the selection. `name: undefined` and `orientation: undefined` retain the existing values. Unknown edit IDs and invalid indices throw structured errors. An insertion index must lie between zero and the current count; a move index must identify a position in the resulting list.

`components` and `toDefinition()` reuse their frozen results until a successful edit. Earlier views, snapshots and placement handles remain unchanged. A failed edit, or a move to the current position, preserves the cached results and IDs. Restored segments support the same operations. Supply options as plain data objects with supported fields.

A network retains a detached segment snapshot. Editing its original builder does not change the network: call `network.replaceSegment(id, run.toDefinition())` to install the edited run, or use the network's component editing methods.

## Take a snapshot or save JSON

Use `run.toDefinition()` to retain a design revision and `JSON.stringify(run)`
to save it. See [snapshots, JSON and persistence](snapshots-and-json.md) for
restoration examples, cached views, supported data and catalogue rebinding.

## Select providers for an assembly

Import `SegmentBuilder` from `@neutrium/pipe/segments` for the lightweight builder, and bind an immutable `Catalogue` through `new SegmentBuilder({ pipe, length, catalogue })` or `SegmentBuilder.fromCatalogue(size, { catalogue, ...options })`. Its `addCatalogue()` uses that instance and its configured default method. See [configuring catalogues](catalogue-providers.md) for a complete example, custom providers and focused imports.

The examples below use the convenience subclass from `/pipes`, which provides built-in catalogue selection, `addValve()` and `addElbow()`.


## Roughness and structural snapshots

`roughness` is an optional absolute wall roughness on the segment. It accepts a unit-bearing string or Quantity, must be finite and nonnegative, and must be smaller than the internal bore. Zero explicitly describes a hydraulically smooth surface; omission leaves roughness unspecified. There is no guessed material default. Pipe cross-section definitions remain geometry-only so the same pipe specification can be used for runs with different surface conditions.

The default is immutable and survives `toDefinition()`, `fromDefinition()` and JSON round trips, including its units. A hydraulic application can override the default for a particular model without modifying the physical assembly.

For consumers that need validated data without an editable builder, see [structural input normalization](snapshots-and-json.md#validate-structural-input).

## Connect runs into a network

Use `PipeNetwork.addSegment({ segment: run, from, to })` to connect a completed run to physical nodes. Use `addComponent()` for separate valves, reducers or tees. The network retains run and fitting IDs and checks compatible connections; fluid state and boundary roles remain outside this package. See [physical network assembly](pipe-networks.md).

