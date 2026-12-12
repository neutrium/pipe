# Migrating to version 4

Use this guide when upgrading from the published `@neutrium/pipe` 3.0.0 release. Version 4 changes supported component option inputs and moves the public Quantity contracts to Quantity 7. It also adds segments, physical networks, hydraulic characteristics, pumps and configurable catalogues. Earlier local development versions labelled 3.x were not published releases of these additions.

If upgrading from version 2, first follow the [version 3 migration guide](migrating-v3.md) for geometry names, import paths and read-only ownership, then apply this guide.

## Dependencies and runtime

In 4.1, `resolveComponentHydraulics()` returns `ResolvedHydraulicCharacteristics` with a required effective `direction`.
Remove consumer-side default-direction inference. Resolved data may be a different object from the attached characteristics when the source omits direction; the source and persisted JSON are unchanged. Repeated resolution of validated data retains stable result identity.

Version 4.1 adds `resolveSegmentComponentOrientation()` and the `OrientedSegmentSelection` type to `/segments`, `/pipes` and the root. Consumers can replace their inline orientation checks with this shared resolver. It derives a required flow path, retains model selection and rejects conflicting paths without requiring hydraulic performance data. See [pipe runs](pipe-segments.md).

Node.js 24 or newer and ES module imports remain required. Upgrade pipe and any direct Quantity dependency together:

```sh
pnpm add @neutrium/pipe@^4.0.0 @neutrium/quantity@^7.1.0
```

Pipe 4 uses `@neutrium/quantity` `^7.1.0`, `@neutrium/decimal` `^2.3.0`, and `@neutrium/math` `^2.3.0`. The version 3 recommendation to use Quantity 6 applies only to version 3. Use a compatible Quantity 7 installation when passing Quantity instances into pipe constructors or custom definitions. A Quantity from another installed copy is not recognized by the instance guard; unit-bearing strings can be used at input boundaries that accept them. Check the resolved dependency tree when an application exchanges Quantities between Neutrium libraries.

Dependent packages such as a hydraulic application must explicitly adopt a pipe 4-compatible dependency range; a `^3.x` range does not select version 4. Check that the hydraulic evaluator supports the equipment models your assembly uses.

## Structural imports and component option validation

Component options must now use known, **enumerable own data properties**. This applies to `Component`, `TwoPortComponent`, `PipeComponent`, `Valve`, `Elbow`, `Tee`, `Reducer` and `Pump`, plus the valve/elbow `fromPipe()` factories. Segment options, catalogue selection and network commands follow the same option policy. Unknown keys, getter/setter properties, inherited option values and non-enumerable options produce `PipeTypeError` with code `INVALID_INPUT` and a field path.

Version 3 accepted getter-backed component options. Evaluate computed values before passing them to a constructor:

```ts
// Before: a getter was read during construction.
new Valve({ valveType: 'gate', get inlet() { return selectedPort; } });

// Version 4: supply the computed value as an ordinary data property.
new Valve({ valveType: 'gate', inlet: selectedPort });
```

Object literals satisfy the property policy. When using `Object.defineProperty`, set `enumerable: true`. Non-enumerable options can otherwise disappear during object spreading, including a replacement `definition` or `selection`; version 4 rejects them explicitly. Correct misspelled options rather than relying on their being ignored. `Port` options and structural port definitions retain their existing value-snapshot behavior; this change concerns component options.

`normalizePipeSegmentDefinition()`, `normalizePipeNetworkDefinition()` and their `fromDefinition()` entry points validate structural fields before reading values. Unknown assembly fields, accessors, inherited canonical fields and non-enumerable fields are rejected. Supply dense arrays with own enumerable entries. Custom own iterators and indexed accessors are rejected without execution; inherited custom iterators are not used. Library builders are accepted through internal readers, including subclasses, without invoking arbitrary `toDefinition()` overrides. Call another builder's conversion method yourself and pass its plain data result.

Custom subclasses remain supported. Consume and validate custom constructor options yourself, then pass only the base class's documented options to `super()`. Additional physical fields on completed component definitions are retained in network snapshots and JSON; they are not treated as constructor options during normalization. Keep derived methods and getters separate from persisted data. Put application-specific assembly annotations in `metadata`.

## Segments, editing and connection checks

Use `PipeSegment` to combine a uniform pipe definition, straight-pipe length, optional roughness and ordered inline components. Both component ports must match the pipe's actual bore. Outer diameters and connection types must also match when both are known. Unspecified optional details remain allowed; nominal labels alone do not establish compatibility. A threaded component cannot be forced into a flanged segment through a helper override. Model physical transitions explicitly in the network.

Saved assemblies from earlier development builds are validated on restore and may need correction if they contain formerly accepted mismatches. Geometry errors identify the mismatched property, such as `definition.ports.inlet.connection` inline or `ports.inlet.outerDiameter` in a network. Update error handlers that matched only a parent port path.

Segments support component lookup, insertion, replacement, removal and reordering. Network methods operate on installed snapshots; changing the original segment builder does not change an installed run. Call `network.replaceSegment()` to install its edited definition. Use `PipeNetwork.edit()` for atomic changes to connected objects, and rebuild consuming hydraulic models afterward.

`components`, network `nodes`/`placements`, and `toDefinition()` reuse immutable results until an edit. Earlier views and snapshots remain unchanged; do not rely on a fresh array identity on every read. Segment and network JSON each use schema version 1, independently of the npm major version. See [snapshots, JSON and persistence](snapshots-and-json.md) for the shared format and restoration rules. See [segment editing](pipe-segments.md#edit-a-standalone-segment) and [batch editing](pipe-networks.md#atomic-batch-editing).

## Catalogue construction and focused imports

The root and `/pipes` `PipeSegment` provide built-in catalogue selection and `addValve()`/`addElbow()` shortcuts. For selective dataset loading, import the lightweight `SegmentBuilder` from `/segments` and inject an immutable `Catalogue` from `/catalogues/core` with the [providers you need](catalogue-providers.md). Its `addCatalogue()` uses that catalogue and its configured default method.

These entry points expose different constructors; convenience instances extend the lightweight class. Custom catalogue methods use open string names, with unavailable methods rejected at runtime. Injected pipe factories return the structural `PipeDefinition` contract; built-in factory overloads retain concrete pipe-class inference. Focused fitting providers return component data through the shared base class, so use structural contracts instead of requiring `instanceof Valve`, `Elbow` or `Tee` for their results.

Catalogue context and provider callbacks are not serialized. Saved segments retain resolved geometry, coefficients and provenance and restore without catalogue lookups. Pass `{ catalogue }` as the second argument to `fromDefinition()` or `fromJSON()` only when future catalogue additions need that context.

## Equipment performance and model versions

Pumps accept either unit-bearing sample tables or `{ definition, flowScale, headScale }` using `@neutrium/math`. All inputs now normalize to the latter representation: `PumpPerformance.curve` and `PumpCurve` always expose a generic `CurveSpecification` and physical scales. Remove array branches from consumers and read `curve.definition` directly. The normalized `PumpCurvePoint` type is removed; `PumpCurvePointInput` remains for convenience sample input. Use math's generic point types for interpolation and fitting data.

Sample arrays become sorted linear interpolation definitions with decimal-string SI coordinates, a `1m3/s` flow scale, a `1m` head scale and `extrapolation: 'error'`. They require at least two distinct flow values; duplicates after unit conversion are rejected. Mixed units are accepted, but original unit spellings and point order are not retained. Equations, explicit interpolation policies and pending fits retain their specifications and supplied scales. Fitting remains deferred.

Earlier segment/network JSON with valid sample arrays restores into the canonical specification and writes that representation when saved again; schema version 1 remains supported. Correct one-point or duplicate-flow tables before restoration. Hydraulic consumers should compile the generic definition with its scales. This uses the math evaluator's interpolation and knot-derivative policy, which can differ from a previous custom table evaluator. See [pump curves](pumps.md).

`Valve`, `Valve.fromPipe()` and segment `addValve()` accept `characteristic` data for opening-dependent K, Cv or Kv curves. Operating opening remains application state. See [valve characteristics](valves.md#opening-dependent-characteristics).

`ComponentDefinition.performance` supports `PumpPerformance`, `ValvePerformance` and `CustomPerformance`. Check `performance.kind` before accessing variant-specific fields; `Pump.performance` remains narrowed to pump performance. Custom performance identifies a model, version, ports and serializable parameters. Its evaluator must be supplied by the consuming hydraulic package.

Coupled junction definitions normalize an omitted `version` to 1 and must account for every named component port. Unknown model identifiers and future versions remain persistable; persistence does not imply solver support. `portResistance` version 1 has a validated parameter schema. See [junction models](fittings.md#versioned-junction-models) and [hydraulic data](hydraulic-data.md).

## Simplified construction API

- The lightweight export at `@neutrium/pipe/segments` is now `SegmentBuilder`. Replace `import { PipeSegment } from '@neutrium/pipe/segments'` with `import { SegmentBuilder } from '@neutrium/pipe/segments'` and rename usages. `SegmentBuilder` is also available at the root. `PipeSegment` at the root and   `/pipes` remains the full subclass with `addValve()` and `addElbow()`.
- `PumpCurve` is the sole canonical pump curve output type. Replace `PumpCurveSpecification` with `PumpCurve`, and `PumpCurveSpecificationInput` with `PumpCurveDefinitionInput`. `PumpCurveInput` still accepts either a specification input or unit-bearing samples.
- `Catalogue` owns method/key resolution, provider validation and adoption. Standalone catalogue factories and segment catalogue methods delegate to it. Built-in pipe factories retain their concrete TypeScript return types; returned definitions are frozen like explicitly configured catalogue results. Missing or conflicting fitting methods now consistently report `INVALID_INPUT`; unknown keys within an installed method report `UNKNOWN_CATALOGUE_KEY`. An `areaChange/…` key is an unsupported method in the built-in fitting catalogue; construct reducers with explicit geometry instead.
- Component construction options enforce mutually exclusive `hydraulics`, `hydraulicModels` and `performance` at compile time as well as runtime. Valve `characteristic` also excludes catalogue/static/model-set data. Derived `fromPipe()` and segment options retain those alternatives. These option types are now union type aliases: compose custom options with intersections rather than `interface … extends …`. Structural output definitions remain supported; when reconstructing one, narrow its selected data source before construction.
- Network `addComponent()` accepts an omitted `name`, matching inline placements: it defaults to the hydraulic characteristic's name, or the component kind. IDs remain independent UUIDs, labels need not be unique, and explicit empty or invalid labels are still rejected. Saved placements always retain a name; `replaceComponent()` retains it when the replacement omits a name.
