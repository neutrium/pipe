# Creating custom components

Use the component base classes for equipment your application describes itself, such as a strainer, instrument spool, or manifold. Each component has a `kind`, named ports, and optional metadata and performance data. No registration is needed to store a custom physical definition.

## Describe equipment with named ports

```ts
import { Component, Port } from '@neutrium/pipe';

const manifold = new Component({
    kind: 'manifold',
    ports: {
        supply: new Port({ internalDiameter: '100mm' }),
        return: new Port({ internalDiameter: '100mm' }),
        drain: new Port({ internalDiameter: '25mm' }),
    },
    metadata: { tag: 'M-01', manufacturer: 'Example' },
});
console.log(manifold.ports.drain.internalDiameter.to('mm').scalar.toNumber()); // 25
```

Port names must be nonempty strings. Map each of them to a node when placing the component in a network. `TwoPortComponent` provides the common `inlet`/`outlet` arrangement and defaults the outlet to the inlet specification.

Use metadata for descriptive information. It accepts plain records, arrays, primitives, and Quantities, and is copied and frozen on construction. Use plain data for dates or other class instances.

## Add a calculated or validated property

```ts
import { Quantity } from '@neutrium/quantity';
import { TwoPortComponent } from '@neutrium/pipe/components';
import { Port, type PortDefinition } from '@neutrium/pipe/connections';
import { positiveLength } from '@neutrium/pipe/validation';

class Strainer extends TwoPortComponent
{
    readonly meshSize: Quantity;

    constructor(port: PortDefinition, meshSize: string | Quantity)
    {
        const validated = positiveLength(meshSize, 'meshSize', 'Mesh size');
        super({ kind: 'strainer', inlet: port });
        this.meshSize = validated;
        Object.freeze(this);
    }
}

const strainer = new Strainer(new Port({ internalDiameter: '50mm' }), '0.5mm');
console.log(strainer.meshSize.to('mm').scalar.toNumber()); // 0.5
```

Validate custom options before `super()`, because successful base construction retains and freezes the supplied ports. Pass only supported base options to `super()` and store your own fields afterward. Freeze a final subclass once its fields are complete if you want runtime protection for them.

### Public validation helpers

Import these from `@neutrium/pipe/validation`:

| Helper | Use |
| --- | --- |
| `positiveLength(value, field?, label?)` | Parse a finite positive length. |
| `nonNegativeLength(value, field?, label?)` | Parse a length that may be zero. |
| `finiteNumber(value, field?, label?)` | Check a JavaScript number without coercion. |
| `lengthQuantity(value, field?, label?, allowZero?)` | Parse a length with an explicit zero policy. |
| `densityQuantity(value)` | Parse a finite positive mass-per-volume density. |

These throw the same structured errors as built-in classes. `field` identifies the input for programmatic handling, while `label` describes it in an error message.

## Supply structural definitions

Applications can accept `ComponentDefinition` rather than requiring inheritance.
Structural port dimensions must already be Quantities:

```ts
import { Port } from '@neutrium/pipe/connections';
import type { ComponentDefinition } from '@neutrium/pipe/components';

const port = new Port({ internalDiameter: '50mm' });
const instrument = {
    kind: 'instrument-spool',
    ports: {
        inlet: port,
        outlet: port
    },
    metadata: {
        tag: 'FT-01'
    }
} satisfies ComponentDefinition;
```

Structural definitions are responsible for consistent geometry. Segment and network attachment validate the supplied data against their connection rules. Complete a definition before attaching it to a segment, which freezes installed definitions. A network stores detached immutable snapshots. Use placement IDs to associate mutable operating state with installed items.

## Add behaviour and save the definition

Use `hydraulics` for one loss correlation, `hydraulicModels` for alternatives or junction data, or `performance` for a pump, valve characteristic, or custom versioned model. A component accepts one of these sources at a time. See [loss correlations](loss-characteristics.md) and [custom performance](hydraulic-data.md#custom-equipment-performance).

Store custom physical properties as data if you intend to save them. See [preserved data and serialization restrictions](snapshots-and-json.md#preserved-data-and-restrictions) for supported values and how restoration handles class methods.

Construction options allow zero or one of `hydraulics`, `hydraulicModels` and `performance`. TypeScript rejects conflicting combinations, and JavaScript callers receive the same runtime validation. The option contracts are unions; use a type intersection to add custom constructor fields, for example `type MeterOptions = ComponentOptions & { serial: string }`. Structural output contracts remain independent of inheritance.
