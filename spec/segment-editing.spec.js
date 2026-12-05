import { expectUnchangedAssembly as atomic } from './helpers/unchanged-assembly.js';
import { describe, it, expect } from 'vitest';
import { Pipe, PipeSegment, PipeNetwork, Port, Valve, normalizePipeSegmentDefinition } from '@neutrium/pipe';
import { SegmentBuilder as LeanSegment } from '@neutrium/pipe/segments';

const pipe = new Pipe('100mm', '5mm');
const definition = (details = {}) => new Valve({ valveType: 'gate', inlet: new Port({ internalDiameter: '90mm', ...details }) });
const run = (options = {}, Builder = PipeSegment) => new Builder({ id: 'run', pipe, length: '10m', ...options });
const node = id => ({ id, name: id, elevation: '0m' });

describe('shared physical connection checks', () => {
	it.each([
		['internalDiameter', { internalDiameter: '80mm' }],
		['outerDiameter', { outerDiameter: '110mm' }],
		['connection', { connection: 'threaded' }],
	])('rejects incompatible %s inline, in snapshots, and in networks', (field, details) => {
		const segment = run({ connection: 'flanged' });
		const bad = definition(details);
		atomic(segment, () => segment.addComponent({ id: 'bad', definition: bad }), expect.objectContaining({ field: `definition.ports.inlet.${field}`, code: 'INVALID_GEOMETRY' }));
		expect(() => normalizePipeSegmentDefinition({ ...segment.toDefinition(), components: [{ id: 'bad', name: 'Bad', orientation: 'forward', definition: bad }] })).toThrow(expect.objectContaining({ field: `definition.ports.inlet.${field}` }));
		const network = new PipeNetwork();
		network.addNode({ ...node('a'), port: segment.ports.inlet }); network.addNode(node('b'));
		atomic(network, () => network.addComponent({ id: 'bad', name: 'Bad', definition: bad, ports: { inlet: 'a', outlet: 'b' } }), expect.objectContaining({ field: `ports.inlet.${field}`, code: 'INVALID_GEOMETRY' }));
		expect(segment.addComponent({ id: 'bad', definition: definition() }).id).toBe('bad');
	});
	it('compares equivalent units, checks both ends and permits unspecified optional details', () => {
		const segment = run({ connection: 'flanged' });
		const equal = definition({ internalDiameter: '.09m', outerDiameter: '.1m', connection: 'flanged' });
		segment.addComponent({ definition: equal });
		segment.addComponent({ definition: definition() });
		const outlet = definition({ connection: 'threaded' }).ports.outlet;
		atomic(segment, () => segment.addComponent({ definition: { kind: 'custom', ports: { inlet: equal.ports.inlet, outlet } } }), expect.objectContaining({ field: 'definition.ports.outlet.connection' }));
		expect(PipeSegment.fromJSON(JSON.stringify(segment)).components).toHaveLength(2);
	});
});

describe.each([PipeSegment, LeanSegment])('standalone segment editing (%#)', Builder => {
	it('inserts, looks up, moves, replaces and removes while preserving old snapshots', () => {
		const segment = run({}, Builder), shared = definition();
		const a = segment.addComponent({ id: 'a', name: 'First', orientation: 'reverse', selection: { flowPath: ['outlet', 'inlet'] }, definition: shared });
		const b = segment.addComponent({ id: 'b', definition: shared });
		const before = segment.toDefinition(), view = segment.components;
		expect(segment.toDefinition()).toBe(before); expect(segment.components).toBe(view);
		expect(Object.isFrozen(view)).toBe(true); expect(segment.getComponent('a')).toBe(a);
		const c = segment.insertComponent(1, { id: 'c', definition: shared });
		expect(segment.components.map(c => c.id)).toEqual(['a', 'c', 'b']);
		expect(segment.moveComponent('a', 2)).toBe(a);
		expect(segment.components).toEqual([c, b, a]);
		const moved = segment.toDefinition(), movedView = segment.components;
		segment.moveComponent('a', 2);
		expect(segment.toDefinition()).toBe(moved); expect(segment.components).toBe(movedView);
		const replacement = segment.replaceComponent('a', { definition: Valve.fromPipe(pipe, { valveType: 'globe' }) });
		expect(replacement).toMatchObject({ id: 'a', name: 'First', orientation: 'reverse', selection: { flowPath: ['outlet', 'inlet'] } });
		expect(segment.components[2]).toBe(replacement); expect(segment.getComponent('a')).toBe(replacement);
		expect(segment.replaceComponent('a', { definition: shared, selection: undefined, orientation: 'forward' }).selection).toBeUndefined();
		expect(segment.removeComponent('b')).toBe(b); expect(segment.getComponent('b')).toBeUndefined();
		expect(segment.addComponent({ id: 'b', definition: shared }).id).toBe('b');
		expect(view).toEqual([a, b]); expect(before.components.map(c => c.id)).toEqual(['a', 'b']);
		expect(before.components[0].definition.valveType).toBe('gate');
		const restored = Builder.fromJSON(JSON.stringify(segment));
		expect(restored.toJSON()).toEqual(segment.toJSON());
		expect(restored.getComponent('a')).toBe(restored.components[1]);
		restored.removeComponent('a'); expect(segment.getComponent('a')).toBeDefined();
		expect(segment.getComponent('missing')).toBeUndefined();
	});
	it('keeps state, indexes, views and snapshots after invalid edits', () => {
		const segment = run({}, Builder), shared = definition();
		const a = segment.addComponent({ id: 'a', definition: shared });

		for (const index of [-1, 2, 1.5, NaN, '0', Infinity])
		{
			atomic(segment, () => segment.insertComponent(index, { id: 'x', definition: shared }));
			atomic(segment, () => segment.moveComponent('a', index));
		}

		atomic(segment, () => segment.moveComponent('a', 1));
		atomic(segment, () => segment.insertComponent(0, { id: 'a', definition: shared }));
		atomic(segment, () => segment.replaceComponent('a', { definition: definition({ internalDiameter: '50mm' }) }));

		for (const id of ['missing', 'run', null])
		{
			atomic(segment, () => segment.removeComponent(id));
			atomic(segment, () => segment.replaceComponent(id, { definition: shared }));
			atomic(segment, () => segment.moveComponent(id, 0));
		}

		expect(segment.getComponent('a')).toBe(a);
		expect(segment.insertComponent(0, { id: 'x', definition: shared }).id).toBe('x');
	});
});

describe('strict segment options', () => {
	const operations = [
		(s, options) => new PipeSegment({ pipe, length: '1m', ...options }),
		(s, options) => s.addComponent({ definition: definition(), ...options }),
		(s, options) => s.insertComponent(0, { definition: definition(), ...options }),
		(s, options) => s.replaceComponent('a', { definition: definition(), ...options }),
		(s, options) => s.addValve({ valveType: 'gate', ...options }),
		(s, options) => s.addElbow(options),
		(s, options) => s.addCatalogue('fixedK/elbow-45-r1', options),
		(s, options) => PipeSegment.fromDefinition(s.toDefinition(), options),
	];
	it.each(operations)('rejects misspelled fields before mutation (%#)', operation => {
		const segment = run(); segment.addComponent({ id: 'a', definition: definition() });
		atomic(segment, () => operation(segment, { misspelled: true }), expect.objectContaining({ code: 'INVALID_INPUT', field: 'misspelled' }));
	});
	it('rejects direct and inherited accessors without reading them', () => {
		const segment = run(); segment.addValve({ id: 'a', valveType: 'gate' }); let reads = 0;
		const getters = key => Object.defineProperty({}, key, { enumerable: true, get() { reads++; throw new Error('getter read'); } });

		for (const inherited of [false, true])
		{
			const options = key => inherited ? Object.create(getters(key)) : getters(key);
			atomic(segment, () => segment.addComponent(options('definition')));
			atomic(segment, () => segment.replaceComponent('a', options('definition')));
			atomic(segment, () => segment.addValve(options('valveType')));
			atomic(segment, () => segment.addElbow(options('angle')));
			atomic(segment, () => new PipeSegment(options('pipe')));
			atomic(segment, () => PipeSegment.fromJSON(options('data')));
		}

		expect(reads).toBe(0);
		atomic(segment, () => PipeSegment.fromJSON({ ...segment.toJSON(), typo: true }));
		atomic(segment, () => segment.addComponent({ definition: definition(), [Symbol('extra')]: true }));
		expect(new PipeSegment(Object.assign(Object.create(null), { pipe, length: '1m' })).length.eq('1m')).toBe(true);
	});
});

