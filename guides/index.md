# Using @neutrium/pipe

Start with a physical definition, assemble installed equipment, then attach the performance data your hydraulic application needs.

## Start with the equipment

| Guide | What you will learn |
| --- | --- |
| [Pipe](pipe.md) | Create a cross-section, select catalogue dimensions, and calculate area, volume, and mass. |
| [Connectors and ports](connectors.md) | Describe equipment openings and join them at network nodes. |
| [Fittings](fittings.md) | Create elbows, tees, and reducers with optional loss data. |
| [Valves](valves.md) | Describe valve connections and select fixed or opening-dependent performance. |
| [Pumps](pumps.md) | Store head/flow samples, equations, interpolation tables, and fitting requests. |

A **definition** is reusable physical data. A **placement** is one installed item, with an ID and display name. Two valves may share a definition while their placements have different names and operating settings.

## Build, edit, and save an assembly

1. [Pipe runs](pipe-segments.md): combine a uniform pipe and inline equipment; edit the component order.
2. [Networks](pipe-networks.md): connect segments and equipment at named nodes, replace connected items, and add internal connection points.
3. [Configuring catalogues](catalogue-providers.md): choose datasets and defaults or register your own supplier definitions when the built-in factories are not enough.
4. [Snapshots, JSON and persistence](snapshots-and-json.md): retain design revisions, save and restore assemblies, and rebind catalogue context.

A segment's `length` is straight pipe only. A network node is a connection location with elevation. Node names such as “supply” do not assign a pressure boundary; operating conditions belong to your hydraulic application.

## Add performance data

- [Choosing loss correlations](loss-characteristics.md): find a published row, attach custom coefficients, and retain the source and reference dimensions.
- [Selecting component loss models](hydraulic-data.md): select a method or flow path, define internal reference sections, and describe custom equipment behaviour.
- [Custom components](custom-components.md): create reusable application-specific equipment using named ports, metadata, and validation helpers.

Physical constructors validate data and connection compatibility. A hydraulic evaluator checks support for the selected models and computes results using fluid properties, boundary conditions, and operating settings. Keep that operating state separate from the reusable physical definitions.

## Reference and upgrades

The [API reference](https://neutrium.github.io/pipe/) gives exact signatures and options. [Catalogue data](catalogue-data.md) records the dimensional sources and coverage of the built-in pipe tables.

For upgrades, read [migrating to version 4](migrating-v4.md), [version 3](migrating-v3.md), or [version 2](migrating-v2.md). [Development and releases](development.md) covers working on the library itself.
