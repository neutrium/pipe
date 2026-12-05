import { expectUnchangedAssembly as unchanged } from './helpers/unchanged-assembly.js';
import { describe, it, expect } from 'vitest';
import { PipeNetwork, Pipe, PipeSegment, Port, Valve, Tee } from '@neutrium/pipe';
const pipe = () => new Pipe('100mm', '5mm');
const valve = (diameter = '90mm') => new Valve({ inlet: new Port({ internalDiameter: diameter }), valveType: 'gate' });
const run = (id = 'run', diameter = '100mm') => new PipeSegment({ id, name: id, pipe: new Pipe(diameter, '5mm'), length: '10m', roughness: '.045mm' });

function fixture()
{
	const network = new PipeNetwork({ id: 'network' });
	const nodes = ['a', 'b', 'c', 'd'].map(id => network.addNode({ id, name: id, elevation: '0m' }));
	const segment = run();
	segment.addValve({ id: 'inline', valveType: 'gate' });
	network.addSegment({ segment, from: 'a', to: 'b' });
	network.addComponent({ id: 'valve', name: 'Valve', definition: valve(), ports: { inlet: 'b', outlet: 'c' } });
	return { network, nodes };
}

describe('network lookup and editing', () => {
	it('looks up immutable nodes, segments and standalone/inline components after construction and restoration', () => {
		for (const network of [fixture().network, PipeNetwork.fromJSON(JSON.stringify(fixture().network))]) {
			expect(network.getNode('a')).toBe(network.nodes[0]);
			expect(network.getSegment('run')).toBe(network.getPlacement('run'));
			expect(network.getComponent('inline')).toBe(network.getSegment('run').segment.components[0]);
			expect(network.getComponent('valve')).toBe(network.getPlacement('valve'));
			expect(network.getPlacement('inline')).toBeUndefined();
			expect(network.getSegment('valve')).toBeUndefined();
			expect(network.getComponent('run')).toBeUndefined();
			for (const method of ['getNode', 'getPlacement', 'getSegment', 'getComponent']) {
				expect(network[method]('missing')).toBeUndefined();
				expect(() => network[method](null)).toThrow(expect.objectContaining({ field: 'id' }));
			}
			expect(Object.isFrozen(network.getComponent('inline').definition)).toBe(true);
		}
	});
	it('replaces node data while preserving connections, old handles and previous snapshots', () => {
		const { network } = fixture();
		const before = network.toDefinition(), a = network.getNode('a');
		const metadata = { tag: ['new'] };
		const changed = network.replaceNode('a', { name: 'Raised', elevation: '4m', metadata });
		metadata.tag.push('mutated');
		expect(changed.id).toBe(a.id);
		expect(changed.elevation.eq('4m')).toBe(true);
		expect(changed.metadata.tag).toEqual(['new']);
		expect(a.elevation.eq('0m')).toBe(true);
		expect(before.nodes[0]).toBe(a);
		expect(network.getSegment('run').ports.inlet).toBe('a');
		expect(network.toDefinition()).not.toBe(before);
		unchanged(network, () => network.replaceNode('b', { name: 'Bad', elevation: '0m', port: new Port({ internalDiameter: '50mm' }) }));
		unchanged(network, () => network.replaceNode('a', { id: 'new', name: 'Bad', elevation: '0m' }));
	});
	it('replaces complete segments, preserving installed identity and adopting nested equipment IDs', () => {
		const { network } = fixture();
		const previous = network.getSegment('run'), snapshot = network.toDefinition();
		const replacement = run('temporary');
		replacement.addValve({ id: 'new-inline', valveType: 'globe' });
		const next = network.replaceSegment('run', replacement);
		expect(next.id).toBe('run');
		expect(next.segment.id).toBe('run');
		expect(next.name).toBe('temporary');
		expect(next.ports).toEqual(previous.ports);
		expect(replacement.id).toBe('temporary');
		expect(network.getComponent('inline')).toBeUndefined();
		expect(network.getComponent('new-inline')).toBe(next.segment.components[0]);
		expect(snapshot.placements[0]).toEqual(previous);
		expect(network.getPlacement('temporary')).toBeUndefined();
		network.addNode({ id: 'inline', name: 'Released ID', elevation: '0m' });
	});
	it('reuses a validated replacement with the installed ID and still checks network constraints', () => {
		const { network } = fixture();
		const previous = network.getSegment('run');
		const replacement = run('run');
		replacement.addValve({ id: 'new-inline', valveType: 'globe' });
		const snapshot = replacement.toDefinition();
		const next = network.replaceSegment('run', snapshot);
		expect(next.segment).toBe(snapshot);
		expect(next.ports).toEqual(previous.ports);
		expect(network.getComponent('new-inline')).toBe(snapshot.components[0]);
		expect(network.getComponent('inline')).toBeUndefined();
		expect(previous.segment.components[0].id).toBe('inline');
		unchanged(network, () => network.replaceSegment('run', run('run', '60mm').toDefinition()));
		const conflicting = run('run');
		conflicting.addValve({ id: 'valve', valveType: 'gate' });
		unchanged(network, () => network.replaceSegment('run', conflicting.toDefinition()));
	});
	it('atomically rejects segment bore and nested ID conflicts', () => {
		const { network } = fixture();
		unchanged(network, () => network.replaceSegment('run', run('replacement', '60mm')));
		const replacement = run('replacement');
		replacement.addValve({ id: 'valve', valveType: 'gate' });
		unchanged(network, () => network.replaceSegment('run', replacement));
		const selfConflict = run('replacement');
		selfConflict.addValve({ id: 'run', valveType: 'gate' });
		unchanged(network, () => network.replaceSegment('run', selfConflict));
		expect(network.getComponent('inline').id).toBe('inline');
	});
	it('replaces standalone and inline equipment with stable IDs and independent snapshots', () => {
		const { network } = fixture();
		const prior = network.getComponent('inline'), parent = network.getSegment('run');
		const next = network.replaceComponent('inline', { definition: Valve.fromPipe(pipe(), { valveType: 'globe' }), name: 'Throttle' });
		expect(next.id).toBe('inline');
		expect(next.orientation).toBe(prior.orientation);
		expect(next.definition.valveType).toBe('globe');
		expect(next.name).toBe('Throttle');
		expect(parent.segment.components[0]).toBe(prior);
		const equipment = network.getComponent('valve');
		const updated = network.replaceComponent('valve', { definition: valve() });
		expect(updated.id).toBe(equipment.id);
		expect(updated.name).toBe(equipment.name);
		expect(updated.ports).toEqual(equipment.ports);
		unchanged(network, () => network.replaceComponent('inline', { definition: valve('50mm') }));
		unchanged(network, () => network.replaceComponent('valve', { definition: valve('50mm') }));
		unchanged(network, () => network.replaceComponent('valve', { definition: valve(), name: null }));
		unchanged(network, () => network.replaceComponent('valve', {}));
		unchanged(network, () => network.replaceComponent('inline', {}));
	});
	it('retains a selection unless explicitly replaced or cleared', () => {
		const { network } = fixture();
		const selection = { flowPath: ['outlet', 'inlet'] };
		network.replaceComponent('valve', { definition: valve(), selection });
		selection.flowPath[0] = 'changed';
		expect(network.replaceComponent('valve', { definition: valve() }).selection.flowPath).toEqual(['outlet', 'inlet']);
		expect(network.replaceComponent('valve', { definition: valve(), selection: undefined }).selection).toBeUndefined();
		network.replaceComponent('inline', { definition: valve(), selection: { flowPath: ['inlet', 'outlet'] } });
		expect(network.replaceComponent('inline', { definition: valve(), selection: undefined }).selection).toBeUndefined();
	});
	it('reconnects segments and tees atomically and releases inferred dimensions at former nodes', () => {
		const { network } = fixture();
		const previous = network.getSegment('run');
		const moved = network.reconnectSegment('run', { from: 'd', to: network.getNode('b') });
		expect(moved.ports).toEqual({ inlet: 'd', outlet: 'b' });
		expect(previous.ports.inlet).toBe('a');
		network.replaceNode('a', { name: 'Free', elevation: '0m', port: new Port({ internalDiameter: '50mm' }) });
		unchanged(network, () => network.reconnectSegment('run', { from: 'a', to: 'b' }));
		unchanged(network, () => network.reconnectSegment('run', { from: 'd', to: 'd' }));
		unchanged(network, () => network.reconnectSegment('run', { from: 'missing', to: 'd' }));
		const tee = network.addComponent({ id: 'tee', name: 'Tee', definition: new Tee({ run: new Port({ internalDiameter: '90mm' }) }), ports: { run1: 'b', run2: 'c', branch: 'd' } });
		const changed = network.reconnectComponent('tee', { ports: { run1: 'd', run2: 'b', branch: 'c' } });
		expect(changed.id).toBe(tee.id);
		expect(changed.ports.branch).toBe('c');
		unchanged(network, () => network.reconnectComponent('tee', { ports: { run1: 'b', run2: 'c' } }));
		unchanged(network, () => network.reconnectComponent('inline', { ports: { inlet: 'c', outlet: 'd' } }));
		unchanged(network, () => network.reconnectComponent('run', { ports: { inlet: 'c', outlet: 'd' } }));
	});
	it('removes inline components or entire runs and frees their IDs without removing nodes', () => {
		const { network } = fixture();
		const old = network.getComponent('inline');
		expect(network.removeComponent('inline')).toBe(old);
		expect(network.getComponent('inline')).toBeUndefined();
		expect(network.getSegment('run').segment.components).toHaveLength(0);
		network.addNode({ id: 'inline', name: 'Reused', elevation: '0m' });
		const segment = network.removeSegment('run');
		expect(segment.id).toBe('run');
		expect(network.getSegment('run')).toBeUndefined();
		network.addSegment({ segment: run(), from: 'a', to: 'b' });
		const equipment = network.removeComponent('valve');
		expect(equipment.id).toBe('valve');
		expect(network.nodes).toHaveLength(5);
		network.addComponent({ id: 'valve', name: 'Again', definition: valve(), ports: { inlet: 'b', outlet: 'c' } });
	});
	it('rejects connected node removal by default, or removes whole incident placements explicitly', () => {
		const { network } = fixture();
		const before = network.toDefinition();
		unchanged(network, () => network.removeNode('b'));
		unchanged(network, () => network.removeNode('b', { attachments: 'ignore' }));
		unchanged(network, () => network.removeNode('b', { attachments: null }));
		expect(network.removeNode('b', { attachments: 'remove' }).id).toBe('b');
		expect(network.placements).toHaveLength(0);
		expect(network.getComponent('inline')).toBeUndefined();
		expect(network.getNode('a')).toBe(before.nodes[0]);
		expect(before.placements).toHaveLength(2);
		network.addNode({ id: 'inline', name: 'Released nested ID', elevation: '0m' });
		network.replaceNode('a', { name: 'Re-sized', elevation: '0m', port: new Port({ internalDiameter: '50mm' }) });
		expect(network.removeNode('d').id).toBe('d');
	});
	it('rebuilds optional connection constraints from remaining attachments', () => {
		const { network } = fixture();
		network.removeSegment('run');
		network.removeComponent('valve');
		network.addComponent({ id: 'f', name: 'Flanged', definition: new Valve({ valveType: 'gate', inlet: new Port({ internalDiameter: '90mm', connection: 'flanged' }) }), ports: { inlet: 'a', outlet: 'b' } });
		network.addComponent({ id: 'u', name: 'Unspecified', definition: valve(), ports: { inlet: 'b', outlet: 'c' } });
		network.removeComponent('f');
		network.addComponent({ id: 'w', name: 'Welded', definition: new Valve({ valveType: 'gate', inlet: new Port({ internalDiameter: '90mm', connection: 'welded' }) }), ports: { inlet: 'a', outlet: 'b' } });
		expect(network.getComponent('w').id).toBe('w');
	});
	it('rejects unknown or wrong-kind edit IDs without altering the network', () => {
		const { network } = fixture();
		for (const id of ['missing', 'network']) {
			unchanged(network, () => network.removeNode(id));
			unchanged(network, () => network.removeSegment(id));
			unchanged(network, () => network.removeComponent(id));
			unchanged(network, () => network.replaceNode(id, { name: 'x', elevation: '0m' }));
			unchanged(network, () => network.replaceSegment(id, run()));
			unchanged(network, () => network.replaceComponent(id, { definition: valve() }));
		}
		unchanged(network, () => network.removeComponent('run'));
		unchanged(network, () => network.removeSegment('valve'));
	});
	it('rejects edit accessors without invoking them', () => {
		const { network } = fixture(); let reads = 0;
		unchanged(network, () => network.replaceComponent('valve', { get definition() { reads++; return valve(); } }));
		unchanged(network, () => network.reconnectComponent('valve', { ports: { get inlet() { reads++; return 'b'; }, outlet: 'c' } }));
		expect(reads).toBe(0);
	});
	it('preserves edited identities and data through JSON and supports editing the restored network', () => {
		const { network } = fixture();
		network.reconnectSegment('run', { from: 'a', to: 'd' });
		network.replaceComponent('inline', { definition: valve(), name: 'Edited' });
		network.removeComponent('valve');
		const restored = PipeNetwork.fromJSON(JSON.stringify(network));
		expect(restored.toJSON()).toEqual(network.toJSON());
		expect(restored.getComponent('inline').name).toBe('Edited');
		restored.removeNode('a', { attachments: 'remove' });
		expect(restored.getSegment('run')).toBeUndefined();
		expect(network.getSegment('run')).toBeDefined();
	});
});

describe('cached network views and atomic batches', () => {
	const node = id => ({ id, name: id, elevation: '0m' });
	function batchFixture()
	{
		const network = new PipeNetwork({ id: 'network' });
		for (const id of ['a', 'b', 'c']) network.addNode({ id, name: id, elevation: '0m' });
		network.addSegment({ segment: new PipeSegment({ id: 'run', pipe: new Pipe('100mm', '5mm'), length: '10m' }), from: 'a', to: 'b' });
		network.addComponent({ id: 'v', name: 'Valve', definition: valve(), ports: { inlet: 'b', outlet: 'c' } });
		return network;
	}

	it('caches immutable views and invalidates only changed collections for individual edits', () => {
		const network = batchFixture(), nodes = network.nodes, placements = network.placements, before = network.toDefinition();
		expect(network.nodes).toBe(nodes); expect(network.placements).toBe(placements);
		expect(Object.isFrozen(nodes)).toBe(true); expect(Object.isFrozen(placements)).toBe(true);
		network.addNode(node('d')); expect(network.nodes).not.toBe(nodes); expect(network.placements).toBe(placements);
		const addedNodes = network.nodes;
		network.removeComponent('v'); expect(network.nodes).toBe(addedNodes); expect(network.placements).not.toBe(placements);
		expect(before.nodes).toHaveLength(3); expect(before.placements).toHaveLength(2);
		const restored = PipeNetwork.fromDefinition(network.toDefinition());
		expect(restored.nodes).toBe(restored.nodes); expect(restored.placements).toBe(restored.placements);
	});
	it('resizes connected equipment together when either individual edit would fail', () => {
		const network = batchFixture(), before = network.toDefinition();
		const larger = new PipeSegment({ id: 'new', pipe: new Pipe('120mm', '5mm'), length: '10m' });
		const largerValve = valve('110mm');
		unchanged(network, () => network.replaceSegment('run', larger));
		unchanged(network, () => network.replaceComponent('v', { definition: largerValve }));
		expect(network.edit([
			{ type: 'replaceSegment', id: 'run', segment: larger },
			{ type: 'replaceComponent', id: 'v', options: { definition: largerValve } },
		])).toBe(network);
		expect(network.getSegment('run').segment.pipe.internalDiameter.eq('110mm')).toBe(true);
		expect(network.getComponent('v').definition.ports.inlet.internalDiameter.eq('110mm')).toBe(true);
		expect(before.placements[0].segment.pipe.internalDiameter.eq('90mm')).toBe(true);
		expect(PipeNetwork.fromJSON(JSON.stringify(network)).toJSON()).toEqual(network.toJSON());
	});
	it('defers connection references until final validation and permits later node creation', () => {
		const network = batchFixture();
		network.edit([
			{ type: 'reconnectSegment', id: 'run', options: { from: 'new', to: 'b' } },
			{ type: 'removeNode', id: 'a' },
			{ type: 'addNode', options: node('new') },
			{ type: 'replaceNode', id: 'new', options: { name: 'Raised', elevation: '4m' } },
			{ type: 'reconnectComponent', id: 'v', options: { ports: { inlet: 'b', outlet: 'new' } } },
		]);
		expect(network.getNode('a')).toBeUndefined(); expect(network.getNode('new').elevation.eq('4m')).toBe(true);
		expect(network.getComponent('v').ports.outlet).toBe('new');
	});
	it('rolls back final geometry errors and command failures without consuming IDs', () => {
		const network = batchFixture();
		unchanged(network, () => network.edit([
			{ type: 'addNode', options: node('x') },
			{ type: 'replaceComponent', id: 'v', options: { definition: valve('50mm') } },
		]), expect.objectContaining({ code: 'INVALID_GEOMETRY' }));
		expect(network.getNode('x')).toBeUndefined();
		unchanged(network, () => network.edit([{ type: 'addNode', options: node('x') }, { type: 'removeComponent', id: 'missing' }]), expect.objectContaining({ field: 'edits[1].id' }));
		unchanged(network, () => network.edit([{ type: 'removeNode', id: 'b' }]), expect.objectContaining({ field: 'edits[0].id' }));
		unchanged(network, () => network.edit([{ type: 'addNode', options: node('v') }]));
		unchanged(network, () => network.edit([{ type: 'reconnectSegment', id: 'run', options: { from: 'a', to: 'a' } }]));
		unchanged(network, () => network.edit([{ type: 'reconnectSegment', id: 'run', options: { from: 'x', to: 'b' } }]));
		network.edit([{ type: 'addNode', options: node('x') }]); expect(network.getNode('x')).toBeDefined();
	});
	it('supports additions, removals, splitting and exposure inside one ordered transaction', () => {
		const network = batchFixture();
		const segment = new PipeSegment({ id: 'extra', pipe: new Pipe('100mm', '5mm'), length: '10m' }); segment.addValve({ id: 'inline', valveType: 'gate' });
		network.edit([
			{ type: 'removeSegment', id: 'run' }, { type: 'removeComponent', id: 'v' },
			{ type: 'addSegment', options: { segment, from: 'a', to: 'b' } },
			{ type: 'addComponent', options: { id: 'v', name: 'Valve', definition: valve(), ports: { inlet: 'b', outlet: 'c' } } },
			{ type: 'splitSegment', id: 'extra', options: { upstreamLength: '5m', cut: { componentIndex: 1 }, node: node('tap'), downstream: { id: 'tail' } } },
			{ type: 'exposeComponent', segmentId: 'extra', componentId: 'inline', options: { upstreamLength: '2m', nodes: { upstream: node('before'), downstream: node('after') }, downstream: { id: 'middle' } } },
		]);
		expect(network.getPlacement('inline').kind).toBe('component');
		expect(network.getSegment('tail').segment.length.eq('5m')).toBe(true);
		expect(network.getSegment('middle').segment.length.eq('3m')).toBe(true);
		expect(network.getSegment('run')).toBeUndefined();
		const snapshot = network.toDefinition(); expect(network.edit([])).toBe(network); expect(network.toDefinition()).toBe(snapshot);
		network.edit([{ type: 'removeNode', id: 'b', options: { attachments: 'remove' } }]);
		expect(network.getComponent('v')).toBeUndefined(); expect(network.getSegment('tail')).toBeUndefined();
	});
	it('rejects malformed commands and array accessors without reading them', () => {
		const network = batchFixture(); let reads = 0;
		for (const edits of [null, {}, () => {}, [{ type: 'unknown' }], [{ type: 'removeNode', id: 'a', typo: true }], new Array(1)])
			unchanged(network, () => network.edit(edits));
		const getter = { get type() { reads++; return 'removeNode'; }, id: 'a' };
		unchanged(network, () => network.edit([getter]));
		unchanged(network, () => network.edit([Object.create(getter)]));
		const entries = []; Object.defineProperty(entries, 0, { get() { reads++; return getter; } });
		unchanged(network, () => network.edit(entries));
		unchanged(network, () => network.edit([{ type: 'replaceNode', id: 'a', options: { get name() { reads++; return 'N'; }, elevation: '0m' } }]));
		expect(reads).toBe(0);
	});
});
