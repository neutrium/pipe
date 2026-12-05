# Pipe

A pipe definition describes a uniform circular cross-section: its outside diameter,
wall thickness, bore, and cross-sectional areas. It is the foundational component of a pipe network.

Choose `Pipe` when you want to specify specific dimensions or choose a catalogue pipe or tube class when you want to specify a pipe based on standard nominal size, schedule, pressure rating, tube type, or gauge. All of these classes provide the same geometry methods.

## Create a pipe from dimensions

```ts
import { Pipe } from '@neutrium/pipe/pipes';

const pipe = new Pipe('100mm', '6mm');

console.log(pipe.outerDiameter.to('mm').scalar.toNumber());    // 100
console.log(pipe.wallThickness.to('mm').scalar.toNumber());    // 6
console.log(pipe.internalDiameter.to('mm').scalar.toNumber()); // 88
```

The constructor takes **outer diameter, then wall thickness**. Inputs accept strings with units or `Quantity` objects from `@neutrium/quantity`. Both dimensions must be finite and positive, and twice the wall thickness must be less than the outer diameter. Mixed units are accepted, such as `'100mm'` and `'0.6cm'`.

Dimensions are read-only. Create another pipe when you need a different wall or bore. A pipe definition does not have an installed length; supply a length to its geometry methods or create a `PipeSegment`.

## Select a catalogue pipe or tube

```ts
import {
    ASME_B36_10_Pipe, ISO_11922_Pipe,
    ASTM_B88_Tube, ASTM_B88M_Tube, BWG_Tube,
} from '@neutrium/pipe/pipes';

const steel = ASME_B36_10_Pipe.fromDN(100, '40');
const sameSteel = ASME_B36_10_Pipe.fromNPS(4, '40');
const polyethylene = new ISO_11922_Pipe('200mm', '10', 'PE80');
const copper = new ASTM_B88_Tube('1in', 'K');
const metricCopper = new ASTM_B88M_Tube('22mm', 'A');
const gaugeTube = new BWG_Tube('1in', '16');

console.log(steel.schedule, steel.dn, steel.nps); // 40, 100, 4
console.log(sameSteel.internalDiameter.to('mm').eq(steel.internalDiameter)); // true
```

| Class | Inputs | When to use it |
| --- | --- | --- |
| `ASME_B36_10_Pipe` | DN or NPS designation and schedule | Steel schedule-pipe dimensions |
| `ISO_11922_Pipe` | Metric size, pressure-rating string, and compound | Bundled AS/NZS 4130 Series 1 PE dimensions; compound defaults to `PE100` |
| `ASTM_B88_Tube` | Nominal inch designation and `K`, `L`, or `M` | ASTM B88 copper tube |
| `ASTM_B88M_Tube` | Metric designation and `A`, `B`, or `C` | ASTM B88M copper tube |
| `BWG_Tube` | Actual outer diameter and gauge string | A tube whose wall thickness is selected by Birmingham Wire Gauge |

Schedules accept strings or numbers (`'40'` or `40`). Tube types, pressure ratings, compounds, and gauges use strings. A designation must match a supported catalogue entry; nearby dimensions are not rounded to a listed size.

The [catalogue data guide](catalogue-data.md) explains the references and coverage of the bundled tables. Use a custom `Pipe` for manufacturer dimensions outside that coverage.

## Catalogue factory

Select a dimensional catalogue using a `method` string:

```ts
import { createPipeFromCatalogue } from '@neutrium/pipe/catalogues';

const pipe = createPipeFromCatalogue('100mm', {
    method: 'ASME_B36_10_Pipe',
    schedule: 40,
});
```

The factory returns the corresponding pipe or tube class with its geometry methods and catalogue designations. It uses the same validation and size resolution as the class constructors. Sizes accept unit-bearing strings or `Quantity` objects. Unknown options, accessors and selectors belonging to another method are rejected. TypeScript infers the selected class from a literal `method`, so the example's `pipe.schedule` and `pipe.dn` are available without a cast. A method chosen at runtime from several catalogues returns the corresponding union of pipe types.

| `method` | Size meaning | Required options | Optional options |
| --- | --- | --- | --- |
| `'ASME_B36_10_Pipe'` | Nominal DN in mm or NPS in inches | `schedule` (string or number) | — |
| `'ASTM_B88_Tube'` | Nominal inch designation | `type`: `'K'`, `'L'`, `'M'` | — |
| `'ASTM_B88M_Tube'` | Nominal metric designation | `type`: `'A'`, `'B'`, `'C'` | — |
| `'ISO_11922_Pipe'` | Nominal metric designation | `pressureRating` (string) | `compound`: `'PE80'` or `'PE100'` (default) |
| `'BWG_Tube'` | Actual outer diameter | `gauge` (string) | — |

For example, `createPipeFromCatalogue('1in', { method: 'ASTM_B88_Tube', type: 'L' })` selects a copper tube. Missing or invalid designations produce structured validation errors; no schedule, copper type or gauge is guessed.

To create an installed run at the same time, use `PipeSegment.fromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40, length: '12m' })`. See [pipe segments](pipe-segments.md#create-a-run-from-a-pipe-catalogue). The name-based factory retains all five dimensional catalogues; importing a specific pipe class directly allows unused catalogues to be removed by a bundler.

## Find sizes that meet a bore requirement

Use discovery methods to build size and grade selectors, then `find()` to search combinations by their actual internal diameter.

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';

const sizes = ASME_B36_10_Pipe.availableSizes('DN', '40');
const schedules = ASME_B36_10_Pipe.availableSchedules(100, 'DN');
const candidates = ASME_B36_10_Pipe.find({
    schedule: '40',
    minimumInternalDiameter: '100mm',
});

const selected = candidates[0];

if (selected)
{
    console.log(selected.dn); // 100
    console.log(selected.internalDiameter.to('mm').scalar.toNumber()); // 102.2604
}
```

Results are ordered by bore, smallest first. `minimumInternalDiameter` is an inclusive bound; omitting it returns all combinations matching the other filters. A well-formed search with no matches returns an empty array. Constructors throw when a requested size or combination is unavailable.

Copper classes provide `availableTypes()`, PE provides `availablePressureRatings()` and `availableCompounds()`, and BWG provides `availableGauges()`. See each class in the [API reference](https://neutrium.github.io/pipe/) for its discovery and search options.

## Calculate volume, area, and mass

```ts
import { Pipe } from '@neutrium/pipe/pipes';

const pipe = new Pipe('100mm', '6mm');
const capacity = pipe.internalVolume('2m').to('L');
const wallVolume = pipe.materialVolume('2m').to('m3');
const outsideArea = pipe.externalSurfaceArea('2m').to('m2');
const mass = pipe.mass('2m', '7850kg/m3').to('kg');

console.log(capacity.scalar.toNumber()); // About 12.16 L
console.log(mass.scalar.toNumber());     // About 27.82 kg
```

| Property or method | Meaning |
| --- | --- |
| `internalCrossSectionalArea` | Bore area available for flow |
| `externalCrossSectionalArea` | Area enclosed by the outside diameter |
| `materialCrossSectionalArea` | Cross-sectional area of the pipe wall |
| `internalVolume(length)` | Bore capacity over a supplied length |
| `materialVolume(length)` | Volume of pipe wall material |
| `internalSurfaceArea(length)`, `externalSurfaceArea(length)` | Curved wall areas, excluding end faces |
| `mass(length, density)` | Pipe wall mass using your material density |

Results are Quantities. Convert with `to()` and use `scalar.toNumber()` when a JavaScript number is required. Lengths may be zero; density must be a finite, positive mass per volume. Mass excludes fluid, insulation, and attached equipment.

For a numeric cross-section snapshot, call `pipe.raw('m')`. It returns all six geometry fields as numbers, with lengths in metres and areas in square metres. Omit the argument to use the outer diameter's units. The snapshot is editable without changing the pipe.

## Use a pipe in an assembly

```ts
import { ASME_B36_10_Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({
    name: 'Cooling-water supply',
    pipe: ASME_B36_10_Pipe.fromDN(100, 40),
    length: '20m',
    roughness: '0.045mm',
    connection: 'flanged',
});

run.addValve({ name: 'Isolation', valveType: 'gate' });

console.log(run.length.to('m').scalar.toNumber()); // 20
```

`PipeSegment` adds installed length, optional roughness, and ordered component placements. Supply roughness appropriate to the material and condition you are modelling. Use `PipeComponent` when you only need to expose the cross-section as an `inlet`/`outlet` component, without a run length.

Continue with [assembling pipe runs](pipe-segments.md), [valves](valves.md), [fittings](fittings.md), or [connectors and ports](connectors.md).
