# Configuring catalogues

Use a `Catalogue` instance to select the dimensional standards and loss methods available to an assembly. Configuration is immutable and belongs to your application; there is no global provider registry.

## Assemble with selected providers

```ts
import { Catalogue } from '@neutrium/pipe/catalogues/core';
import { asmePipeProvider } from '@neutrium/pipe/catalogues/providers/asme';
import { twoKProvider } from '@neutrium/pipe/catalogues/providers/two-k';
import { threeKProvider } from '@neutrium/pipe/catalogues/providers/three-k';
import { SegmentBuilder } from '@neutrium/pipe/segments';

const catalogue = new Catalogue({
    pipes: [asmePipeProvider],
    components: [twoKProvider, threeKProvider],
    defaults: {
        pipeMethod: 'ASME_B36_10_Pipe',
        componentMethod: 'twoK',
    },
});

const run = SegmentBuilder.fromCatalogue('100mm', {
    catalogue, schedule: 40, length: '12m',
});
run.addCatalogue('valve-globe');
run.addCatalogue('valve-gate', { method: 'threeK' });

// The same catalogue also creates reusable definitions outside a segment.
const pipe = catalogue.createPipe('100mm', { schedule: 40 });
const valve = catalogue.createComponent('valve-globe', { pipe });
```

`SegmentBuilder` from `/segments` contains the assembly operations, validation and serialization, with no built-in catalogue imports. Supply a catalogue to its constructor or `fromCatalogue()` for catalogue additions. Use `addComponent()` to install existing definitions without a catalogue. The root and `/pipes` expose `PipeSegment`, the convenience subclass with `addValve()`, `addElbow()` and implicit built-in catalogue selection. That subclass also accepts an injected catalogue for `fromCatalogue()` and `addCatalogue()`.

The convenience subclass is a different constructor from the lightweight class; its instances also satisfy the lightweight class. Prefer structural `PipeSegmentDefinition` when consuming assemblies across entry points.

## Methods, keys and defaults

Pipe methods identify dimensional standards. Component methods identify providers, such as `twoK` or a supplier-specific identifier. `method` in an operation overrides the configured default. A full component key, such as `threeK/valve-gate`, selects its own method; an explicit method must agree with that prefix. Defaults do not conflict with full keys.

A short key requires an explicit method or configured `componentMethod`, even when there is only one installed provider. Without a selection, the error lists matching full keys. Missing methods and keys never fall back to another provider. Method names and short keys must be nonempty, contain no slash and have no surrounding whitespace. Duplicate methods within either provider collection and duplicate keys within a component provider are rejected. Different methods may offer the same short key. Defaults must name registered providers.

`pipeMethods`, `componentMethods`, `componentKeys` and `defaults` are read-only. Create a new `Catalogue` to change configuration. Constructor arrays, descriptors, keys and defaults are copied, so later edits to registration objects cannot change an existing catalogue. Factory callbacks must keep their captured data stable; the library cannot freeze variables hidden inside a closure.

## Available providers and bundle size

Each provider has its own entry point under `@neutrium/pipe/catalogues/providers/`:

| Suffix | Export | Method |
| --- | --- | --- |
| `asme` | `asmePipeProvider` | `ASME_B36_10_Pipe` |
| `astm-b88` | `astmB88Provider` | `ASTM_B88_Tube` |
| `astm-b88m` | `astmB88MProvider` | `ASTM_B88M_Tube` |
| `iso-11922` | `iso11922Provider` | `ISO_11922_Pipe` |
| `bwg` | `bwgProvider` | `BWG_Tube` |
| `fixed-k` | `fixedKProvider` | `fixedK` |
| `two-k` | `twoKProvider` | `twoK` |
| `three-k` | `threeKProvider` | `threeK` |
| `equivalent-length` | `equivalentLengthProvider` | `equivalentLength` |

Dimensional providers use the existing [size and designation policies](pipe.md#catalogue-factory). Fitting providers preserve the selected row's geometry, coefficients, provenance and applicability. They return component definitions using the shared component base; do not depend on `instanceof Valve`, `Elbow` or `Tee`. Geometry fields such as `valveType`, `angle` and `branchAngle` are retained. Three-port tees can be connected through `PipeNetwork.addComponent()`; inline segment additions reject them. Area changes still require explicit geometry and their component constructors.

For all built-in providers in one instance:

```ts
import { builtInCatalogue } from '@neutrium/pipe/catalogues/built-in';
import { SegmentBuilder } from '@neutrium/pipe/segments';

const run = SegmentBuilder.fromCatalogue('100mm', {
    catalogue: builtInCatalogue,
    method: 'ASME_B36_10_Pipe',
    schedule: 40,
    length: '12m',
});
run.addCatalogue('valve-globe', { method: 'twoK' });
```

`builtInCatalogue` has no default methods and preserves the concrete component classes returned by the existing standalone helpers. It loads all built-in datasets. For selective loading, import `Catalogue` from `/catalogues/core`, the lightweight builder from `/segments`, and only the providers you need. The aggregate `/catalogues` also exports `Catalogue` and `builtInCatalogue`; focused paths avoid loading aggregate dependencies in native ESM applications.

## Custom providers

Implement `PipeCatalogueProvider` or `ComponentCatalogueProvider` with ordinary objects. Provider factories receive options without `method`; the component factory receives the short key. Use `parameters` for provider-specific arguments, and validate them in your factory. Other unknown top-level options are rejected. Built-in providers reject `parameters`, since their supported arguments are named.

```ts
import { Port } from '@neutrium/pipe/connections';
import { Catalogue, type ComponentCatalogueProvider } from '@neutrium/pipe/catalogues/core';
import { Pipe } from '@neutrium/pipe/pipes';
import { SegmentBuilder } from '@neutrium/pipe/segments';

const supplier: ComponentCatalogueProvider = {
    method: 'supplier',
    keys: ['isolation-v1'],
    create(_key, options) {
        const port = Port.fromPipe(options.pipe, {
            connection: options.connection,
            nominalSize: options.nominalSize,
        });
        return {
            kind: 'supplier-isolation',
            ports: { inlet: port, outlet: port },
            metadata: { model: 'isolation-v1' },
        };
    },
};

const custom = new Catalogue({ components: [supplier] });
const run = new SegmentBuilder({ pipe: new Pipe('100mm', '5mm'), length: '2m', catalogue: custom });
run.addCatalogue('supplier/isolation-v1');
```

No component inheritance is required. Supply hydraulic characteristics when available using the existing [loss data contracts](hydraulic-data.md); omission means unspecified loss, not zero loss. Custom kinds and multi-port definitions are supported. Structural component results can include custom data fields such as `filterArea` or nested equipment details. These fields are preserved and recursively frozen alongside the normalized standard fields, and serializable custom data survives segment and network JSON round trips. Catalogue creation validates and freezes completed definitions; segment attachment additionally checks two inline ports with bores matching the pipe. Providers remain responsible for the consistency of their physical data and for validating application-specific parameters. Return a fresh definition or a reusable immutable one; completed geometry is frozen on adoption.


## Construction conveniences

`Catalogue.createPipe()` and `Catalogue.createComponent()` own selection and validation. The standalone `createPipeFromCatalogue()` and `createComponentFromCatalogue()` factories use built-in configurations of that same API. `PipeSegment` uses an inline configuration that rejects tees; an explicitly supplied catalogue takes precedence. All paths adopt immutable physical definitions. Focused providers and `SegmentBuilder` still load only the catalogue data you import.
