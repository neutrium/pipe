# Snapshots, JSON and persistence

Use an immutable snapshot to retain a design revision or pass physical data to another part of your application. Use the versioned JSON format to save that assembly and restore it later. `PipeSegment`, `SegmentBuilder`, and `PipeNetwork` provide the same conversion methods.

## Choose a representation

| Operation | Result and purpose |
| --- | --- |
| `builder.toDefinition()` | An immutable physical data snapshot, with Quantities and IDs. |
| `PipeSegment.fromDefinition(snapshot)` or `PipeNetwork.fromDefinition(snapshot)` | An editable builder restored from physical data. |
| `builder.toJSON()` | A versioned JSON-compatible object containing tagged physical data. |
| `JSON.stringify(builder)` | JSON text; automatically calls the builder's `toJSON()`. |
| `PipeSegment.fromJSON(saved)` or `PipeNetwork.fromJSON(saved)` | An editable builder restored from JSON text or the object returned by `toJSON()`. |

`SegmentBuilder` supports the same segment methods through `@neutrium/pipe/segments`. These are assembly formats: save a pipe, pump, valve or custom component as part of a segment or network. For a numeric cross-section export, use [`pipe.raw(unit)`](pipe.md), which has a different purpose.

## Take and restore a segment snapshot

```ts
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({
    name: 'Return line',
    pipe: new Pipe('100mm', '5mm'),
    length: '8m'
});
run.addValve({ name: 'Isolation', valveType: 'gate' });

const snapshot = run.toDefinition();
run.addElbow();
console.log(snapshot.components.length); // 1
console.log(run.components.length);      // 2

const fromSnapshot = PipeSegment.fromDefinition(snapshot);
const json = JSON.stringify(run);
const fromJson = PipeSegment.fromJSON(json);

console.log(fromJson.id === run.id); // true
console.log(fromSnapshot.components.length); // 1
```

Snapshots contain data rather than live builders. Later edits do not change an earlier snapshot, and editing a restored builder does not change its input. Restored component definitions expose physical fields, not the original class methods. The restored segment or network itself is an editable builder.

`toDefinition()` reuses its immutable result until a successful edit invalidates it. Segment `components` and network `nodes`/`placements` also reuse unchanged read-only views. Do not expect a new object on every read. Previously returned views and placement handles remain valid descriptions of the earlier state; look up an ID again to obtain its current placement.

A network retains a detached snapshot when a segment is installed. Editing the original segment does not edit that installed run. Use `network.replaceSegment(id, run.toDefinition())` to install its updated data; see [segment editing](pipe-segments.md#edit-a-standalone-segment) and [network editing](pipe-networks.md#lookup-and-editing).

## Save and restore a network

```ts
import { PipeNetwork, PipeSegment, Pipe, normalizePipeNetworkDefinition } from '@neutrium/pipe';

const assembly = new PipeNetwork({ name: 'Transfer' });
const inlet = assembly.addNode({ name: 'Inlet', elevation: '0m' });
const outlet = assembly.addNode({ name: 'Outlet', elevation: '2m' });

assembly.addSegment({
    segment: new PipeSegment({ pipe: new Pipe('100mm', '5mm'), length: '10m' }),
    from: inlet, to: outlet,
});

const physical = assembly.toDefinition();
const restored = PipeNetwork.fromJSON(JSON.stringify(assembly));
const editable = PipeNetwork.fromDefinition(physical);

console.log(restored.placements.length); // 1
console.log(normalizePipeNetworkDefinition(physical) === physical); // true
```

Use the builder's `toJSON()` or `JSON.stringify(builder)` for persistence. Serializing `toDefinition()` directly does not produce the versioned envelope expected by `fromJSON()`.

Both formats currently use `schemaVersion: 1`, with `kind: 'pipeSegment'` or `kind: 'pipeNetwork'`. The schema version is independent of the npm package's major version. Keep the complete envelope and let the corresponding `fromJSON()` method decode and validate it.

## Preserved data and restrictions

Snapshots and JSON retain resolved physical data, including:

- Segment, node and component placement IDs, names, connections and orientations.
- Pipe geometry, straight-pipe length, roughness and node elevations, with units.
- Metadata, custom physical fields, loss coefficients, selections and provenance.
- Pump curve specifications and scales, valve characteristics, and pending fit   requests. Saving does not fit or evaluate those curves.

The tagged JSON encoding preserves Quantity scalar values and units, `bigint`, and `undefined`, including inside metadata. Ordinary JSON values such as strings, booleans, null, finite numbers, arrays and records are supported too. Do not replace the tagged encoding with a generic JSON copy when these values matter.

Use own, enumerable data fields for information you intend to retain. Class prototypes and methods are not restored; non-enumerable derived class getters are omitted. Functions in stored fields, accessors in serialized fields, symbol keys or values, cycles, non-finite numbers and unsupported containers such as `Map`, `Set` or `Date` are rejected. Data nesting is limited to 256 levels. These restrictions also apply when producing assembly snapshots, even without writing JSON. See [custom components](custom-components.md) for defining application-specific equipment.

## Validate structural input

`normalizePipeSegmentDefinition()` and `normalizePipeNetworkDefinition()` accept a library builder or structural definition and return validated, detached data without reconstructing an editable builder or consulting a catalogue:

```ts
import { normalizePipeSegmentDefinition } from '@neutrium/pipe/segments';
import { Pipe, PipeSegment } from '@neutrium/pipe/pipes';

const run = new PipeSegment({
    pipe: new Pipe('100mm', '5mm'),
    length: '5m',
    roughness: '0.045mm'
});

const definition = normalizePipeSegmentDefinition(run);

console.log(definition.roughness?.to('mm').scalar.toNumber());
console.log(normalizePipeSegmentDefinition(definition) === definition); // true
```

For structural assemblies, supply plain objects with supported own enumerable fields and dense arrays. Unknown assembly fields, accessors, inherited canonical fields and non-enumerable fields are rejected. Put assembly annotations in `metadata`; custom physical fields on component definitions remain supported. A custom builder should explicitly produce a data definition before passing it to a normalizer.

Previously normalized snapshots are reused by identity. Mutable builders and arbitrary caller-frozen objects still undergo validation. Use `fromDefinition()` when you need an editable builder instead. The `/segments` normalization entry point does not require built-in catalogue datasets.

## Restore catalogue context

Saved data includes resolved geometry, coefficients and source references, but no catalogue instance or provider callbacks. Restoration performs no catalogue lookup, so saved definitions remain usable if the original provider changes or disappears.

Supply `{ catalogue }` as the second argument to a segment's `fromDefinition()` or `fromJSON()` when subsequent catalogue additions need a particular set of providers or defaults:

```ts
import { Pipe } from '@neutrium/pipe/pipes';
import { SegmentBuilder } from '@neutrium/pipe/segments';
import { Catalogue } from '@neutrium/pipe/catalogues/core';
import { twoKProvider } from '@neutrium/pipe/catalogues/providers/two-k';

const catalogue = new Catalogue({ components: [twoKProvider] });
const run = new SegmentBuilder({ pipe: new Pipe('100mm', '5mm'), length: '2m', catalogue });
run.addCatalogue('twoK/valve-globe');
const json = JSON.stringify(run);

const restored = SegmentBuilder.fromJSON(json);
const editable = SegmentBuilder.fromJSON(json, { catalogue });

editable.addCatalogue('twoK/valve-globe');
console.log(restored.components.length, editable.components.length); // 1, 2
```

Rebinding enables future additions; it does not refresh saved geometry or coefficients. `PipeNetwork` consumes resolved definitions and needs no catalogue of its own. See [configuring catalogues](catalogue-providers.md) for provider selection and custom factories.

## Restoration errors and compatibility

Malformed JSON text can throw a native `SyntaxError`. Unsupported envelopes, invalid physical data, duplicate IDs or incompatible network connections produce validation errors. Restoration requires the saved IDs and validates the complete assembly; it does not silently repair the file or generate replacement IDs. See [handling invalid input](../README.md#handle-invalid-input) for structured error handling.