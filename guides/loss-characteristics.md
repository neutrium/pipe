# Choosing loss correlations

Attach hydraulic loss data when you create a fitting or valve. Use a published catalogue entry when its description matches your equipment, or provide measured or manufacturer coefficients with their reference dimensions. The component keeps the selected data and source alongside its geometry.

## Attach a catalogue entry

```ts
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Elbow } from '@neutrium/pipe/fittings';
import { Valve } from '@neutrium/pipe/valves';

const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
const elbow = Elbow.fromPipe(pipe, {
    connection: 'flanged',
    catalogueKey: 'threeK/elbow-90-flanged-r2',
});
const valve = Valve.fromPipe(pipe, {
    valveType: 'ball',
    catalogueKey: 'threeK/valve-ball',
});

console.log(elbow.hydraulics?.loss);
// { kind: 'threeK', k1: 800, kInfinity: 0.056, kD: 3.9, diameterUnit: 'in' }
console.log(elbow.hydraulics?.nominalDiameter?.to('in').scalar.toString()); // 4
console.log(valve.hydraulics?.source?.url);
```

`Elbow.fromPipe()` and `Valve.fromPipe()` derive ports from actual pipe dimensions and retain a nominal designation when available. For explicit ports, use `new Elbow({ port, catalogueKey })` or `new Valve({ inlet, valveType, catalogueKey })`.

A catalogue key selects one published variant and flow path. The constructor checks known conflicts such as angle, connection type, valve type, and bore ratio. An omitted elbow angle follows the row; an omitted bend radius or valve bore stays undefined. Supplying `bendRadius` checks R/D against the actual port bore.

The resulting `hydraulics` includes `loss`, `referencePort`, `flowPath`, and source  information. Characteristics are copied and frozen. A component with no selected loss data has `hydraulics === undefined`; that does not mean zero resistance.
## Find an appropriate variant

```ts
import { findFittings, getFitting } from '@neutrium/pipe/catalogues';

const choices = findFittings({
    method: 'threeK',
    category: 'elbow',
    connection: 'flanged',
    angle: 90,
    bendRadiusRatio: 2,
});

for (const choice of choices)
{
    console.log(choice.catalogueKey, choice.name, choice.geometry, choice.applicability);
}

const ballValve = getFitting('threeK/valve-ball');
console.log(ballValve.loss, ballValve.source, ballValve.notes);
```

`findFittings()` searches the fitting datasets using any combination of:

| Filters | Selection |
| --- | --- |
| `category`, `method` | Component category and `fixedK`, `twoK`, `threeK`, or `equivalentLength` |
| `connection`, `angle`, `bendRadiusRatio` | Source-stated connection and bend geometry |
| `valveType`, `boreRatio` | Source-stated valve type and bore ratio |
| `openingFraction`, `openingAngle` | A specific opening case recorded by the source |

Matches are exact. A row with no connection information will not match `connection: 'flanged'`. No matches returns an empty read-only array. Unknown filters and malformed values throw an error. Treat keys as identifiers and use `geometry`, `applicability`, and `notes` to understand a row's conditions.

Opening cases are discrete source values; the library does not interpolate them or update coefficients when an application's valve opening changes. Check-valve coefficients likewise do not impose a one-way flow constraint.

## Supply custom coefficients

```ts
import { Pipe } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';

const valve = Valve.fromPipe(new Pipe('100mm', '5mm'), {
    valveType: 'ball',
    hydraulics: {
        name: 'Measured full-open ball valve',
        loss: { kind: 'fixedK', k: 0.12 },
        referencePort: 'inlet',
        flowPath: ['inlet', 'outlet'],
        notes: ['Measured at the specified fully open operating condition.'],
    },
});

console.log(valve.hydraulics?.loss);
```

Choose one input: `catalogueKey` for a bundled entry, `hydraulics` for a single custom correlation, or `hydraulicModels` for selectable methods or paths. `Component`, `TwoPortComponent`, and `PipeComponent` accept the two custom-data options; `Elbow`, `Tee`, `Reducer`, and `Valve` also accept catalogue keys.

The fitting loss models use these fields:

| `loss.kind` | Coefficients |
| --- | --- |
| `fixedK` | `k` |
| `twoK` | `k1`, `kInfinity` |
| `threeK` | `k1`, `kInfinity`, `kD`, `diameterUnit` (`in` or `mm`) |
| `equivalentLength` | `lengthToDiameter` (L/D) |

Coefficients must be finite, nonnegative numbers. `referencePort` names the port whose dimensions supply the default velocity reference. `flowPath` names the two ports in the correlation's direction. Both must refer to actual component ports. See [working with hydraulic models](hydraulic-data.md) for internal reference sections, reverse flow, and alternative methods. Alternative correlations describe choices for a component and should not be added together.

## Set the nominal diameter for 3K

3K requires a nominal diameter as well as the actual connection bore. A DN/NPS port supplies it automatically: DN100 maps to NPS4, so the correlation uses 4 inches. `Port.fromPipe()` retains the pipe's designation unless explicitly overridden.

For a custom pipe or another nominal-size system, provide the nominal diameter required by your chosen correlation:

```ts
import { Pipe } from '@neutrium/pipe/pipes';
import { Elbow } from '@neutrium/pipe/fittings';

const elbow = Elbow.fromPipe(new Pipe('114.3mm', '6mm'), {
    catalogueKey: 'threeK/elbow-90-flanged-r2',
    nominalDiameter: '4in',
});

console.log(elbow.hydraulics?.nominalDiameter?.to('in').scalar.toNumber()); // 4
```

Put `nominalDiameter` alongside `catalogueKey` for a catalogue selection, or inside `hydraulics` for custom 3K data. It applies only to 3K. `diameterUnit` specifies the unit expected by the correlation's coefficient set, not the units of your pipe.

## Tees, reducers, and other components

A tee catalogue entry supplies one run or branch path. Inspect its `flowPath` to see which ports it describes. It is not a complete model of simultaneous flow splitting or combining. Use [multiple-path or junction data](hydraulic-data.md#describe-tee-paths-or-a-coupled-junction) when your evaluator requires those models.

Use an area-change key for a reducer or expansion:

```ts
import { Port } from '@neutrium/pipe/connections';
import { Reducer } from '@neutrium/pipe/fittings';
import { getAreaChange } from '@neutrium/pipe/catalogues';

const reducer = new Reducer({
    inlet: new Port({ internalDiameter: '100mm' }),
    outlet: new Port({ internalDiameter: '50mm' }),
    style: 'concentric',
    length: '200mm',
    catalogueKey: 'areaChange/tapered-reduction',
});

console.log(reducer.hydraulics?.flowPath); // ['inlet', 'outlet']
console.log(getAreaChange('areaChange/tapered-reduction').loss);
```

Reducers accept the square, tapered, and rounded reduction/expansion correlations. The inlet/outlet diameter ordering must match the selected direction. Tapered correlations require a concentric reducer with a length. Orifice entries are available through `getAreaChange()` but cannot be attached to `Reducer`.

For a joiner, meter, or other custom component, retrieve a row with `getFitting()` and attach it to a `TwoPortComponent` with explicit port references:

```ts
import { Port, TwoPortComponent } from '@neutrium/pipe';
import { getFitting } from '@neutrium/pipe/catalogues';

const port = new Port({ internalDiameter: '100mm' });
const specification = getFitting('fixedK/coupling');
const component = new TwoPortComponent({
    kind: 'coupling',
    inlet: port,
    hydraulics: { ...specification, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] },
});

console.log(component.hydraulics?.loss); // { kind: 'fixedK', k: 0.04 }
```

Custom components are responsible for choosing data compatible with their physical geometry. The normalization helpers validate the data and its port references; they do not establish that a correlation is appropriate for the equipment.

## Read catalogue sources

Import the combined `fittingCatalogue`, individual tables, `lossSources`, and `unavailableEquivalentLengths` from `@neutrium/pipe/catalogues`. Focused dataset imports are also available:

| Dataset import | Export |
| --- | --- |
| `@neutrium/pipe/catalogues/three-k` | `threeKCatalogue` |
| `@neutrium/pipe/catalogues/two-k` | `twoKCatalogue` |
| `@neutrium/pipe/catalogues/fixed-k` | `fixedKCatalogue` |
| `@neutrium/pipe/catalogues/equivalent-length` | `equivalentLengthCatalogue`, `unavailableEquivalentLengths` |
| `@neutrium/pipe/catalogues/area-change` | `areaChangeCatalogue` |

Every bundled entry includes its name, category, coefficients or correlation kind, source, and notes. Source metadata records the article URL, section, row where applicable, access date, and transcription revision. Inspect these details before choosing an entry. Unavailable equivalent-length cells are listed separately; `getFitting()` throws for those keys rather than substituting another method.

The bundled tables cite the Neutrium 3K, 2K, equivalent-length, excess-head, and area-change articles through `lossSources`. Source-specific notes include the ambiguous 2K weld-angle label and check-valve minimum-velocity conditions whose velocity units are unspecified in the source. The data retains these limitations for your application to assess.

Pipe stores and resolves hydraulic data. Pass the resulting definition or [segment snapshot](snapshots-and-json.md) to an evaluator that supports the chosen model, reference dimensions, and operating conditions.
