# Connectors and ports

A connection is the physical description of the equipment opening and a way to identify how fittings and pipes join. In this library, `Port` describes the opening, a component such as a coupling describes any connecting hardware, and a `PipeNetwork` node joins equipment ports at a shared location.

Use these together when assembling a piping system:

| Item | What it represents |
| --- | --- |
| `Port` | Actual connection bore, optional outer diameter, connection label, and nominal designation |
| Component port name | A local label such as `inlet`, `outlet`, or `branch` |
| Coupling or joiner component | Physical hardware between two ports, optionally with its own loss data |
| Network node | A shared connection point and elevation in an installed assembly |

## Describe a connection with Port

```ts
import { Port } from '@neutrium/pipe/connections';

const connection = new Port({
    internalDiameter: '50mm',
    outerDiameter: '60mm',
    connection: 'flanged',
    nominalSize: { system: 'DN', value: 50 },
});

console.log(connection.internalDiameter.to('mm').scalar.toNumber()); // 50
console.log(connection.connection); // flanged
```

Only `internalDiameter` is required. It is the actual flow opening and accepts a unit-bearing string or Quantity. Optional `outerDiameter` describes the outside connection diameter. Both must be finite positive lengths, and outer diameter cannot be less than internal diameter.

`connection` is any nonempty label meaningful to your application, such as `'flanged'`, `'threaded'`, or `'socket-weld'`. `nominalSize` is a designation with a positive numeric value and system `DN`, `NPS`, `ASTM_B88`, or `ASTM_B88M`.

Port properties are read-only. The nominal designation is copied and frozen on construction; create a new port when connection dimensions change.

## Derive a connection from a pipe

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Port } from '@neutrium/pipe/connections';

const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
const connection = Port.fromPipe(pipe, { connection: 'flanged' });

console.log(connection.internalDiameter.to('mm').scalar.toNumber()); // 102.2604
console.log(connection.nominalSize); // { system: 'DN', value: 100 }
```

`Port.fromPipe()` takes the actual internal and outer diameters from the supplied pipe and retains its nominal size when available. You can override `nominalSize` and supply a connection label in the options. A custom `Pipe` with no nominal size does not acquire one from its outside diameter.

Matching nominal names alone does not establish compatible bores: two pipes with the same DN but different schedules can have different internal diameters. Use actual dimensions when joining components or checking compatibility.

## Give a component named ports

```ts
import { Port } from '@neutrium/pipe/connections';
import { TwoPortComponent } from '@neutrium/pipe/components';

const connection = new Port({ internalDiameter: '50mm', connection: 'threaded' });

const spool = new TwoPortComponent({
    kind: 'instrument-spool',
    inlet: connection,
    metadata: { tag: 'SP-01' },
});

console.log(spool.ports.inlet.connection);  // threaded
console.log(spool.ports.outlet.connection); // threaded
```

`TwoPortComponent` defaults its outlet to the inlet port definition. Use `Component` for other named port arrangements. Component port names are local labels; they are not network node IDs and do not impose a flow direction. A single immutable port specification may be reused by several components.

Components accept `PortDefinition` objects as well as `Port` instances. Structural port dimensions must already be Quantities; use `Port` to parse string dimensions. Complete custom port data before attaching it, because component construction retains and freezes the supplied port definitions.

## Represent a coupling or joiner

A port describes an interface. If a coupling is a distinct piece of equipment in your model, give it its own two-port component and, where available, loss data.

```ts
import { Port } from '@neutrium/pipe/connections';
import { TwoPortComponent } from '@neutrium/pipe/components';
import { getFitting } from '@neutrium/pipe/catalogues';

const connection = new Port({ internalDiameter: '50mm' });
const specification = getFitting('fixedK/coupling');
const coupling = new TwoPortComponent({
    kind: 'coupling',
    inlet: connection,
    hydraulics: {
        ...specification,
        referencePort: 'inlet',
        flowPath: ['inlet', 'outlet'],
    },
});

console.log(coupling.hydraulics?.loss); // { kind: 'fixedK', k: 0.04 }
```

Select data appropriate to the actual joiner and its source conditions. Use `findFittings({ category: 'joiner' })` to discover rows, or omit `hydraulics` when loss data is unknown. Install the component in a pipe segment with matching bores, or map its ports into a network.

## Join equipment at a network node

Use a shared node to connect the outlet of one installed item to the inlet of another. A node may declare a port explicitly; otherwise its connected equipment supplies the dimensions to check.

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';
import { Port } from '@neutrium/pipe/connections';
import { PipeNetwork } from '@neutrium/pipe/network';

const pipe = new Pipe('60mm', '5mm');
const network = new PipeNetwork({ name: 'Transfer line' });
const start = network.addNode({ name: 'Start', elevation: '0m' });
const joint = network.addNode({
    name: 'Joint', elevation: '1m',
    port: Port.fromPipe(pipe, { connection: 'flanged' }),
});
const end = network.addNode({ name: 'End', elevation: '2m' });

network.addSegment({
    segment: new PipeSegment({ name: 'First run', pipe, length: '5m', connection: 'flanged' }),
    from: start, to: joint,
});
network.addSegment({
    segment: new PipeSegment({ name: 'Second run', pipe, length: '8m', connection: 'flanged' }),
    from: joint, to: end,
});
console.log(network.toDefinition().placements.length); // 2
```

The shared node represents the joint without adding a zero-length pipe. Use a separate coupling component when you need to represent the connecting hardware and its resistance explicitly.

At a node, connected bores must match. Known outer diameters and connection labels must also agree; an omitted optional field does not erase a constraint declared by another connection. Nominal size alone is not used to infer compatibility. Use a `Reducer` between separate nodes when the bores differ.

These checks establish the library's dimensional connection contract. Additional mechanical requirements such as flange rating, mating threads, or gasket selection belong in the equipment specifications used by your application.

Continue with [fittings](fittings.md), [valves](valves.md), and [assembling physical networks](pipe-networks.md).
