# Valves

A valve controls or isolates flow through a pipe. In this library, `Valve` describes its physical connections, optional internal bore and face-to-face length, and any selected hydraulic loss data. It can be reused wherever that physical valve specification is installed.

The valve's current opening, controller setting, and calculated flow belong to your application's operating state. A `valveType` label describes the equipment; it does not select a loss coefficient or prescribe its operating behaviour.

## Create a valve for a pipe

Use `Valve.fromPipe()` when both valve connections match a pipe's dimensions.

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';

const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
const valve = Valve.fromPipe(pipe, {
    valveType: 'ball',
    connection: 'flanged',
    boreDiameter: '80mm',
    faceToFaceLength: '300mm',
    metadata: { manufacturer: 'Example', model: 'BV-100' },
});

console.log(valve.ports.inlet.internalDiameter.to('mm').scalar.toNumber()); // 102.2604
console.log(valve.boreDiameter?.to('mm').scalar.toNumber()); // 80
```

The connection bore and internal valve bore are separate dimensions. A valve may have the same connections as the pipe while containing a smaller internal passage. `boreDiameter` and `faceToFaceLength` remain undefined if you do not provide them.

`fromPipe()` carries the pipe's nominal designation into both ports. Supply `connection` and, if needed, `nominalSize` in its options. The connection label is an open string such as `'flanged'`, `'threaded'`, or a name used by your application.

## Supply explicit connections

Use the constructor when you already have ports or when the two connections differ.

```ts
import { Port } from '@neutrium/pipe/connections';
import { Valve } from '@neutrium/pipe/valves';

const valve = new Valve({
    valveType: 'custom-control',
    inlet: new Port({ internalDiameter: '50mm', connection: 'threaded' }),
    outlet: new Port({ internalDiameter: '40mm', connection: 'threaded' }),
});

console.log(valve.ports.outlet.internalDiameter.to('mm').scalar.toNumber()); // 40
```

`inlet` is required. If you omit `outlet`, it uses the same port definition as the inlet. `valveType` can be any nonempty string; common choices include `'ball'`, `'gate'`, `'globe'`, and `'check'`. Known catalogue variants may require a particular type or equal connection bores.

All supplied physical dimensions must be finite, positive lengths. Valve fields are read-only and supplied ports are frozen on attachment. Metadata is copied and frozen, so editing your original metadata cannot change the valve definition.

## Choose hydraulic loss data

Use a static correlation for a stated operating condition, such as fully open. If your application varies valve opening, use an [opening-dependent characteristic](#opening-dependent-characteristics) instead. These are alternative ways to describe valve behaviour.

Choose a matching catalogue variant explicitly. For example, the bundled 3K
ball-valve row represents a full-bore valve:

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';
import { findFittings } from '@neutrium/pipe/catalogues';

const choices = findFittings({ category: 'valve', valveType: 'ball', method: 'threeK' });
const selected = choices[0];

if (selected)
{
    const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
    const valve = Valve.fromPipe(pipe, {
        valveType: 'ball',
        boreDiameter: pipe.internalDiameter,
        catalogueKey: selected.catalogueKey,
    });

    console.log(valve.hydraulics?.loss);
    console.log(valve.hydraulics?.source?.url);
}
```

Inspect the row's `geometry`, `applicability`, and `notes`, including any opening condition. Supplied valve type and bore ratio are checked against known catalogue constraints. A row for a full-bore valve is not suitable for the reduced-bore example at the start of this guide.

For measured or manufacturer data, supply `hydraulics`:

```ts
import { Pipe } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';

const valve = Valve.fromPipe(new Pipe('100mm', '5mm'), {
    valveType: 'custom',
    hydraulics: {
        name: 'Measured full-open loss',
        loss: { kind: 'fixedK', k: 0.2 },
        referencePort: 'inlet',
        flowPath: ['inlet', 'outlet'],
        notes: ['Illustrative coefficient; replace with data for the actual valve.'],
    },
});
console.log(valve.hydraulics?.loss);
```

For static loss data, choose one of `catalogueKey`, `hydraulics`, or `hydraulicModels`. Omit them when loss data is unknown. `hydraulicModels` supports alternatives or different forward/reverse correlations. An internal throat reference must be declared in the hydraulic data; `boreDiameter` alone does not select that reference.

Static catalogue coefficients do not change automatically with valve opening, and a `'check'` label does not enforce one-way flow. Your hydraulic evaluator must interpret the selected model and operating condition. See [loss correlations](loss-characteristics.md) and [component loss models](hydraulic-data.md) for these options.

## Opening-dependent characteristics

A valve can carry a mathematical opening-to-coefficient characteristic instead of static catalogue loss data. Use the same definition with different placement IDs for independently operated valves:

```ts
import { Pipe, PipeSegment, Valve } from '@neutrium/pipe';

const run = new PipeSegment({
    pipe: new Pipe('110mm', '5mm'), length: '10m', roughness: '0.045mm',
});
const definition = Valve.fromPipe(run.pipe, {
    valveType: 'globe',
    characteristic: {
        kind: 'kv',
        referenceDensity: '1000kg/m3',
        definition: {
            kind: 'interpolation',
            method: 'pchip',
            points: [[0, 0], [.5, 20], [1, 40]],
            extrapolation: 'error',
        },
    },
});

const first = run.addComponent({ name: 'Control A', definition });
const second = run.addComponent({ name: 'Control B', definition });
```

`characteristic.definition` is a serialisable `@neutrium/math` curve specification: polynomial, power law, interpolation, piecewise curve or deferred fit. Its x axis is opening fraction, within 0–1. The definition owns the valid opening domain and extrapolation policy. Pipe validates and snapshots the data without evaluating or fitting it. The characteristic is retained in [assembly snapshots and JSON](snapshots-and-json.md#preserved-data-and-restrictions).

Coefficient kinds have explicit conventions:

| Kind | Curve output | Additional field |
| --- | --- | --- |
| `k` | Dimensionless loss coefficient | `referencePort`, the velocity-reference port |
| `cv` | Numerical Cv, using US gallons/minute at 1 psi | `referenceDensity` with density units |
| `kv` | Numerical Kv, using m³/hour at 1 bar | `referenceDensity` with density units |

Reference water density must be explicit because temperature/convention choices vary; `1000kg/m3` is a selectable modelling convention, not an inferred material property. K uses the named port's actual bore. For Cv/Kv, the hydraulic evaluator uses the supplied reference density and the operating fluid density.

`characteristic` is mutually exclusive with `catalogueKey`, `hydraulics` and `hydraulicModels`. It describes bidirectional incompressible resistance. It does not enforce check-valve behaviour or implement pressure regulation.

The normalized data is available as `valve.performance`, with `kind: 'valve'`, `flowPath` and `characteristic`. Custom structural components can supply the same `ValvePerformanceInput`, including custom port names. `normalizeValvePerformance` is available from `@neutrium/pipe/valves` for boundary validation.

Keep actual opening fractions, closure state, fluid properties, and results in your hydraulic application, keyed by the placement ID. Its evaluator must support the selected curve and capacity convention. Static catalogue coefficients describe the source-stated condition; no opening curve is inferred from a valve label or a single K value.

With `@neutrium/hydraulics`, opening and closure settings belong to the scenario; the stored characteristic stays reusable.

## Install a valve in a pipe run

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';

const pipe = new Pipe('100mm', '5mm');
const definition = Valve.fromPipe(pipe, { valveType: 'gate' });
const run = new PipeSegment({ name: 'Bypass', pipe, length: '8m' });
const placement = run.addComponent({ name: 'Bypass isolation', definition });

const operatingState = new Map([
    [placement.id, { openingFraction: 1 }],
]);
console.log(placement.name, operatingState.get(placement.id));
```

Each placement has its own ID, so multiple installed valves can share a physical definition while having different operating states. You can also use `run.addValve({ valveType, ... })` to create and install the valve in one call.

Both connection bores must match the segment pipe. Use a separate component placement in a [pipe network](pipe-networks.md) for a valve with different end bores. See [pipe segments](pipe-segments.md) for orientation, model selection, identity, and saving assemblies.

