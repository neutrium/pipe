# Assembling physical piping networks

Use `PipeNetwork` when you need to connect several runs or pieces of equipment. Create nodes at connection locations, then attach segments or map each equipment port to a node. You can edit the assembly and save it independently of operating conditions such as supply pressure, fluid properties, or valve opening.

Start with [pipe runs](pipe-segments.md) if you only need one uniform run. The examples here are independent, so you can copy the setup for the task you need.

```ts
import { PipeNetwork, PipeSegment, ASME_B36_10_Pipe } from '@neutrium/pipe';

const assembly = new PipeNetwork({ name: 'Water distribution' });
const supply = assembly.addNode({ name: 'Supply', elevation: '0m' });
const outlet = assembly.addNode({ name: 'Outlet', elevation: '3m' });
const run = new PipeSegment({
    name: 'Main',
    pipe: ASME_B36_10_Pipe.fromDN(100, '40'),
    length: '50m',
    roughness: '.045mm',
});
run.addElbow({ name: 'Bend', catalogueKey: 'threeK/elbow-90-flanged-r2' });
const installed = assembly.addSegment({ segment: run, from: supply, to: outlet });
console.log(installed.id === run.id); // true
```

The root and `/network` entry points export `PipeNetwork`, `normalizePipeNetworkDefinition()` and the structural network types. The network entry point loads no pipe dimension or loss catalogues.

## Connection nodes and equipment

Nodes have a unique ID, display name and unit-bearing elevation. Negative elevations are valid. An optional `port` declares connection dimensions. Nodes without a declared port are checked against the equipment attached to them. Names may repeat; references always use IDs or returned node handles.

`addSegment({ segment, from, to })` connects the segment's `inlet` to `from` and `outlet` to `to`, preserving its ID, name and nested fitting IDs. It snapshots the segment at attachment, so later builder additions do not modify the placement. A segment can be placed once per assembly. Create a new segment for a distinct installation; physical definitions may be reused freely across installations.

`addComponent({ name, definition, ports, selection? })` assigns a placement UUID and maps every named component port to a node:

```ts
import { PipeNetwork, Tee, Port } from '@neutrium/pipe';

const assembly = new PipeNetwork({ name: 'Branch' });
const upstream = assembly.addNode({ name: 'Upstream', elevation: '3m' });
const downstream = assembly.addNode({ name: 'Downstream', elevation: '3m' });
const branch = assembly.addNode({ name: 'Branch', elevation: '3m' });
const tee = assembly.addComponent({
    name: 'Branch tee',
    definition: new Tee({ run: new Port({ internalDiameter: '100mm' }) }),
    ports: { run1: upstream, run2: downstream, branch },
});
console.log(tee.name); // Branch tee
```

Reducers, multi-port tees, uncharacterised equipment and coupled junction data are valid physical equipment. The consuming solver decides which models it can evaluate; storing an assembly never claims it is hydraulically solvable. A placement may retain a characteristic/path `selection`, but it never discards unselected physical ports.

All ports assigned to a node share its physical location and elevation. Connections between equipment ports are represented by that shared node, not additional zero-length physical pipes. Parallel equipment paths are permitted. Disconnected and empty assemblies can be constructed and saved while designing.

## Validation and ownership

- IDs are unique across the assembly itself, nodes, placements and nested segment fittings. Explicit IDs are accepted for restoration; names remain labels.
- Every placed port must reference an existing node. All named component ports must be assigned exactly once. A placement cannot connect two of its own ports to the same node.
- Connected actual bores must match. Known outer diameters and connection-type strings must also agree. Unknown optional properties do not imply a mismatch, and do not erase a property supplied by another connection. Nominal size is not used to infer compatibility. Add an explicit reducer for different bores.
- The check describes dimensional compatibility, not complete mechanical design: flange rating, gasket, thread mating and manufacturing tolerances need their own specifications.
- Input definitions and metadata are detached without freezing caller-owned objects. Stored nodes, placements, dimensions and connection maps are immutable. Failed additions leave IDs and connection constraints available for correction.

## Snapshots and JSON

Use `assembly.toDefinition()` to retain a physical design and `JSON.stringify(assembly)` to save it. See
[snapshots, JSON and persistence](snapshots-and-json.md) for network restoration, format versions and supported data.

## Lookup and editing

Lookups accept IDs and return immutable data, or `undefined` when the requested entity is absent or of a different kind:

- `getNode(id)` returns a physical connection node.
- `getPlacement(id)` returns a top-level segment or component placement.
- `getSegment(id)` returns the segment placement, including its connections.
- `getComponent(id)` returns standalone equipment or a nested inline component. Standalone placements have `kind: 'component'` and `ports`; inline placements have `orientation` and belong to their parent segment.

Names are labels, not lookup keys. Invalid ID arguments throw structured errors.

```ts
import { Pipe, PipeSegment, PipeNetwork, Valve } from '@neutrium/pipe';
import { Quantity } from '@neutrium/quantity';

const pipe = new Pipe('100mm', '5mm');
const run = new PipeSegment({ name: 'Main', pipe, length: '50m' });
const valve = run.addValve({ name: 'Isolation', valveType: 'gate' });
const assembly = new PipeNetwork();
const supply = assembly.addNode({ name: 'Supply', elevation: '0m' });
const outlet = assembly.addNode({ name: 'Outlet', elevation: '3m' });
const installed = assembly.addSegment({ segment: run, from: supply, to: outlet });

const current = assembly.getSegment(installed.id);

if (current)
{
    // Preserve the fittings while changing the straight-pipe length.
    assembly.replaceSegment(installed.id, { ...current.segment, length: new Quantity('75m') });
}

assembly.replaceComponent(valve.id, {
    definition: Valve.fromPipe(pipe, { valveType: 'ball' }),
    name: 'Replacement isolation',
});

assembly.replaceNode(supply.id, { name: 'Raised supply', elevation: '2m' });
console.log(assembly.getComponent(valve.id)?.name); // Replacement isolation
assembly.removeComponent(valve.id);
```

`replaceNode(id, options)` replaces node data except its ID and validates all existing attachments. `replaceSegment(id, definition)` retains the installed segment ID and port mapping but adopts the supplied label, geometry, length, roughness, metadata and complete inline-component list. Nested IDs are taken from that list, not generated or matched by position. The supplied builder remains unchanged. To retain existing inline equipment, include it in the replacement definition, for example `{ ...current.segment, length: new Quantity('75m') }`.

`replaceComponent(id, { definition, name?, selection? })` preserves placement ID, connections and inline orientation. An omitted name or selection retains its current value; `selection: undefined` clears the selection. The new definition must fit the existing connections and selected port names. It can change the specific equipment type while satisfying those constraints.

`reconnectSegment(id, { from, to })` supplies both end connections. `reconnectComponent(id, { ports })` supplies every named port of standalone equipment, including tees. These accept node IDs or node handles, just like the add methods. Inline equipment follows the parent segment and cannot be reconnected independently. Reconnection neither moves nor removes physical nodes.

Removal has explicit attachment rules:

- `removeComponent(id)` removes standalone or inline equipment. A parent segment   and its straight-pipe length remain unchanged when removing inline equipment.
- `removeSegment(id)` removes the run and all its inline equipment, leaving nodes.
- `removeNode(id)` rejects nodes with attached placements.
- `removeNode(id, { attachments: 'remove' })` removes all whole placements attached to that node, including every inline component of an attached segment. Other  nodes remain, even if disconnected. No bypass connection is inferred.

Edit methods return the new or removed immutable entity. Missing or wrong-kind edit IDs throw `PipeTypeError` with `code: 'INVALID_INPUT'` and `field: 'id'`. IDs released by removal can be reused. Removing or replacing equipment also releases inferred connection properties no longer supplied by any attachment; explicit node port declarations remain constraints.

An edit either succeeds completely or leaves the network unchanged. Earlier handles and snapshots keep their previous values; look up an ID again when you need the current data. Use `edit(commands)` below when multiple connected items must change together.

A hydraulic model created from an earlier snapshot does not update automatically. Rebuild it after editing and review references to any removed nodes or equipment.

## Adding internal pressure locations

`splitSegment()` refines an existing installed run into two segments joined at a new physical node. This produces the same topology as constructing those pieces separately at the start; it adds no new hydraulic law.

```ts
import { Pipe, PipeSegment, PipeNetwork } from '@neutrium/pipe';

const run = new PipeSegment({ name: 'Main', pipe: new Pipe('100mm', '5mm'), length: '50m' });
const firstValve = run.addValve({ name: 'Isolation', valveType: 'gate' });
const assembly = new PipeNetwork();
const inlet = assembly.addNode({ name: 'Inlet', elevation: '0m' });
const outlet = assembly.addNode({ name: 'Outlet', elevation: '5m' });
const main = assembly.addSegment({ segment: run, from: inlet, to: outlet });

const { upstream, node, downstream, mapping } = assembly.splitSegment(main.id, {
    upstreamLength: '20m',
    cut: { afterComponent: firstValve.id },
    node: { id: 'pressure-tap', name: 'Between runs', elevation: '3m' },
    downstream: { id: 'main-downstream', name: 'Downstream run' },
});
console.log(upstream.segment.length.to('m').scalar.toNumber()); // 20
console.log(downstream.segment.length.to('m').scalar.toNumber()); // 30
```

For an original 50 m run, the upstream length is 20 m and the downstream length is 30 m. Length always means **straight pipe**, excluding equipment face-to-face lengths. Component order does not imply a distance, so specify both the upstream length and exactly one component-list boundary:

- `{ beforeComponent: id }`: the named inline component goes downstream.
- `{ afterComponent: id }`: it stays upstream.
- `{ componentIndex: n }`: the first n components stay upstream; zero means before all components and the component count means after all components. Use zero for an empty segment.

All lengths must be finite and nonnegative. The upstream allocation cannot exceed the original length, and both pieces must sum to the original length using the library's quantity arithmetic. Endpoint and zero-length cuts are valid physical data; a consuming solver may reject an empty zero-resistance link. No fictitious resistance or minimum length is inserted to make it solvable.

The upstream segment retains the original ID and name. Downstream options are optional: an omitted ID gets a UUID, and the label defaults to the original name with ` (downstream)` appended. Both pieces retain the original geometry, port specifications, roughness and metadata. Each fitting retains its ID, name, orientation, definition and selected model. The original endpoints stay connected to the outside ends of the replacement pair.

The node is **new**, with a required name and explicit unit-bearing elevation. Its optional ID must be unused. No route geometry, equipment position or elevation is inferred from the split distance. Optional node port dimensions must match the connected equipment.

### Exposing both sides of a component

Use `exposeComponent(segmentId, componentId, options)` to turn an inline device into a standalone placement with a physical pressure node on each side:

```ts
import { Pipe, PipeSegment, PipeNetwork } from '@neutrium/pipe';

const run = new PipeSegment({ name: 'Main', pipe: new Pipe('100mm', '5mm'), length: '50m' });
const valve = run.addValve({ name: 'Control valve', valveType: 'globe' });
const assembly = new PipeNetwork();
const inlet = assembly.addNode({ name: 'Inlet', elevation: '0m' });
const outlet = assembly.addNode({ name: 'Outlet', elevation: '5m' });
const main = assembly.addSegment({ segment: run, from: inlet, to: outlet });

const exposed = assembly.exposeComponent(main.id, valve.id, {
    upstreamLength: '10m',
    nodes: {
        upstream: { id: 'before-valve', name: 'Before valve', elevation: '2m' },
        downstream: { id: 'after-valve', name: 'After valve', elevation: '2m' },
    },
    downstream: { id: 'after-valve-run' },
});
console.log(exposed.component.id === valve.id); // true
```

The component's existing position divides the component list. Earlier components stay upstream; later components go downstream. `upstreamLength` allocates the straight pipe before it, with the remainder after it. No equipment face-to-face length is added to or subtracted from the pipe allocation. The component retains its ID, label, definition and model selection. The original segment ID remains on the upstream piece.

`nodes.upstream` and `nodes.downstream` always mean positions along the original run. For a reverse-oriented component, its `outlet` connects upstream and its `inlet` downstream. That port mapping preserves physical orientation. For loss characteristics and valve performance, the former implicit inline flow path is made explicit in the standalone selection. An existing conflicting flow-path selection is rejected. Pump and custom performance retain their own direction contract; no selection is invented for them. This edit does not claim that an otherwise unsupported hydraulic law becomes supported.

Both methods validate the complete candidate topology and commit once. Duplicate IDs, incompatible dimensions, missing elevations or invalid allocations leave the original network and cached snapshot unchanged. Replacement placements occupy the original segment's position in network order. Previous results and snapshots remain immutable. The resulting network uses the existing JSON schema.

### Mapping results and updating hydraulic models

Both operations return `upstream`, `downstream` and `mapping`. Splitting also returns `node`; exposure returns `component` and `nodes`. The mapping contains:

- `originalSegmentId` and `segmentIds` in upstream/downstream order.
- `components`, in original order, with `componentId` and its new `segmentId`.   A null segment ID identifies the exposed standalone component.

Use the returned IDs to update application references and reports. The original run ID now identifies only its upstream portion; the mapping identifies where its inline components went. Existing hydraulic models retain their old snapshot, so rebuild them when you want calculations for the refined network. Review run-level overrides rather than blindly copying them to both new runs.

## Atomic batch editing

Use `edit(commands)` when connected items must change together. For example, a pipe and attached valve can be resized in one batch even though replacing either alone would temporarily create incompatible connections:

```ts
import { Pipe, PipeSegment, PipeNetwork, Valve } from '@neutrium/pipe';

const pipe = new Pipe('100mm', '5mm');
const assembly = new PipeNetwork();
const inlet = assembly.addNode({ name: 'Inlet', elevation: '0m' });
const joint = assembly.addNode({ name: 'Joint', elevation: '0m' });
const outlet = assembly.addNode({ name: 'Outlet', elevation: '0m' });
assembly.addSegment({
    segment: new PipeSegment({ id: 'main', pipe, length: '10m' }),
    from: inlet, to: joint,
});
assembly.addComponent({
    id: 'isolation', name: 'Isolation',
    definition: Valve.fromPipe(pipe, { valveType: 'gate' }),
    ports: { inlet: joint, outlet },
});

const largerPipe = new Pipe('120mm', '5mm');
const largerRun = new PipeSegment({ pipe: largerPipe, length: '10m' });
const largerValve = Valve.fromPipe(largerPipe, { valveType: 'gate' });
assembly.edit([
    { type: 'replaceSegment', id: 'main', segment: largerRun.toDefinition() },
    { type: 'replaceComponent', id: 'isolation', options: { definition: largerValve } },
]);
console.log(assembly.getSegment('main')?.segment.pipe.internalDiameter.to('mm').scalar.toNumber()); // 110
```

The replacement run must contain any inline fittings you intend to retain. `replaceSegment` preserves the installed segment ID and connections, while adopting the supplied run data.

The `PipeNetworkEdit` discriminated union supports `addNode`, `addSegment`, `addComponent`, `replaceNode`, `replaceSegment`, `replaceComponent`, `reconnectSegment`, `reconnectComponent`, `removeNode`, `removeSegment`, `removeComponent`, `splitSegment` and `exposeComponent`. Each command has `type` and the arguments of its corresponding method: an `options` object where used, `id` for existing targets, `segment` for segment replacement, or `segmentId` and `componentId` for exposure. Use explicit IDs for objects referenced by later commands. `edit()` returns the same network; look up installed results by ID. For refinement mappings, call the individual split/exposure methods instead.

Commands run in order against a private draft. Definitions and IDs are validated per command. Node existence, distinct endpoint connections and compatibility between placements are validated on the final candidate network. Thus a placement can reference a node added later in the batch. Duplicate IDs still fail immediately; remove the former item before reusing its ID. The normal attached-node removal policy still applies: reconnect or remove incident equipment first, or explicitly supply `options: { attachments: 'remove' }`.

Any failure leaves the original network, lookup indexes, cached views, snapshot and available IDs unchanged. Command errors include `edits[index]` in their field path. Final topology errors identify the conflicting port property because the conflict can involve several commands. Unknown command fields, accessors and sparse command arrays are rejected. An empty batch is a no-op.

Use the resulting snapshot when rebuilding a hydraulic model after a batch edit.

## Cached immutable views

Read the builder again after an edit to obtain current placements. Earlier views and snapshots remain unchanged; see [snapshot ownership and cached views](snapshots-and-json.md#take-and-restore-a-segment-snapshot).

## Structural input requirements

Library builders can be passed directly. For external data, follow the [structural input requirements](snapshots-and-json.md#validate-structural-input)
for normalization and `fromDefinition()`.
