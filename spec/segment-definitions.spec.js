import { describe, it, expect } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { Pipe, PipeSegment, Port, PipeNetwork } from '@neutrium/pipe';
import { normalizePipeSegmentDefinition } from '@neutrium/pipe/segments';
const segment = (extra = {}) => new PipeSegment({ pipe: new Pipe('100mm', '5mm'), length: '10m', ...extra });

describe('structural segment normalisation', () => {
	it('reuses only trusted snapshots and never caches the appendable builder', () => {
		const run = segment();
		const first = normalizePipeSegmentDefinition(run);
		expect(normalizePipeSegmentDefinition(first)).toBe(first);
		const ownSnapshot = run.toDefinition();
		expect(normalizePipeSegmentDefinition(ownSnapshot)).toBe(ownSnapshot);
		run.addElbow({ catalogueKey: 'twoK/elbow-90-r1.5' });
		expect(first.components).toHaveLength(0);
		expect(normalizePipeSegmentDefinition(run).components).toHaveLength(1);
		const restored = PipeSegment.fromDefinition(first);
		restored.addElbow();
		expect(first.components).toHaveLength(0);
		expect(restored.components).toHaveLength(1);
	});
	it('validates and detaches even shallow-frozen caller input and normalises raw 3K data', () => {
		const original = segment().toDefinition();
		const definition = { kind: 'custom', ports: original.ports, hydraulics: {
			name: 'Test valve', loss: { kind: 'threeK', k1: 300, kInfinity: .017, kD: 3.5, diameterUnit: 'in' },
			referencePort: 'inlet', flowPath: ['inlet', 'outlet'], nominalDiameter: new Quantity('4in'),
		} };
		const metadata = { tags: ['original'] };
		const input = Object.freeze({ ...original, metadata, components: [{ id: 'v1', name: 'Valve', orientation: 'forward', definition }] });
		const result = normalizePipeSegmentDefinition(input);
		expect(result).not.toBe(input);
		expect(Object.isFrozen(definition)).toBe(false);
		expect(Object.isFrozen(metadata.tags)).toBe(false);
		definition.hydraulics.loss.k1 = 999;
		metadata.tags.push('changed');
		expect(result.components[0].definition.hydraulics.loss.k1).toBe(300);
		expect(result.metadata.tags).toEqual(['original']);
		expect(Object.isFrozen(result.components[0].definition.hydraulics)).toBe(true);
		expect(() => normalizePipeSegmentDefinition(Object.freeze({ ...input, length: new Quantity('-1m') }))).toThrow();
		expect(() => normalizePipeSegmentDefinition({ ...input, components: [...input.components, input.components[0]] })).toThrow();
		expect(() => normalizePipeSegmentDefinition({ ...input, ports: { ...input.ports, outlet: new Port({ internalDiameter: '40mm' }) } })).toThrow();
	});
	it('retains stored characteristics without catalogue lookup', () => {
		const run = segment();
		const item = run.addValve({ valveType: 'custom', hydraulics: {
			name: 'Custom', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'],
		} });
		const input = { ...run.toDefinition(), components: [{ ...item, definition: { ...item.definition,
			hydraulics: { ...item.definition.hydraulics, catalogueKey: 'external/offline-only' } } }] };
		const result = normalizePipeSegmentDefinition(input);
		expect(result.components[0].definition.hydraulics.catalogueKey).toBe('external/offline-only');
		expect(PipeSegment.fromDefinition(result).components[0].id).toBe(item.id);
	});
});

describe('segment roughness default', () => {
	it('preserves units, zero and missing values through snapshots and JSON', () => {
		for (const roughness of [undefined, '0mm', '0.045mm', new Quantity('0.0002ft')]) {
			const run = segment({ roughness });
			for (const value of [run, run.toDefinition(), PipeSegment.fromDefinition(run), PipeSegment.fromJSON(JSON.stringify(run))]) {
				if (roughness === undefined) expect(value.roughness).toBeUndefined();
				else expect(value.roughness.eq(roughness)).toBe(true);
			}
			expect(() => { run.roughness = new Quantity('1mm'); }).toThrow();
		}
		const old = segment().toJSON();
		const data = { ...old.data, entries: old.data.entries.filter(([key]) => key !== 'roughness') };
		expect(PipeSegment.fromJSON({ ...old, data }).roughness).toBeUndefined();
	});
	it.each(['-1mm', '1kg', '90mm', '91mm', 0, null, new Quantity(Infinity, 'm')])('rejects invalid roughness %s without adopting the pipe', roughness => {
		const pipe = new Pipe('100mm', '5mm');
		expect(() => segment({ pipe, roughness })).toThrow(expect.objectContaining({ field: 'roughness' }));
		expect(Object.isFrozen(pipe)).toBe(false);
		expect(() => normalizePipeSegmentDefinition({ ...segment().toDefinition(), roughness })).toThrow();
	});
});

describe('snapshot input validation', () => {
	const pipe = new Pipe('100mm', '5mm');
	const port = Port.fromPipe(pipe);
	const ports = Object.freeze({ inlet: port, outlet: port });
	const run = () => new PipeSegment({ pipe, length: '1m' });
	const json = data => ({ schemaVersion: 1, kind: 'pipeSegment', data });
	function accessorArray(value) {
		let reads = 0;
		const array = [];
		Object.defineProperty(array, '0', { enumerable: true, get() { reads++; return value; } });
		return { array, reads: () => reads };
	}
	it.each(['array', 'record'])('rejects cyclic %s tags through both public decoders', type => {
		const data = type === 'array' ? { type, values: [] } : { type, entries: [] };
		if (type === 'array') data.values.push(data); else data.entries.push(['self', data]);
		expect(() => PipeSegment.fromJSON(json(data))).toThrow(expect.objectContaining({ code: 'INVALID_INPUT', field: 'segment' }));
		expect(() => PipeNetwork.fromJSON({ ...json(data), kind: 'pipeNetwork' })).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
	});
	it('rejects indexed getters during encoding without invoking them', () => {
		const extra = accessorArray(42);
		const segment = run();
		segment.addComponent({ definition: { kind: 'custom', ports, extra: extra.array } });
		expect(() => segment.toDefinition()).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
		expect(() => JSON.stringify(segment)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
		expect(extra.reads()).toBe(0);
	});
	it('rejects getters in encoded values and record entry tuples without invoking them', () => {
		const values = accessorArray(null);
		const entries = accessorArray(['key', null]);
		const tuple = accessorArray('key'); tuple.array[1] = null;
		for (const data of [{ type: 'array', values: values.array }, { type: 'record', entries: entries.array }, { type: 'record', entries: [tuple.array] }])
			expect(() => PipeSegment.fromJSON(json(data))).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
		expect([values.reads(), entries.reads(), tuple.reads()]).toEqual([0, 0, 0]);
	});
	it('rejects excessive nesting and malformed quantity tags as structured errors', () => {
		let nested = null;
		for (let i = 0; i < 300; i++) nested = { type: 'array', values: [nested] };
		expect(() => PipeSegment.fromJSON(json(nested))).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
		expect(() => PipeSegment.fromJSON(json({ type: 'quantity', scalar: '1', units: 'not-a-unit' }))).toThrow(expect.objectContaining({ code: 'INVALID_INPUT', cause: expect.any(Error) }));
	});
	it('allows shared acyclic data and preserves numeric array contents', () => {
		const shared = { values: [1, undefined, 3] };
		const segment = run();
		segment.addComponent({ definition: { kind: 'custom', ports, a: shared, b: shared } });
		const restored = PipeSegment.fromJSON(JSON.stringify(segment));
		expect(restored.components[0].definition.a.values).toEqual([1, undefined, 3]);
		expect(restored.components[0].definition.a).toEqual(restored.components[0].definition.b);
	});
});
