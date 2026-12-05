# Fittings

Fittings change the direction, branching, or diameter of a pipe route. The library provides `Elbow`, `Tee`, and `Reducer` definitions. Each describes physical geometry and named connection ports, with optional hydraulic loss data.

| Fitting | Purpose | Ports |
| --- | --- | --- |
| `Elbow` | Change direction while retaining the connection bore | `inlet`, `outlet` |
| `Tee` | Connect a branch to a run | `run1`, `run2`, `branch` |
| `Reducer` | Join different connection bores | `inlet`, `outlet` |

Use [ports](connectors.md) to describe each connection. The names identify ends of the fitting; a hydraulic model determines which flow directions it supports.

## Create an elbow

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Elbow } from '@neutrium/pipe/fittings';

const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
const elbow = Elbow.fromPipe(pipe, {
    angle: 90,
    bendRadius: '150mm',
    connection: 'flanged',
});

console.log(elbow.angle); // 90 degrees
console.log(elbow.bendRadius?.to('mm').scalar.toNumber()); // 150
console.log(elbow.ports.inlet.internalDiameter.eq(elbow.ports.outlet.internalDiameter)); // true
```

`Elbow.fromPipe()` derives both connections from a pipe and preserves its nominal size. If you already have a port, use `new Elbow({ port, angle, bendRadius })`. The angle is a number in degrees, greater than zero and no more than 180. It defaults to the selected catalogue angle, or 90 when no catalogue angle is supplied.

`bendRadius` is the centreline radius and must be a finite, positive length when supplied. An omitted radius remains unknown; it is not inferred from a nominal size or from the bend's angle.

## Create an equal or reducing tee

```ts
import { Port } from '@neutrium/pipe/connections';
import { Tee } from '@neutrium/pipe/fittings';

const run = new Port({ internalDiameter: '100mm' });
const equalTee = new Tee({ run });
const reducingTee = new Tee({
    run,
    branch: new Port({ internalDiameter: '50mm' }),
    branchAngle: 90,
});

console.log(equalTee.ports.branch.internalDiameter.to('mm').scalar.toNumber()); // 100
console.log(reducingTee.ports.branch.internalDiameter.to('mm').scalar.toNumber()); // 50
```

A tee's three ports let an application connect a branch explicitly. A selected catalogue loss row describes one path through the tee, such as the run or branch; it does not calculate simultaneous dividing or combining flow. See [component loss models](hydraulic-data.md#describe-tee-paths-or-a-coupled-junction) when your evaluator needs separate path models or coupled junction data.

## Create a reducer or expansion

```ts
import { Port } from '@neutrium/pipe/connections';
import { Reducer } from '@neutrium/pipe/fittings';

const reducer = new Reducer({
    inlet: new Port({ internalDiameter: '100mm' }),
    outlet: new Port({ internalDiameter: '50mm' }),
    style: 'concentric',
    length: '200mm',
});

console.log(reducer.style); // concentric
console.log(reducer.taperAngle?.to('deg').scalar.toNumber()); // About 14.25 degrees
```

Both ports are required and their bores must differ. `style` is `'concentric'` by default or `'eccentric'`. Optional `length` is the positive axial length of the fitting. `taperAngle` returns the included cone angle for a concentric reducer with a known length; it is undefined for an eccentric reducer or an unknown length. The `reducerTaperAngle()` helper from `@neutrium/pipe/geometry` provides the same calculation for structural data snapshots.

The geometry can be used in either flow direction. With an attached reduction correlation, the inlet bore must be larger; an expansion correlation requires a larger outlet bore. Direction is part of selecting the appropriate loss data.

## Attach a loss correlation

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Elbow } from '@neutrium/pipe/fittings';

const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
const elbow = Elbow.fromPipe(pipe, {
    connection: 'flanged',
    bendRadius: pipe.internalDiameter.mul(2),
    catalogueKey: 'threeK/elbow-90-flanged-r2',
});
console.log(elbow.hydraulics?.loss);
console.log(elbow.hydraulics?.flowPath); // ['inlet', 'outlet']
```

A catalogue key attaches coefficients, reference dimensions, and source information in the constructor. The example supplies R/D = 2 using the actual connection bore. Known conflicts with the row's angle, radius ratio, or connection label are rejected. Use `findFittings()` from `@neutrium/pipe/catalogues` to discover fitting variants.

For reducers, keys such as `'areaChange/tapered-reduction'` select an area-change correlation. Tapered rows require a concentric reducer with length. Orifice rows are available as catalogue data but cannot describe a `Reducer`.

You can instead supply custom `hydraulics` or selectable `hydraulicModels`. Choose only one of those inputs or `catalogueKey`. With none selected, the fitting has geometry but unknown loss data. See [choosing loss correlations](loss-characteristics.md) for custom coefficients and source conditions.

## Place fittings in an assembly

An elbow can be installed inline in a uniform pipe segment:

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({ name: 'Supply', pipe: new Pipe('100mm', '5mm'), length: '10m' });
const bend = run.addElbow({ name: 'Upward bend', angle: 90, bendRadius: '135mm' });
console.log(bend.id, bend.definition.angle);
```

Use `addComponent()` if you already have an elbow definition. Segment placements require exactly two ports with bores matching the pipe. A tee's branch and a reducer's change of bore require explicit connections in a `PipeNetwork`:

```ts
import { PipeNetwork } from '@neutrium/pipe/network';
import { Port } from '@neutrium/pipe/connections';
import { Tee } from '@neutrium/pipe/fittings';

const network = new PipeNetwork({ name: 'Branch connection' });
const upstream = network.addNode({ name: 'Upstream', elevation: '0m' });
const downstream = network.addNode({ name: 'Downstream', elevation: '0m' });
const branch = network.addNode({ name: 'Branch', elevation: '0m' });

const placement = network.addComponent({
    name: 'Branch tee',
    definition: new Tee({ run: new Port({ internalDiameter: '100mm' }) }),
    ports: { run1: upstream, run2: downstream, branch },
});
console.log(placement.name); // Branch tee
```

Map every fitting port to a node. Equipment attached to a shared node must have compatible connection dimensions. See [connectors and ports](connectors.md) and [pipe networks](pipe-networks.md) for joining equipment and saving the assembly.

## Versioned junction models

A `Tee` can carry an explicit multi-port hydraulic model through `hydraulicModels`:

```ts
import { Tee, Port } from '@neutrium/pipe';

const port = new Port({ internalDiameter: '100mm' });
const tee = new Tee({
    run: port,
    hydraulicModels: {
        kind: 'junction', model: 'portResistance', version: 1,
        ports: ['run1', 'run2', 'branch'],
        parameters: {
            headBasis: 'piezometric',
            coefficients: {
                run1: { inflowK: 1, outflowK: 1 },
                run2: { inflowK: 1, outflowK: 1 },
                branch: { inflowK: 2, outflowK: 2 },
            },
        },
    },
});
```

These numbers illustrate the schema; they are not recommended tee coefficients. Supply coefficients calibrated for this model and application. Port names describe physical roles, not fixed flow directions: `inflowK` applies when flow enters that port and `outflowK` when it leaves. Each coefficient uses its own port's actual bore. Every component port must be listed exactly once and have both nonnegative finite coefficients. Zero resistance is permitted.

`portResistance` version 1 is an explicit common-head resistance model. It uses piezometric head (`z + p/(rho g)`), with port-to-common-head difference `K q |q| / (2 g A²)` and positive q entering the junction. Hydraulics solves the common head and enforces zero net flow into the junction. This is an effective network resistance approximation. It does not infer momentum exchange, velocity head recovery or flow-ratio-dependent empirical tee correlations. Do not copy pairwise catalogue K values into the port coefficients without a justified mapping.

An ideal connection remains a shared `PipeNetwork` node. A physical tee is a separate placement with an explicitly selected model. Two-port path alternatives are not automatically combined to construct a tee model.
