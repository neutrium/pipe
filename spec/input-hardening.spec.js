import { expectUnchangedAssembly as unchanged } from './helpers/unchanged-assembly.js';
import { createComponentFromCatalogue, createPipeFromCatalogue } from '@neutrium/pipe/catalogues';
import { describe, it, expect, vi } from 'vitest';
import { Pipe, PipeSegment, PipeNetwork, Component, TwoPortComponent, PipeComponent, Valve, Elbow, Tee, Reducer, Pump, Port,
	normalizePipeSegmentDefinition, normalizePipeNetworkDefinition } from '@neutrium/pipe';
import { SegmentBuilder as LeanSegment } from '@neutrium/pipe/segments';
import { AssemblyIndex } from '../dist/network/validation.js';

const pipe = new Pipe('100mm', '5mm');
const port = Port.fromPipe(pipe);
const smallPort = new Port({ internalDiameter: '50mm' });
const valve = type => Valve.fromPipe(pipe, { valveType: type });
const node = id => ({ id, name: id, elevation: '0m' });

function run(Builder = PipeSegment)
{
	const segment = new Builder({ id: 'run', pipe, length: '10m' });
	segment.addComponent({ id: 'inline', definition: valve('gate') });
	return segment;
}

function network()
{
	const assembly = new PipeNetwork({ id: 'network' });
	for (const id of ['a', 'b', 'c']) assembly.addNode(node(id));
	assembly.addSegment({ segment: run(), from: 'a', to: 'b' });
	assembly.addComponent({ id: 'v', name: 'Valve', definition: valve('gate'), ports: { inlet: 'b', outlet: 'c' } });
	return assembly;
}

describe('structural assembly input boundaries', () => {
	it.each([
		['segment', () => run().toDefinition(), normalizePipeSegmentDefinition, PipeSegment.fromDefinition],
		['network', () => network().toDefinition(), normalizePipeNetworkDefinition, PipeNetwork.fromDefinition],
	])('rejects unknown fields and accessor-backed %s data before invoking them', (kind, fixture, normalize, restore) => {
		for (const method of [normalize, restore])
		{
			expect(() => method({ ...fixture(), roughnes: '0.1mm' })).toThrow(expect.objectContaining({ field: `${kind}.roughnes`, code: 'INVALID_INPUT' }));

			for (const key of Object.keys(fixture()))
			{
				let reads = 0;
				const input = { ...fixture() };
				Object.defineProperty(input, key, { enumerable: true, get() { reads++; return fixture()[key]; } });
				expect(() => method(input)).toThrow(expect.objectContaining({ field: `${kind}.${key}` }));
				expect(reads).toBe(0);
			}

			let calls = 0;
			const input = Object.create({ get id() { calls++; return 'inherited'; } });
			Object.assign(input, Object.fromEntries(Object.entries(fixture()).filter(([key]) => key !== 'id')));
			expect(() => method(input)).toThrow(); expect(calls).toBe(0);
		}
	});
	it.each(['nodes', 'placements', 'components'])('does not call a %s iterator or indexed getter, or import sparse arrays', key => {
		const source = key === 'components' ? run().toDefinition() : network().toDefinition();
		const normalize = key === 'components' ? normalizePipeSegmentDefinition : normalizePipeNetworkDefinition;
		let calls = 0;
		const custom = [...source[key]];
		custom[Symbol.iterator] = function* () { calls++; };
		expect(() => normalize({ ...source, [key]: custom })).toThrow();
		const getters = [...source[key]];
		Object.defineProperty(getters, 0, { enumerable: true, get() { calls++; return source[key][0]; } });
		expect(() => normalize({ ...source, [key]: getters })).toThrow();
		const sparse = new Array(1);
		const prototype = Object.create(Array.prototype, { 0: { get() { calls++; return source[key][0]; } } });
		Object.setPrototypeOf(sparse, prototype);
		expect(() => normalize({ ...source, [key]: sparse })).toThrow();
		expect(calls).toBe(0);
		const inheritedIterator = [...source[key]];
		Object.setPrototypeOf(inheritedIterator, Object.create(Array.prototype, { [Symbol.iterator]: { value: function* () { calls++; } } }));
		expect(normalize({ ...source, [key]: inheritedIterator })[key]).toHaveLength(source[key].length);
		expect(calls).toBe(0);
	});
	it('rejects node and placement identity accessors, including custom object tags', () => {
		const assembly = network().toDefinition(); let reads = 0;

		for (const collection of ['nodes', 'placements'])
		{
			for (const field of ['id', 'name', ...(collection === 'placements' ? ['kind'] : [])])
			{
				const input = { ...assembly[collection][0] };
				Object.defineProperty(input, field, { enumerable: true, get() { reads++; return assembly[collection][0][field]; } });
				expect(() => normalizePipeNetworkDefinition({ ...assembly, [collection]: [input] })).toThrow();
			}
		}

		const tag = { get [Symbol.toStringTag]() { reads++; return 'Object'; } };
		expect(() => normalizePipeNetworkDefinition(Object.assign(Object.create(tag), assembly))).toThrow();
		expect(() => normalizePipeSegmentDefinition({ ...run().toDefinition(), metadata: tag })).toThrow();
		const instance = network();
		unchanged(instance, () => instance.reconnectSegment('run', { from: { get id() { reads++; return 'a'; } }, to: 'b' }));
		expect(reads).toBe(0);
	});
	it('rejects hidden inline placement fields before snapshot encoding can discard them', () => {
		const snapshot = run().toDefinition();
		for (const key of ['definition', 'selection', 'typo']) {
			const placement = { ...snapshot.components[0] };
			Object.defineProperty(placement, key, { enumerable: false, value: key === 'definition' ? valve('globe') : undefined });
			expect(() => normalizePipeSegmentDefinition({ ...snapshot, components: [placement] })).toThrow(expect.objectContaining({ field: `components[0].${key}` }));
		}
	});
	it('accepts library builders, plain records, restored data and normal subclasses without invoking overridden snapshot methods', () => {
		let calls = 0;
		class CustomSegment extends PipeSegment
		{
			toDefinition()
			{
				calls++;
				throw new Error('caller method');
			}
		}

		class CustomNetwork extends PipeNetwork
		{
			toDefinition()
			{
				calls++;
				throw new Error('caller method');
			}
		}

		for (const Builder of [PipeSegment, LeanSegment, CustomSegment])
		{
			const builder = run(Builder);
			const snapshot = normalizePipeSegmentDefinition(builder);
			expect(snapshot.components[0].id).toBe('inline');
			builder.removeComponent('inline');
			expect(snapshot.components).toHaveLength(1);
			expect(normalizePipeSegmentDefinition(builder).components).toHaveLength(0);
			expect(normalizePipeSegmentDefinition(Object.assign(Object.create(null), snapshot)).id).toBe('run');
			expect(PipeSegment.fromJSON(JSON.stringify(PipeSegment.fromDefinition(snapshot))).components).toHaveLength(1);
		}

		const builder = new CustomNetwork(); builder.addNode(node('a'));
		expect(normalizePipeNetworkDefinition(builder).nodes).toHaveLength(1);
		builder.addNode(node('b'));
		expect(normalizePipeNetworkDefinition(builder).nodes).toHaveLength(2);
		expect(calls).toBe(0);
	});
});

const constructors = [
	['Component', options => new Component(options), { kind: 'custom', ports: { inlet: port } }, 'kind'],
	['TwoPortComponent', options => new TwoPortComponent(options), { kind: 'custom', inlet: port }, 'inlet'],
	['PipeComponent', options => new PipeComponent(pipe, options), {}, 'connection'],
	['Valve', options => new Valve(options), { valveType: 'gate', inlet: port }, 'valveType'],
	['Valve.fromPipe', options => Valve.fromPipe(pipe, options), { valveType: 'gate' }, 'valveType'],
	['Elbow', options => new Elbow(options), { port }, 'angle'],
	['Elbow.fromPipe', options => Elbow.fromPipe(pipe, options), {}, 'angle'],
	['Tee', options => new Tee(options), { run: port }, 'run'],
	['Reducer', options => new Reducer(options), { inlet: port, outlet: smallPort }, 'style'],
	['Pump', options => new Pump(options), { inlet: port, curve: { definition: { kind: 'polynomial', coefficients: [10, -1], domain: [0, 1] }, flowScale: '1m^3/s', headScale: '1m' } }, 'curve'],
];
describe.each(constructors)('strict %s options', (name, create, valid, field) => {
	it('accepts ordinary data and rejects unknown, inherited, non-enumerable and accessor options', () => {
		expect(create({ ...valid })).toBeDefined();
		expect(() => create({ ...valid, typo: true })).toThrow(expect.objectContaining({ code: 'INVALID_INPUT', field: 'typo' }));
		let calls = 0;
		const getter = { ...valid };
		Object.defineProperty(getter, field, { enumerable: true, get() { calls++; return valid[field]; } });
		expect(() => create(getter)).toThrow(expect.objectContaining({ field }));
		const inherited = Object.assign(Object.create(Object.defineProperty({}, field, Object.getOwnPropertyDescriptor(getter, field))),
			Object.fromEntries(Object.entries(valid).filter(([key]) => key !== field)));
		expect(() => create(inherited)).toThrow(expect.objectContaining({ field }));
		const hidden = { ...valid };
		Object.defineProperty(hidden, field, { enumerable: false, value: valid[field] });
		expect(() => create(hidden)).toThrow(expect.objectContaining({ field }));
		expect(calls).toBe(0);
	});
});

describe('non-enumerable options cannot be silently dropped', () => {
	it('rejects hidden replacement definitions and selection clearing without changing state', () => {
		for (const assembly of [run(), network()]) {
			const id = assembly instanceof PipeNetwork ? 'v' : 'inline';
			for (const [key, value] of [['definition', valve('globe')], ['selection', undefined]]) {
				const options = { definition: valve('globe') };
				Object.defineProperty(options, key, { enumerable: false, value });
				unchanged(assembly, () => assembly.replaceComponent(id, options), expect.objectContaining({ code: 'INVALID_INPUT', field: expect.stringContaining(key) }));
			}
			expect(assembly.getComponent(id).definition.valveType).toBe('gate');
			expect(assembly.replaceComponent(id, { definition: valve('globe') }).definition.valveType).toBe('globe');
		}
	});
	it('preserves custom class fields and structural equipment data through network normalization', () => {
		class Filter extends TwoPortComponent {
			constructor() { super({ kind: 'filter', inlet: port }); this.mesh = { grade: 100 }; }
		}
		const assembly = network();
		const filter = new Filter();
		assembly.replaceComponent('v', { definition: filter });
		expect(assembly.getComponent('v').definition.mesh.grade).toBe(100);
		expect(PipeNetwork.fromJSON(JSON.stringify(assembly)).getComponent('v').definition.mesh.grade).toBe(100);
		expect(filter.mesh.grade).toBe(100);
	});
});

describe('incremental private batch indexes', () => {
	it('handles replacements after removals/refinements, preserves order, and frees nested IDs', () => {
		const assembly = network();
		const replacement = run(); replacement.removeComponent('inline'); replacement.addValve({ id: 'new-inline', valveType: 'globe' });
		assembly.edit([
			{ type: 'replaceSegment', id: 'run', segment: replacement },
			{ type: 'replaceComponent', id: 'new-inline', options: { definition: valve('gate') } },
			{ type: 'addNode', options: node('inline') },
			{ type: 'removeComponent', id: 'new-inline' },
			{ type: 'splitSegment', id: 'run', options: { upstreamLength: '4m', cut: { componentIndex: 0 }, node: node('tap'), downstream: { id: 'tail' } } },
			{ type: 'replaceNode', id: 'tap', options: { name: 'Raised tap', elevation: '2m' } },
			{ type: 'reconnectSegment', id: 'tail', options: { from: 'tap', to: 'inline' } },
			{ type: 'removeComponent', id: 'v' },
			{ type: 'addComponent', options: { id: 'new-inline', name: 'Reused', definition: valve('gate'), ports: { inlet: 'inline', outlet: 'c' } } },
			{ type: 'replaceComponent', id: 'new-inline', options: { definition: valve('globe') } },
		]);
		expect(assembly.placements.map(p => p.id)).toEqual(['run', 'tail', 'new-inline']);
		expect(assembly.getNode('tap').elevation.eq('2m')).toBe(true);
		expect(assembly.getSegment('tail').ports.outlet).toBe('inline');
		expect(assembly.getComponent('inline')).toBeUndefined();
		expect(assembly.getComponent('new-inline').definition.valveType).toBe('globe');
		expect(PipeNetwork.fromJSON(JSON.stringify(assembly)).toJSON()).toEqual(assembly.toJSON());
	});
	it('rolls back nested ID collisions even after earlier valid draft replacements', () => {
		const assembly = network(), conflict = run(); conflict.removeComponent('inline'); conflict.addValve({ id: 'v', valveType: 'gate' });
		unchanged(assembly, () => assembly.edit([
			{ type: 'replaceNode', id: 'a', options: { name: 'Changed', elevation: '4m' } },
			{ type: 'replaceSegment', id: 'run', segment: conflict },
			{ type: 'removeComponent', id: 'v' },
		]), expect.objectContaining({ field: 'edits[1].id' }));
		expect(assembly.getComponent('inline').id).toBe('inline');
		unchanged(assembly, () => assembly.edit([
			{ type: 'removeNode', id: 'b', options: { attachments: 'remove' } },
			{ type: 'replaceNode', id: 'c', options: { name: 'Changed', elevation: '2m' } },
			{ type: 'addNode', options: node('a') },
		]));
	});
	it('keeps replacement batch indexing proportional to the assembly plus edited placements', () => {
		const assembly = new PipeNetwork(); const count = 100, edits = [];

		for (let i = 0; i <= count; i++)
		{
			assembly.addNode(node('n' + i));
		}

		for (let i = 0; i < count; i++)
		{
			assembly.addComponent({ id: 'v' + i, name: 'Valve', definition: valve('gate'), ports: { inlet: 'n' + i, outlet: 'n' + (i + 1) } });
		}

		for (let i = 0; i < count; i++)
		{
			edits.push({ type: 'replaceNode', id: 'n' + i, options: { name: 'Updated', elevation: '1m' } });
			edits.push({ type: 'replaceComponent', id: 'v' + i, options: { definition: valve('globe') } });
		}
		const nodes = vi.spyOn(AssemblyIndex.prototype, 'addNode'), placements = vi.spyOn(AssemblyIndex.prototype, 'addPlacement');

		try
		{
			assembly.edit(edits);
			// Initial draft + final validation + individual changed placements.
			// A per-command rebuild would require tens of thousands of visits.
			expect(nodes.mock.calls.length).toBeLessThanOrEqual(3 * (count + 1));
			expect(placements.mock.calls.length).toBeLessThanOrEqual(4 * count);
		}
		finally
		{
			nodes.mockRestore(); placements.mockRestore();
		}

		expect(assembly.getComponent('v99').definition.valveType).toBe('globe');
		expect(assembly.getNode('n99').elevation.eq('1m')).toBe(true);
	});
});

describe('catalogue option boundaries', () => {
	const run = () => new PipeSegment({ pipe, length: '1m' });
	it('rejects ignored component dimensions and misplaced keys on both APIs', () => {
		const segment = run();
		for (const [key, value] of [['boreDiameter', '70mm'], ['catalogueKey', 'twoK/valve-globe'], ['methd', 'twoK']]) {
			const options = { method: 'twoK', [key]: value };
			expect(() => createComponentFromCatalogue('valve-globe', { ...options, pipe })).toThrow(expect.objectContaining({ field: key, code: 'INVALID_INPUT' }));
			expect(() => segment.addCatalogue('valve-globe', options)).toThrow(expect.objectContaining({ field: key, code: 'INVALID_INPUT' }));
		}
		expect(() => segment.addCatalogue('valve-globe', { method: 'twoK', pipe })).toThrow(expect.objectContaining({ field: 'pipe' }));
		expect(segment.components).toHaveLength(0);
	});
	it('rejects pipe selectors belonging to a different method and unknown segment options', () => {
		const options = { method: 'ASME_B36_10_Pipe', schedule: 40, pressureRating: '10' };
		expect(() => createPipeFromCatalogue('100mm', options)).toThrow(expect.objectContaining({ field: 'pressureRating' }));
		expect(() => PipeSegment.fromCatalogue('100mm', { ...options, length: '1m' })).toThrow(expect.objectContaining({ field: 'pressureRating' }));
		expect(() => PipeSegment.fromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40, length: '1m', pipe })).toThrow(expect.objectContaining({ field: 'pipe' }));
	});
	it('rejects option getters without executing them', () => {
		let reads = 0;
		const options = { get method() { reads++; return 'ASME_B36_10_Pipe'; }, schedule: 40 };
		expect(() => createPipeFromCatalogue('100mm', options)).toThrow(expect.objectContaining({ field: 'method' }));
		expect(() => PipeSegment.fromCatalogue('100mm', options)).toThrow(expect.objectContaining({ field: 'method' }));
		expect(reads).toBe(0);
	});
});
