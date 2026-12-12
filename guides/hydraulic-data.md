# Selecting component loss models

A component's `hydraulicModels` property stores alternative loss data or a junction specification. It is distinct from `HydraulicModel` in `@neutrium/hydraulics`, which combines an assembly with hydraulic choices for a calculation. `resolveComponentHydraulics()` selects stored data; it does not evaluate losses or solve a network.

For pumps, use [attached performance data](pumps.md). For opening-dependent valves, use [valve characteristics](valves.md#opening-dependent-characteristics).

Use `hydraulics` for one correlation, or `hydraulicModels` when equipment has alternative methods, separate flow paths, or different forward and reverse losses. Start with [choosing loss correlations](loss-characteristics.md) if you need a catalogue entry or a single set of measured coefficients.

## Select one model and flow direction

Store alternatives as a `kind: 'paths'` set. Give each model a unique ID and name, then call `resolveComponentHydraulics()` to select a supported path or method.

```ts
import { Port, TwoPortComponent } from '@neutrium/pipe';
import { resolveComponentHydraulics } from '@neutrium/pipe/losses';

const port = new Port({ internalDiameter: '100mm' });
const component = new TwoPortComponent({
    kind: 'custom-valve',
    inlet: port,
    hydraulicModels: {
        kind: 'paths',
        models: [
            {
                id: 'forward-test', name: 'Forward test',
                loss: { kind: 'fixedK', k: 2 },
                referencePort: 'inlet', flowPath: ['inlet', 'outlet'],
                direction: 'forward',
            },
            {
                id: 'reverse-test', name: 'Reverse test',
                loss: { kind: 'fixedK', k: 7 },
                referencePort: 'outlet', flowPath: ['outlet', 'inlet'],
                direction: 'forward',
            },
        ],
    },
});

const reverse = resolveComponentHydraulics(component, {
    flowPath: ['outlet', 'inlet'],
});

console.log(reverse.loss); // { kind: 'fixedK', k: 7 }
```

`direction: 'forward'` restricts a model to the ordered pair in its `flowPath`. `direction: 'both'` permits reversal. Fitting models default to `both`; area-change models default to `forward`. When a bidirectional model is resolved in reverse, the returned `flowPath` reflects your request and its reference port is retained.

From 4.1, the resolver returns `ResolvedHydraulicCharacteristics`, whose `direction` is always explicit. Consumers should use this value directly. The stored source characteristics and their JSON remain unchanged, including an omitted direction. Resolution may return a separate frozen object to fill the default; repeated resolution of the same validated source and path reuses the result. An explicitly supplied direction takes precedence over the default.

Use `{ model: 'model-id' }` to choose a specific correlation, optionally combined with `flowPath`. A path set can supply `defaultModel` for otherwise ambiguous choices. The resolver throws if no model matches, if several match without a selection/default, or if the requested direction is unsupported. It also throws when the component has no hydraulic data. It returns characteristics, not a calculated pressure drop.

Each model describes an alternative, not another resistance to add. Model IDs identify choices within one definition; they are separate from the installed IDs assigned by `PipeSegment`. You can retain a choice on a segment placement:

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({ pipe: new Pipe('100mm', '5mm'), length: '5m' });
const placement = run.addValve({
    name: 'Control valve',
    valveType: 'custom',
    hydraulicModels: {
        kind: 'paths',
        models: [
            { id: 'open', name: 'Open test', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] },
            { id: 'restricted', name: 'Restricted test', loss: { kind: 'fixedK', k: 8 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] },
        ],
        defaultModel: 'open',
    },
    selection: { model: 'restricted', flowPath: ['inlet', 'outlet'] },
});

console.log(placement.selection?.model); // restricted
```

The placement stores your selection; resolve it or pass it to your evaluator to check that it identifies a supported model. Changes in actual valve opening belong in the application's operating state.

## Describe tee paths or a coupled junction

For independent correlations through a tee, use `kind: 'paths'` with port pairs such as `['run1', 'run2']` and `['run1', 'branch']`. Set each model's reference port to the port used by its correlation. Selecting one of these paths does not model simultaneous splitting or combining flow.

When your evaluator supports a coupled junction model, give the component a `kind: 'junction'` set with that model's identifier and expected parameters:

```ts
import { Port, Tee } from '@neutrium/pipe';

const tee = new Tee({
    run: new Port({ internalDiameter: '100mm' }),
    hydraulicModels: {
        kind: 'junction',
        model: 'manufacturer/dividing-flow',
        version: 1,
        ports: ['run1', 'run2', 'branch'],
        parameters: { revision: '1' },
    },
});
console.log(tee.hydraulicModels?.kind); // junction
```

The identifier in this example is application-defined. Your evaluator must support it and interpret its parameter schema. Pipe checks that at least three distinct named ports exist and retains plain parameter data. `resolveComponentHydraulics()` rejects coupled junctions because it selects a single independent path.

## Use an internal flow section

By default, the reference port supplies the area and diameter for a correlation. Use `reference: { kind: 'section', section: ... }` when measured coefficients refer to a throat or other internal passage with different dimensions.

```ts
import { Pipe, Valve } from '@neutrium/pipe';
import { resolveComponentHydraulics } from '@neutrium/pipe/losses';

const valve = Valve.fromPipe(new Pipe('100mm', '5mm'), {
    valveType: 'custom',
    hydraulics: {
        name: 'Measured throat loss',
        loss: { kind: 'fixedK', k: 2 },
        referencePort: 'inlet',
        flowPath: ['inlet', 'outlet'],
        reference: {
            kind: 'section',
            section: { name: 'Throat', area: '20cm2', hydraulicDiameter: '40mm' },
        },
    },
});

const model = resolveComponentHydraulics(valve);

if (model.reference?.kind === 'section')
{
    console.log(model.reference.section.area.to('m2').scalar.toNumber()); // 0.002
}
```

Supply finite positive area and hydraulic diameter with compatible units. An evaluator uses area for velocity (`Q/A`) and hydraulic diameter for Reynolds number. `referencePort` remains required for the flow path and nominal-size inference, including 3K. A valve's `boreDiameter` alone does not select an internal reference section.

You can also state a port reference explicitly as `{ kind: 'port', port: 'inlet' }`; its port must agree with `referencePort`.

## Record applicability and sources

Use `geometry` to describe the equipment represented by a correlation and `applicability` for its documented operating range. For example:

```ts
import { normalizeLossSpecification } from '@neutrium/pipe/losses';

const specification = normalizeLossSpecification({
    name: 'Manufacturer full-open valve test',
    loss: { kind: 'fixedK', k: 0.2 },
    geometry: { valveTypes: ['ball'], boreRatio: 1 },
    applicability: {
        openingFraction: 1,
        reynoldsNumber: { min: 10000, max: 1000000 },
        nominalDiameterMetres: { min: 0.025, max: 0.1 },
        regime: 'incompressible',
    },
    notes: ['Illustrative data; replace with the actual test coefficients and limits.'],
});
console.log(specification.applicability);
```

Ranges may have a minimum, maximum, or both. `openingFraction` is between 0 and 1; `openingAngle` is a source angle in degrees and is not converted to a fraction. Omitted constraints mean unknown. These fields record applicability; they do not compare your current flow or valve state against it. Your evaluator must support the model and enforce the relevant conditions, including the selected regime.

Custom `source` records require `title`, `url`, `section`, `accessed`, and `revision`; `tableRow` is an optional positive, one-based row number. Bundled catalogue entries already carry these references. Keep them with saved assemblies so results can be traced to the selected data.

## Validate a stored selection

`normalizeHydraulicSelection(selection, ports)` validates field names, a nonempty optional model ID, and an optional ordered pair of distinct existing ports. It returns detached immutable data. It does not require characteristics, resolve an alternative, or reject a coupled model. Network and segment placements use this same validator. Unknown model IDs and unavailable/ambiguous correlations are checked by `resolveComponentHydraulics()` when an evaluator requests a law. An empty selection is valid and does not imply a model is solvable.

## Validate data outside a constructor

Component constructors already normalize hydraulic input. Use the public helpers when preparing reusable specifications or accepting structural definitions from your application:

| Helper | Use |
| --- | --- |
| `normalizeLossSpecification(input)` | Validate a name, coefficients, and optional source/geometry/applicability before assigning ports. |
| `normalizeHydraulics(input, ports)` | Validate one correlation against named ports and resolve its reference dimensions. |
| `normalizeHydraulicModels(input, ports)` | Validate a complete alternatives or junction set against named ports. |
| `resolveComponentHydraulics(component, selection?)` | Select one usable path/method from a component. |

```ts
import { ASME_B36_10_Pipe, Port } from '@neutrium/pipe';
import { normalizeLossSpecification, normalizeHydraulics } from '@neutrium/pipe/losses';

const port = Port.fromPipe(ASME_B36_10_Pipe.fromDN(100, 40));
const specification = normalizeLossSpecification({
    name: 'Measured loss',
    loss: { kind: 'fixedK', k: 2 },
});
const characteristics = normalizeHydraulics({
    ...specification,
    referencePort: 'inlet',
    flowPath: ['inlet', 'outlet'],
}, { inlet: port, outlet: port });

console.log(characteristics.loss);
```

Normalization returns detached, read-only data and does not change the supplied objects. Unknown model kinds, invalid coefficients, conflicting inputs, and invalid port references are rejected. Use `isPipeError()` and inspect `code` and `field` to explain invalid input in your application. Many hydraulic validation failures use `INVALID_LOSS`; catalogue lookup failures use `UNKNOWN_CATALOGUE_KEY`.

Use [segment snapshots and JSON](snapshots-and-json.md) to save pipe runs, including selected characteristics and sources. Use [PipeNetwork](pipe-networks.md) for physical endpoints and connections. Keep fluid state and calculated results in application records.

## Derived reducer geometry

`Reducer.taperAngle` exposes the included cone angle as a Quantity when the reducer is concentric and has a specified axial length. It is `undefined` for an eccentric reducer or missing length. The angle uses actual internal bores and is independent of flow direction.

For structural definitions, use the geometry-only helper:

```ts
import { reducerTaperAngle } from '@neutrium/pipe/geometry';
import { Reducer, Port } from '@neutrium/pipe';

const reducer = new Reducer({
    inlet: new Port({ internalDiameter: '100mm' }),
    outlet: new Port({ internalDiameter: '50mm' }),
    length: '200mm',
});
const angle = reducerTaperAngle(reducer); // Quantity in radians
```

The helper validates concentric geometry, distinct positive bores and positive axial length; it throws when these are unavailable. Its equation is `2 * atan(abs(D_in - D_out) / (2 * length))`. Selecting a pressure-loss correlation, checking its applicability and evaluating it remain the hydraulic solver's work.

## Custom equipment performance

Use `performance` for an application-owned, versioned equipment model. Pipe validates and snapshots the data contract without requiring a solver registration:

```ts
import { Component, Port } from '@neutrium/pipe';
import type { CustomPerformance } from '@neutrium/pipe/components';

const performance = {
    kind: 'custom',
    model: 'acme/filter',
    version: 1,
    ports: ['inlet', 'outlet'],
    parameters: { resistance: 2000 }, // Model-defined units: m/(m³/s) in this example.
} satisfies CustomPerformance;

const filter = new Component({
    kind: 'filter',
    ports: {
        inlet: new Port({ internalDiameter: '100mm' }),
        outlet: new Port({ internalDiameter: '100mm' }),
    },
    performance,
});
```

`model` is a non-empty identifier (prefer an application namespace); `version` is an explicit positive safe integer. `ports` lists every physical port exactly once, with at least two ports. Its ordering defines the roles expected by the model. For the current hydraulic two-port resistance contract, positive flow travels from the first named port to the second. Port dimensions still belong to the component's physical definition.

`parameters` is a detached, immutable data record. It can contain nested records, arrays, finite numbers, unit-bearing quantities and the other tagged physical-JSON data types. Functions, accessors, symbols and cycles are rejected. Define parameter units and meaning in your model's versioned schema; pipe does not infer them. Unknown identifiers and future versions remain persistable. `performance`, `hydraulics` and `hydraulicModels` remain mutually exclusive.

Your hydraulic application must supply an evaluator for the model identifier and version, validate the parameter schema, and support the component's port roles. Keep that evaluator in application code; saved JSON contains only the physical data. Restoring an assembly never loads code named by a model identifier.
