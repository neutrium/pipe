# Neutrium.pipe

Build networks of pipes, fittings, valves and pumps using standards such as ASME B36.10, ASTM B88, ISO 11922 or custom sizes.

[API reference](https://neutrium.github.io/pipe/) · [Interactive demo](https://neutrium.github.io/pipe/demo/)

## Getting started

Requires Node.js 24 or newer. The package uses ES modules and includes TypeScript declarations. Browser applications need an npm-compatible bundler.

```sh
pnpm add @neutrium/pipe
```

Create a pipe from its **outer diameter and wall thickness**:

```ts
import { Pipe } from '@neutrium/pipe';

const pipe = new Pipe('100mm', '6mm');

console.log(pipe.internalDiameter.to('mm').scalar.toNumber()); // 88
console.log(pipe.internalVolume('2m').to('L').scalar.toNumber()); // About 12.16
console.log(pipe.mass('2m', '7850kg/m3').to('kg').scalar.toNumber()); // About 27.82
```

Dimension inputs accept strings with units or `Quantity` objects from `@neutrium/quantity`. Results are Quantities: use `to()` to convert units and `scalar.toNumber()` when you need a JavaScript number. Diameters and wall thicknesses must be finite and positive, with wall thickness less than half the outer diameter.

## Public entry points

The root `@neutrium/pipe` exports physical classes, network and geometry helpers,
and loss types. Catalogue factories and lookup data are imported from `/catalogues`.

| Import | Main use |
| --- | --- |
| `@neutrium/pipe/pipes` | Pipe and tube classes, `PipeComponent`, built-in `PipeSegment` factories |
| `@neutrium/pipe/connections` | `Port` and connection types |
| `@neutrium/pipe/fittings` | `Elbow`, `Tee`, `Reducer` |
| `@neutrium/pipe/valves` | `Valve` and opening-dependent characteristics |
| `@neutrium/pipe/pumps` | `Pump` and performance types |
| `@neutrium/pipe/network` | `PipeNetwork`, snapshots, editing types |
| `@neutrium/pipe/segments` | Lightweight `SegmentBuilder` for explicitly configured catalogues |
| `@neutrium/pipe/catalogues` | Built-in factories, catalogue lookups, and datasets |
| `@neutrium/pipe/catalogues/core` | Configure selected or custom providers; see [provider imports](guides/catalogue-providers.md#available-providers-and-bundle-size) |
| `@neutrium/pipe/components` | Base classes and contracts for custom equipment |
| `@neutrium/pipe/losses` | Loss model types, normalization, and selection |
| `@neutrium/pipe/geometry` | Reducer taper-angle calculation |
| `@neutrium/pipe/validation`, `@neutrium/pipe/errors` | Input validation and structured errors |

## Choose what to model

| You want to… | Use | Guide |
| --- | --- | --- |
| Calculate a pipe cross-section, volume, or mass | `Pipe` or a catalogue pipe/tube class | [Pipe](guides/pipe.md) |
| Describe a connection opening | `Port` | [Connectors and ports](guides/connectors.md) |
| Change direction, branch, or change bore | `Elbow`, `Tee`, `Reducer` | [Fittings](guides/fittings.md) |
| Describe an isolation or control valve | `Valve` | [Valves](guides/valves.md) |
| Attach a pump head/flow curve | `Pump` | [Pumps](guides/pumps.md) |
| Assemble a uniform run with inline equipment | `PipeSegment` | [Pipe runs](guides/pipe-segments.md) |
| Connect runs and equipment into a system | `PipeNetwork` | [Networks](guides/pipe-networks.md) |

## Select standard pipe dimensions

```ts
import { ASME_B36_10_Pipe, ASTM_B88_Tube, ISO_11922_Pipe } from '@neutrium/pipe/pipes';

const steel = ASME_B36_10_Pipe.fromDN(100, 40);
const sameSteel = ASME_B36_10_Pipe.fromNPS(4, 40);
const copper = new ASTM_B88_Tube('1in', 'K');
const polyethylene = new ISO_11922_Pipe('200mm', '10', 'PE80');

const candidates = ASME_B36_10_Pipe.find({
    schedule: '40',
    minimumInternalDiameter: '100mm',
});
console.log(candidates[0]?.dn); // 100
```

Nominal designations identify catalogue rows: DN100 and NPS4 select the same steel pipe. They are not actual bore measurements. All catalogue pipe and tube classes provide the geometry methods of `Pipe`.

Use `availableSizes()`, `availableSchedules()`, and the other discovery methods to populate selectors. `find()` returns matching pipe instances ordered by bore, smallest first; no matches returns `[]`. Constructors reject unavailable selections.

The [pipe guide](guides/pipe.md) also covers metric copper, BWG tubes, numeric snapshots with `raw(unit)`, and catalogue factories. The [catalogue data guide](guides/catalogue-data.md) records dimensional sources and coverage.

## Assemble a pipe run

A segment combines one pipe cross-section, a straight-pipe length, and ordered inline components. Start with the built-in factories:

```ts
import { PipeSegment } from '@neutrium/pipe/pipes';

const run = PipeSegment.fromCatalogue('100mm', {
    method: 'ASME_B36_10_Pipe', schedule: 40,
    name: 'Transfer line', length: '10m', roughness: '0.045mm',
    connection: 'flanged',
});
run.addCatalogue('threeK/elbow-90-flanged-r2', { name: 'Outlet bend' });
const isolation = run.addCatalogue('threeK/valve-gate', { name: 'Isolation' });

console.log(isolation.id, isolation.name);
console.log(run.components.length); // 2

const restored = PipeSegment.fromJSON(JSON.stringify(run));
console.log(restored.name); // Transfer line
```

`addCatalogue()` creates equipment from the selected row and retains its loss data. Use `addValve()` or `addElbow()` when you want to specify their options directly, or `addComponent()` to install an existing definition.

Both connection bores must match the pipe; known outer diameters and connection labels must also agree. Place tees and reducers separately in a network. Length means straight pipe, excluding equipment lengths. Roughness is optional and unit-bearing; supply a value appropriate to the surface you are modelling.

See [pipe runs](guides/pipe-segments.md) for insertion, replacement, reordering and orientation. See [snapshots and JSON](guides/snapshots-and-json.md) for saving and restoration. To choose only certain datasets or use supplier data, see [configuring catalogues](guides/catalogue-providers.md).

## Connect a network

Create nodes for physical connection points and map equipment ports to them. Segments connect their inlet to `from` and outlet to `to`:

```ts
import { Pipe, PipeSegment, PipeNetwork, Valve } from '@neutrium/pipe';

const pipe = new Pipe('100mm', '5mm');
const network = new PipeNetwork({ name: 'Water transfer' });
const supply = network.addNode({ name: 'Supply', elevation: '0m' });
const joint = network.addNode({ name: 'Valve inlet', elevation: '3m' });
const discharge = network.addNode({ name: 'Discharge', elevation: '3m' });

network.addSegment({
    segment: new PipeSegment({ name: 'Main', pipe, length: '20m' }),
    from: supply, to: joint,
});
network.addComponent({
    name: 'Isolation',
    definition: Valve.fromPipe(pipe, { valveType: 'gate' }),
    ports: { inlet: joint, outlet: discharge },
});

const saved = JSON.stringify(network);
const restored = PipeNetwork.fromJSON(saved);
console.log(restored.placements.length); // 2
```

Use returned handles or IDs to refer to nodes and installed items. Names are display labels. Shared nodes join compatible ports; use a reducer for a change in bore. Network attachment takes a snapshot, so editing an original segment afterward does not edit the network. Use the network's replacement and editing methods.

See [networks](guides/pipe-networks.md) for branching, batch edits and internal connection points, and [snapshots and JSON](guides/snapshots-and-json.md) for persistence.

## Handle invalid input

```ts
import { Pipe, isPipeError } from '@neutrium/pipe';

try
{
    new Pipe('100mm', '60mm'); // Wall thickness leaves no bore.
}
catch (error: unknown)
{
    if (isPipeError(error))
    {
        console.log(error.code, error.field, error.message);
    }
    else
    {
        throw error;
    }
}
```

Use `code` and `field` for programmatic handling; `value` and `allowedValues` help explain a rejected input. `PipeTypeError` identifies invalid types or units, `PipeRangeError` identifies invalid ranges or geometry, and `PipeError` covers unsupported selections and hydraulic configurations. Optional defaults apply to omitted values or `undefined`; explicit `null` is rejected.

## Hydraulics

### Hydraulic data

Add hydraulic data when you have a suitable source:

| Data available | Input | Guide |
| --- | --- | --- |
| Published fitting or valve correlation | `catalogueKey`, or a catalogue factory | [Loss correlations](guides/loss-characteristics.md) |
| One measured/custom loss correlation | `hydraulics` | [Loss correlations](guides/loss-characteristics.md#supply-custom-coefficients) |
| Alternative correlations or multiple paths | `hydraulicModels` | [Component loss models](guides/hydraulic-data.md) |
| Valve opening-to-K, Cv, or Kv curve | `Valve` option `characteristic` | [Valve characteristics](guides/valves.md#opening-dependent-characteristics) |
| Pump head/flow samples or curve | `Pump` option `curve` | [Pumps](guides/pumps.md) |

Choose one source of equipment behaviour per component. Omitted data means unknown performance. Catalogue rows retain source information and applicability; select a row appropriate to the actual geometry and operating condition. Selecting a valve type alone does not select coefficients or an opening curve.

Keep current valve openings, pump speed, fluid properties, boundary conditions, and results in your hydraulic application, keyed by installed IDs. Saved physical assemblies preserve selected coefficients and curves without a catalogue lookup.

### Pipe and hydraulics responsibilities

Use `@neutrium/pipe` to describe a physical hydraulic network. Use `@neutrium/hydraulics` to calculate how fluid flows through it under specified operating conditions.

| Responsibility | Where it belongs |
| --- | --- |
| Dimensions, ports, connections, elevations, equipment IDs, and assembly editing | `@neutrium/pipe` |
| Stored roughness, loss correlations, pump curves, and valve characteristics | `@neutrium/pipe` |
| Boundary roles, hydraulic overrides, and evaluation of supported equipment laws | `HydraulicModel` in `@neutrium/hydraulics` |
| Fluid properties, boundary pressures/heads, demands, valve openings, and pump speeds | A hydraulics scenario |
| Calculated flows, pressures, losses, and convergence diagnostics | Hydraulics results |

You can also use physical assemblies independently or supply them to another compatible evaluator.

## Further reading

Start with the [guide index](guides/index.md) for a suggested reading order and examples by task. The [API reference](https://neutrium.github.io/pipe/) lists all constructor options, properties, methods, and types.

Upgrading an existing application? Use the [version 4 migration guide](guides/migrating-v4.md), or the historical guides for [version 3](guides/migrating-v3.md) and [version 2](guides/migrating-v2.md). Repository contributors can use [development and release instructions](guides/development.md).

## License

This project is licensed under the MIT License, see the [LICENCE](./LICENCE) file for details.

You are free to:

- Use this plugin for personal or commercial purposes
- Modify and distribute the code
- Include it in other projects

Under the following conditions:

- You must include the original license and copyright notice

### Disclaimer

This plugin is provided "as is", without warranty of any kind. Use at your own risk.