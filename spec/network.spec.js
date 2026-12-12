import { describe, it, expect } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { Pipe, PipeSegment, Port, Valve, Reducer, Tee, Component, resolveComponentHydraulics } from '@neutrium/pipe';
import { PipeNetwork, normalizePipeNetworkDefinition } from '@neutrium/pipe/network';
const makePipe = () => new Pipe('100mm', '5mm');
const run = (extra = {}) => new PipeSegment({ name: 'Run', pipe: makePipe(), length: '10m', roughness: '.045mm', ...extra });
const fixed = { name: 'Custom', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] };
function fixture() {
	const network = new PipeNetwork({ name: 'Plant' });
	const a = network.addNode({ name: 'Connection', elevation: '-1m' });
	const b = network.addNode({ name: 'Connection', elevation: '2ft' });
	return { network, a, b };
}

describe('physical network assembly', () => {
	it('assigns global IDs and connects immutable segment snapshots by node or ID', () => {
		const { network, a, b } = fixture();
		const segment = run();
		const elbow = segment.addElbow({ name: 'Bend', catalogueKey: 'twoK/elbow-90-r1.5' });
		const item = network.addSegment({ segment, from: a, to: b.id });
		expect(item.id).toBe(segment.id);
		expect(item.ports).toEqual({ inlet: a.id, outlet: b.id });
		expect(new Set([network.id, a.id, b.id, item.id, elbow.id]).size).toBe(5);
		for (const id of [network.id, a.id, b.id, item.id, elbow.id]) expect(id).toMatch(/^[0-9a-f-]{36}$/);
		expect(a.name).toBe(b.name);
		expect(a.elevation.eq('-1m')).toBe(true);
		segment.addElbow();
		expect(item.segment.components).toHaveLength(1);
		expect(Object.isFrozen(item.segment.components[0].definition.hydraulics)).toBe(true);
		expect('kind' in a).toBe(false);
		expect('resistance' in item).toBe(false);
		expect(() => network.nodes.push(a)).toThrow();
		expect(() => { network.name = 'Changed'; }).toThrow();
	});
	it('supports tee paths and reducers independently of any solver capability', () => {
		const { network, a, b } = fixture();
		const c = network.addNode({ name: 'Reduced side', elevation: '0m' });
		const d = network.addNode({ name: 'Branch', elevation: '0m' });
		const port = new Port({ internalDiameter: '90mm' });
		const small = new Port({ internalDiameter: '50mm' });
		const tee = network.addComponent({ name: 'Tee', definition: new Tee({ run: port }), ports: { run1: a, run2: b, branch: d } });
		const reducer = network.addComponent({ name: 'Reducer', definition: new Reducer({ inlet: port, outlet: small, length: '200mm' }), ports: { inlet: b, outlet: c } });
		expect(tee.definition.ports.branch.internalDiameter.eq('90mm')).toBe(true);
		expect(reducer.definition.length.eq('200mm')).toBe(true);
		expect(network.toDefinition().placements).toHaveLength(2);
	});
	it('snapshots reusable custom equipment without freezing caller data', () => {
		const { network, a, b } = fixture();
		const metadata = { serial: 15n, quantity: new Quantity('2in'), optional: undefined };
		const port = { internalDiameter: new Quantity('90mm') };
		const definition = { kind: 'custom', ports: { inlet: port, outlet: port }, metadata,
			hydraulics: { ...fixed, loss: { kind: 'fixedK', k: 2 } }, modelNumber: 'V1' };
		const item = network.addComponent({ name: 'Valve', definition, ports: { inlet: a, outlet: b }, selection: { flowPath: ['outlet', 'inlet'] } });
		definition.hydraulics.loss.k = 9;
		metadata.serial = 100n;
		expect(item.definition.hydraulics.loss.k).toBe(2);
		expect(item.definition.metadata.serial).toBe(15n);
		expect(item.definition.modelNumber).toBe('V1');
		expect(item.selection.flowPath).toEqual(['outlet', 'inlet']);
	});
	it('preserves physical data and identities through an offline JSON round trip', () => {
		const { network, a, b } = fixture();
		const segment = run(); segment.addElbow({ catalogueKey: 'threeK/elbow-90-flanged-r2', nominalDiameter: '4in' });
		network.addSegment({ segment, from: a, to: b });
		const snapshot = network.toDefinition();
		expect(network.toDefinition()).toBe(snapshot);
		expect(normalizePipeNetworkDefinition(snapshot)).toBe(snapshot);
		const restored = PipeNetwork.fromJSON(JSON.stringify(network));
		expect(restored.toJSON()).toEqual(network.toJSON());
		expect(restored.placements[0].segment.roughness.eq('.045mm')).toBe(true);
		expect(restored.placements[0].segment.components[0].definition.hydraulics.source.url).toContain('neutrium.net');
		restored.addNode({ name: 'Added later', elevation: '0m' });
		expect(snapshot.nodes).toHaveLength(2);
		expect(restored.toDefinition().nodes).toHaveLength(3);
		const raw = { ...snapshot, nodes: snapshot.nodes.map(node => ({ ...node, metadata: { marker: ['before'] } })) };
		const detached = normalizePipeNetworkDefinition(Object.freeze(raw));
		raw.nodes[0].metadata.marker.push('after');
		expect(detached.nodes[0].metadata.marker).toEqual(['before']);
		expect(() => PipeNetwork.fromJSON({ ...network.toJSON(), schemaVersion: 2 })).toThrow();
	});
	it('rejects invalid references, missing ports, self-connections and duplicate IDs atomically', () => {
		const { network, a, b } = fixture();
		const segment = run();
		expect(() => network.addSegment({ segment, from: a, to: 'missing' })).toThrow();
		expect(() => network.addSegment({ segment, from: a, to: a })).toThrow();
		expect(network.placements).toHaveLength(0);
		network.addSegment({ segment, from: a, to: b });
		expect(() => network.addSegment({ segment, from: a, to: b })).toThrow();
		expect(() => network.addNode({ id: network.id, name: 'Duplicate', elevation: '0m' })).toThrow();
		const valve = new Valve({ inlet: new Port({ internalDiameter: '90mm' }), valveType: 'custom', hydraulics: fixed });
		expect(() => network.addComponent({ id: a.id, name: 'Duplicate', definition: valve, ports: { inlet: a, outlet: b } })).toThrow();
		expect(() => network.addComponent({ id: 'retry', name: 'Missing port', definition: valve, ports: { inlet: a } })).toThrow();
		expect(() => network.addComponent({ id: 'retry', name: 'Extra port', definition: valve, ports: { inlet: a, outlet: b, extra: a } })).toThrow();
		expect(network.addComponent({ id: 'retry', name: 'Valid', definition: valve, ports: { inlet: a, outlet: b } }).id).toBe('retry');
	});
	it('checks all known connection properties without inferring optional ones', () => {
		const network = new PipeNetwork();
		const a = network.addNode({ name: 'A', elevation: '0m', port: new Port({ internalDiameter: '90mm', connection: 'flanged' }) });
		const b = network.addNode({ name: 'B', elevation: '0m' });
		network.addSegment({ segment: run(), from: a, to: b });
		for (const port of [new Port({ internalDiameter: '80mm' }), new Port({ internalDiameter: '90mm', outerDiameter: '110mm' }),
			new Port({ internalDiameter: '90mm', connection: 'threaded' })]) {
			expect(() => network.addComponent({ name: 'Mismatch', definition: new Component({ kind: 'custom', ports: { inlet: port, outlet: port } }), ports: { inlet: a, outlet: b } })).toThrow();
		}
		expect(network.placements).toHaveLength(1);
	});
	it('does not leave connection constraints or reserved nested IDs after failure', () => {
		const { network, a, b } = fixture();
		const d = network.addNode({ name: 'Small', elevation: '0m', port: new Port({ internalDiameter: '50mm' }) });
		const segment = run(); segment.addElbow({ id: 'nested', name: 'Bend' });
		expect(() => network.addSegment({ segment, from: a, to: d })).toThrow();
		const small = new Port({ internalDiameter: '50mm' });
		network.addComponent({ id: segment.id, name: 'Small valve', definition: new Valve({ inlet: small, valveType: 'ball' }), ports: { inlet: a, outlet: d } });
		network.addNode({ id: 'nested', name: 'Free ID', elevation: '0m' });
		expect(network.nodes).toHaveLength(4);
	});
	it('validates imported IDs and topology rather than trusting frozen input', () => {
		const { network, a, b } = fixture(); const segment = run();
		segment.addElbow({ id: 'nested' }); network.addSegment({ segment, from: a, to: b });
		const value = network.toDefinition();
		for (const input of [
			{ ...value, id: undefined },
			{ ...value, nodes: [{ ...a, id: undefined }, b] },
			{ ...value, nodes: [...value.nodes, { ...a, id: 'nested' }] },
			{ ...value, placements: [value.placements[0], value.placements[0]] },
			{ ...value, placements: [{ ...value.placements[0], ports: { inlet: a.id, outlet: 'absent' } }] },
			{ ...value, placements: [{ ...value.placements[0], id: 'different' }] },
			{ ...value, nodes: [{ ...a, kind: 'fixedHead' }, b] },
			{ ...value, fluid: {} },
		]) expect(() => normalizePipeNetworkDefinition(Object.freeze(input))).toThrow();
	});
	it.each([undefined, 1, null, '2kg', new Quantity(Infinity, 'm')])('rejects invalid elevation %s', elevation => {
		const network = new PipeNetwork();
		expect(() => network.addNode({ name: 'A', elevation })).toThrow();
		expect(network.nodes).toHaveLength(0);
	});
	it('allows parallel paths and validates a large assembly using indexed references', () => {
		const network = new PipeNetwork();
		let previous = network.addNode({ name: 'Start', elevation: '0m' });
		for (let i = 0; i < 300; i++) {
			const next = network.addNode({ name: `Node ${i}`, elevation: '0m' });
			network.addSegment({ segment: run(), from: previous, to: next });
			if (i === 0) network.addSegment({ segment: run(), from: previous, to: next });
			previous = next;
		}
		expect(network.toDefinition().nodes).toHaveLength(301);
		expect(network.toDefinition().placements).toHaveLength(301);
	});
});

describe('network definition reuse', () => {
	const pipe = new Pipe('100mm', '5mm');
	const port = Port.fromPipe(pipe);
	const ports = Object.freeze({ inlet: port, outlet: port });

	function assembly()
	{
		const network = new PipeNetwork();
		const a = network.addNode({ name: 'A', elevation: '0m' });
		const b = network.addNode({ name: 'B', elevation: '0m' });
		return { network, add: definition => network.addComponent({ name: 'Valve', definition, ports: { inlet: a, outlet: b } }) };
	}

	it('shares normalized frozen equipment between placements and snapshots', () => {
		const valve = Object.freeze(Valve.fromPipe(pipe, { valveType: 'globe', catalogueKey: 'twoK/valve-globe' }));
		const { network, add } = assembly();
		const first = add(valve), second = add(valve);
		expect(first.definition).toBe(second.definition);
		expect(network.toDefinition().placements[0].definition).toBe(first.definition);
		expect(network.toDefinition().nodes[0]).toBe(network.nodes[0]);
		expect(resolveComponentHydraulics(first.definition).loss).toBe(first.definition.hydraulics.loss);
		expect(resolveComponentHydraulics(first.definition)).toBe(resolveComponentHydraulics(first.definition));
		expect(PipeNetwork.fromJSON(JSON.stringify(network)).placements).toHaveLength(2);
	});
	it('does not cache shallow-frozen definitions with mutable children', () => {
		const nested = { revision: 1 };
		const definition = Object.freeze({ kind: 'custom', ports, extra: nested });
		const { add } = assembly();
		const first = add(definition);
		nested.revision = 2;
		const second = add(definition);
		expect(first.definition.extra.revision).toBe(1);
		expect(second.definition.extra.revision).toBe(2);
		expect(first.definition).not.toBe(second.definition);
		expect(Object.isFrozen(nested)).toBe(false);
	});
});

it('defaults network component names like segment placements while preserving distinct identities', () => {
	const pipe = makePipe();
	const ports = { inlet: Port.fromPipe(pipe), outlet: Port.fromPipe(pipe) };
	const loss = { ...fixed, name: 'Named resistance' };
	const network = new PipeNetwork();
	const inlet = network.addNode({ name: 'A', elevation: '0m' });
	const outlet = network.addNode({ name: 'B', elevation: '0m' });
	const definition = new Valve({ valveType: 'gate', inlet: ports.inlet, hydraulics: loss });
	const run = new PipeSegment({ pipe, length: '1m' });
	const a = network.addComponent({ definition, ports: { inlet, outlet } });
	const b = network.addComponent({ definition, ports: { inlet, outlet } });
	expect(a.name).toBe(run.addComponent({ definition }).name);
	expect(a.name).toBe('Named resistance');
	expect(b.name).toBe(a.name);
	expect(b.id).not.toBe(a.id);
	const plain = new Valve({ valveType: 'gate', inlet: ports.inlet });
	expect(network.addComponent({ definition: plain, ports: { inlet, outlet } }).name).toBe('valve');
	expect(network.addComponent({ name: 'Isolation', definition, ports: { inlet, outlet } }).name).toBe('Isolation');
	for (const name of ['', null, 123]) expect(() => network.addComponent({ name, definition, ports: { inlet, outlet } })).toThrow();
	expect(PipeNetwork.fromJSON(JSON.stringify(network)).toJSON()).toEqual(network.toJSON());
	network.replaceComponent(a.id, { definition: plain });
	expect(network.getComponent(a.id).name).toBe('Named resistance');
});
