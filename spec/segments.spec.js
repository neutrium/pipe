import { describe, expect, it } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { Pipe, PipeSegment, ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';
import { Valve } from '@neutrium/pipe/valves';
import { Port } from '@neutrium/pipe/connections';
import { TwoPortComponent } from '@neutrium/pipe/components';
import { SegmentBuilder } from '@neutrium/pipe/segments';
import { SegmentBuilder as RootSegmentBuilder, Elbow, Component } from '@neutrium/pipe';
import { Tee, Reducer } from '@neutrium/pipe/fittings';

const makePipe = () => new Pipe('100mm', '5mm');
const makeSegment = () => new PipeSegment({ pipe: makePipe(), length: '10m', connection: 'flanged' });
const loss = () => ({ name: 'Example', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] });

describe('Valve.fromPipe', () => {
	it('derives actual connections and preserves nominal designation without guessing valve bore', () => {
		const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
		const valve = Valve.fromPipe(pipe, { valveType: 'ball', connection: 'flanged', faceToFaceLength: '200mm' });
		expect(valve.ports.inlet.internalDiameter.eq(pipe.internalDiameter)).toBe(true);
		expect(valve.ports.inlet.outerDiameter.eq(pipe.outerDiameter)).toBe(true);
		expect(valve.ports.inlet.nominalSize).toEqual(pipe.nominalSize);
		expect(valve.ports.inlet.connection).toBe('flanged');
		expect(valve.ports.outlet).toBe(valve.ports.inlet);
		expect(valve.boreDiameter).toBeUndefined();
		expect(valve.faceToFaceLength.eq('0.2m')).toBe(true);
		expect(Object.isFrozen(pipe)).toBe(false);
	});

	it('passes custom and catalogue characteristics through the existing constructor', () => {
		const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
		const catalogue = Valve.fromPipe(pipe, { valveType: 'ball', catalogueKey: 'threeK/valve-ball' });
		expect(catalogue.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		const hydraulics = loss();
		const custom = Valve.fromPipe(pipe, { valveType: 'custom', boreDiameter: '80mm', hydraulics });
		hydraulics.loss.k = 9;
		expect(custom.hydraulics.loss.k).toBe(2);
		expect(custom.boreDiameter.eq('80mm')).toBe(true);
	});

	it('supports explicit nominal details and validates dimensions', () => {
		const valve = Valve.fromPipe(makePipe(), { valveType: 'ball', nominalSize: { system: 'NPS', value: 4 } });
		expect(valve.ports.inlet.nominalSize).toEqual({ system: 'NPS', value: 4 });
		expect(() => Valve.fromPipe(makePipe(), { valveType: 'ball', boreDiameter: '-1mm' }))
			.toThrow(expect.objectContaining({ field: 'boreDiameter' }));
		expect(() => Valve.fromPipe(null, { valveType: 'ball' })).toThrow(expect.objectContaining({ field: 'pipe' }));
	});

	it.each(['inlet', 'outlet'])('rejects conflicting explicit %s even when undefined', field => {
		expect(() => Valve.fromPipe(makePipe(), { valveType: 'ball', [field]: undefined }))
			.toThrow(expect.objectContaining({ code: 'INVALID_INPUT', field }));
	});

	it.each([undefined, null, [], 1])('rejects invalid options %s', options => {
		expect(() => Valve.fromPipe(makePipe(), options)).toThrow(expect.objectContaining({ field: 'options' }));
	});
});

describe('PipeSegment', () => {
	it('assembles ordered valves with shared pipe geometry and inherited connection details', () => {
		const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
		const segment = new PipeSegment({ pipe, length: '10m', connection: 'flanged' });
		const first = segment.addValve({ id: 'isolation', valveType: 'ball', catalogueKey: 'threeK/valve-ball' });
		const second = segment.addValve({ id: 'control', valveType: 'globe', boreDiameter: '80mm', faceToFaceLength: '200mm' });
		expect(segment.pipe).toBe(pipe);
		expect(segment.length.eq('10m')).toBe(true);
		expect(segment.ports.inlet.internalDiameter.eq(pipe.internalDiameter)).toBe(true);
		expect(segment.components).toEqual([first, second]);
		expect(first.definition.ports.inlet.connection).toBe('flanged');
		expect(first.definition.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(second.definition.boreDiameter.eq('80mm')).toBe(true);
		expect(second.definition.hydraulics).toBeUndefined();
		expect(first.definition.ports.inlet.nominalSize).toEqual(pipe.nominalSize);
	});

	it('permits explicit connection overrides and snapshots metadata', () => {
		const metadata = { tags: ['segment'] };
		const segment = new PipeSegment({ pipe: makePipe(), length: new Quantity('0m'), metadata });
		metadata.tags.push('changed');
		expect(segment.metadata.tags).toEqual(['segment']);
		const item = segment.addValve({ valveType: 'ball', connection: 'threaded', nominalSize: { system: 'NPS', value: 4 } });
		expect(item.definition.ports.inlet.connection).toBe('threaded');
		expect(item.definition.ports.inlet.nominalSize.value).toBe(4);
	});

	it('creates distinct placement handles while preserving shared custom definitions and methods', () => {
		class Strainer extends TwoPortComponent {
			model = 'S1';
			label() { return this.model; }
		}
		const segment = makeSegment();
		const definition = new Strainer({ kind: 'strainer', inlet: segment.ports.inlet });
		const first = segment.addComponent({ definition });
		const second = segment.addComponent({ definition });
		expect(first).not.toBe(second);
		expect(first.id).not.toBe(second.id);
		expect(first.definition).toBe(definition);
		expect(second.definition).toBe(definition);
		expect(first.definition.label()).toBe('S1');
		expect(Object.isFrozen(definition)).toBe(true);
	});

	it('returns immutable snapshots and placements while permitting later additions', () => {
		const segment = makeSegment();
		const empty = segment.components;
		const item = segment.addValve({ valveType: 'ball' });
		const snapshot = segment.components;
		expect(() => snapshot.push(item)).toThrow(TypeError);
		expect(() => { item.id = 'changed'; }).toThrow(TypeError);
		expect(() => { item.definition.valveType = 'changed'; }).toThrow(TypeError);
		for(const field of ['pipe', 'length', 'ports', 'components', 'metadata'])
			expect(() => { segment[field] = null; }).toThrow(TypeError);
		segment.addValve({ valveType: 'globe' });
		expect(empty).toHaveLength(0);
		expect(snapshot).toHaveLength(1);
		expect(segment.components).toHaveLength(2);
	});

	it('avoids explicit ID collisions and leaves the assembly unchanged on failure', () => {
		const segment = makeSegment();
		segment.addValve({ id: 'component-1', valveType: 'ball' });
		expect(segment.addValve({ valveType: 'ball' }).id).toMatch(/^[0-9a-f-]{36}$/);
		expect(() => segment.addValve({ id: 'component-1', valveType: 'ball' })).toThrow(expect.objectContaining({ field: 'id' }));
		expect(() => segment.addValve({ id: 'retry', valveType: 'ball', boreDiameter: 'bad' })).toThrow();
		expect(segment.components).toHaveLength(2);
		expect(segment.addValve({ id: 'retry', valveType: 'ball' }).id).toBe('retry');
	});

	it.each(['', ' ', null, 1])('rejects invalid placement ID %s', id => {
		const segment = makeSegment();
		expect(() => segment.addValve({ id, valveType: 'ball' })).toThrow(expect.objectContaining({ field: 'id' }));
		expect(segment.components).toHaveLength(0);
	});

	it.each([undefined, null, -1, '-1m', '1kg', new Quantity(Infinity, 'm')])('rejects invalid length %s without adopting the pipe', length => {
		const pipe = makePipe();
		expect(() => new PipeSegment({ pipe, length })).toThrow(expect.objectContaining({ field: 'length' }));
		expect(Object.isFrozen(pipe)).toBe(false);
	});

	it('rejects branches and mismatched bores instead of silently constructing an invalid series path', () => {
		const segment = makeSegment();
		const small = new Port({ internalDiameter: '50mm' });
		for(const definition of [
			new Tee({ run: segment.ports.inlet }),
			new Reducer({ inlet: segment.ports.inlet, outlet: small }),
			new Valve({ valveType: 'ball', inlet: small }),
		]) expect(() => segment.addComponent({ definition })).toThrow();
		expect(segment.components).toHaveLength(0);
	});

	it('validates structural components before freezing any input or reserving an ID', () => {
		const segment = makeSegment();
		const port = { internalDiameter: new Quantity('90mm') };
		const definition = { kind: 'custom', ports: { inlet: port, outlet: port }, data: new Map() };
		expect(() => segment.addComponent({ id: 'custom', definition })).toThrow(expect.objectContaining({ field: 'definition.data' }));
		expect(Object.isFrozen(port)).toBe(false);
		expect(Object.isFrozen(definition.ports)).toBe(false);
		definition.data = { valid: true };
		const placed = segment.addComponent({ id: 'custom', definition });
		expect(placed.definition).toBe(definition);
		expect(Object.isFrozen(definition.data)).toBe(true);
	});

	it('reports nested errors for invalid structural hydraulics', () => {
		const segment = makeSegment();
		const definition = { kind: 'custom', ports: segment.ports, hydraulics: { ...loss(), loss: { kind: 'fixedK', k: -1 } } };
		expect(() => segment.addComponent({ definition })).toThrow(expect.objectContaining({ field: 'definition.hydraulics.loss.k' }));
		expect(Object.isFrozen(definition)).toBe(false);
		expect(segment.components).toHaveLength(0);
	});
});

it('gives lightweight and convenience builders distinct names and stable restoration', () => {
	expect(RootSegmentBuilder).toBe(SegmentBuilder);
	const lean = new SegmentBuilder({ pipe: makePipe(), length: '1m' });
	const full = new PipeSegment({ pipe: makePipe(), length: '1m' });
	expect(lean.addValve).toBeUndefined();
	expect(full).toBeInstanceOf(SegmentBuilder);
	const restoredLean = SegmentBuilder.fromJSON(JSON.stringify(lean));
	const restoredFull = PipeSegment.fromJSON(JSON.stringify(full));
	expect(restoredLean.addValve).toBeUndefined();
	expect(restoredFull.addValve({ valveType: 'gate' }).definition).toBeInstanceOf(Valve);
	expect(restoredFull.addCatalogue('valve-globe', { method: 'twoK' }).definition).toBeInstanceOf(Valve);
});

describe('segment identity and integration', () => {
	const pipe = () => ASME_B36_10_Pipe.fromDN(100, 40);
	const segment = (length = '1m') => new PipeSegment({ name: 'Supply line', pipe: pipe(), length });
	const fixed = (k, extra = {}) => ({ name: 'Custom', loss: { kind: 'fixedK', k }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'], ...extra });
	it('assigns global UUIDs and labels to segments and placements, with restorable identities', () => {
		const a = segment(), b = segment();
		const first = a.addElbow({ name: 'First bend', catalogueKey: 'threeK/elbow-90-flanged-r2' });
		const second = b.addValve({ name: 'Isolation', valveType: 'ball', catalogueKey: 'threeK/valve-ball' });
		expect(new Set([a.id, b.id, first.id, second.id]).size).toBe(4);
		for (const id of [a.id, b.id, first.id, second.id]) expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
		expect(first.name).toBe('First bend');
		expect(second.name).toBe('Isolation');
		expect(() => a.addElbow({ id: a.id })).toThrow();
		expect(() => a.addElbow({ name: '' })).toThrow();
	});
	it('retains inferred 3K nominal dimensions for raw definitions without mutating them', () => {
		const s = segment();
		const data = { kind: 'custom', ports: s.ports, hydraulics: { ...fixed(1), loss: { kind: 'threeK', k1: 300, kInfinity: .017, kD: 3.5, diameterUnit: 'in' } } };
		const installed = s.addComponent({ name: 'Custom valve', definition: data });
		expect(installed.definition.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(data.hydraulics.nominalDiameter).toBeUndefined();
		data.hydraulics.loss.k1 = 999;
		expect(installed.definition.hydraulics.loss.k1).toBe(300);
	});
	it('round trips all component geometry, reference quantities and provenance offline', () => {
		const s = segment('0m');
		s.addElbow({ name: 'Bend', catalogueKey: 'threeK/elbow-45-threaded-r1' });
		s.addValve({ name: 'Isolation', valveType: 'ball', catalogueKey: 'threeK/valve-ball', faceToFaceLength: '200mm', metadata: { serial: 123n, optional: undefined } });
		const original = s.toDefinition();
		s.addValve({ name: 'Later addition', valveType: 'gate' });
		expect(original.components.length).toBe(2);
		expect(Object.isFrozen(original.components)).toBe(true);
		const restored = PipeSegment.fromJSON(JSON.stringify(PipeSegment.fromDefinition(original)));
		expect(restored.id).toBe(s.id);
		expect(restored.components.map(v => v.id)).toEqual(original.components.map(v => v.id));
		expect(restored.components[1].definition.faceToFaceLength.eq('200mm')).toBe(true);
		expect(restored.components[1].definition.metadata.serial).toBe(123n);
		expect(restored.components[0].definition.hydraulics.source).toEqual(original.components[0].definition.hydraulics.source);
		expect(restored.components[0].definition.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(PipeSegment.fromDefinition(s).components.length).toBe(3);
		expect(() => PipeSegment.fromJSON({ ...s.toJSON(), schemaVersion: 99 })).toThrow();
		expect(() => PipeSegment.fromDefinition({ ...original, components: [...original.components, original.components[0]] })).toThrow();
		expect(() => PipeSegment.fromDefinition({ ...original, components: [{ ...original.components[0], id: undefined }] })).toThrow();
		expect(() => PipeSegment.fromDefinition({ ...original, components: [{ ...original.components[0], name: undefined }] })).toThrow();
		expect(() => PipeSegment.fromDefinition({ ...original, ports: { inlet: { ...original.ports.inlet, outerDiameter: new Quantity('200mm') }, outlet: original.ports.outlet } })).toThrow();
	});
	it('does not silently drop unsupported metadata or accept malformed serialized records', () => {
		const cycle = {}; cycle.self = cycle;
		const s = new PipeSegment({ pipe: pipe(), length: '1m', metadata: cycle });
		expect(() => s.toJSON()).toThrow();
		expect(() => PipeSegment.fromJSON({ schemaVersion: 1, kind: 'pipeSegment', data: { type: 'record', entries: [['id', 'a'], ['id', 'b']] } })).toThrow();
	});
	it('derives elbow ports and angle with the same convenience as valves', () => {
		const elbow = Elbow.fromPipe(pipe(), { catalogueKey: 'threeK/elbow-45-threaded-r1', connection: 'threaded' });
		expect(elbow.angle).toBe(45);
		expect(elbow.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(() => Elbow.fromPipe(pipe(), { port: new Port({ internalDiameter: '2mm' }) })).toThrow();
	});
});
