import { encodeSegmentData } from '../dist/pipes/segment-data.js';
import { describe, expect, it } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { Quantity as NumberQuantity } from '@neutrium/quantity/number';
import { Curve } from '@neutrium/math';
import { Curve as DecimalCurve } from '@neutrium/math/decimal';
import { Pump, Port, Component, PipeNetwork, PipeSegment, Pipe, normalizePumpPerformance } from '@neutrium/pipe';
const port = () => new Port({ internalDiameter: '100mm' });
const curve = () => [{ flow: '0L/s', head: '20m' }, { flow: '10L/s', head: '10m' }];

describe('physical pump performance', () => {
	it('inverts sampled head with mixed units, endpoints and repeated calls', () => {
		const pump = new Pump({ inlet: port(), curve: curve() });
		expect(pump.flowAt('1500cm').eq('5L/s')).toBe(true);
		expect(pump.flowAt(new Quantity('20m')).eq('0L/s')).toBe(true);
		expect(pump.flowAt(new NumberQuantity('10m')).eq('10L/s')).toBe(true);
		expect(() => pump.flowAt('30m')).toThrow(expect.objectContaining({ field: 'head' }));
	});
	it('inverts scaled equations, power laws, pchip and fitted curves', () => {
		for (const definition of [
			{ kind: 'polynomial', coefficients: [40, 0, -2], domain: [0, 4] },
			{ kind: 'powerLaw', offset: 40, coefficient: -2, exponent: 2, domain: [0, 4] },
			{ kind: 'interpolation', method: 'pchip', points: [[0, 40], [2, 32], [4, 8]] },
			{ kind: 'fit', model: 'polynomial', degree: 2, points: [[0, 40], [2, 32], [4, 8]] },
		]) {
			const pump = new Pump({ inlet: port(), curve: { definition, flowScale: '10m3/h', headScale: '2m' } });
			expect(pump.flowAt('64m').to('m3/h').scalar.toNumber()).toBeCloseTo(20, 10);
		}
	});
	it('rejects ambiguous flows, including internal polynomial turning points and flat curves', () => {
		for (const definition of [
			{ kind: 'polynomial', coefficients: [4, -4, 1], domain: [0, 4] },
			{ kind: 'interpolation', method: 'linear', points: [[0, 4], [2, 0], [4, 4]] },
			{ kind: 'polynomial', coefficients: [1], domain: [0, 4] },
		]) {
			const pump = new Pump({ inlet: port(), curve: { definition, flowScale: '1L/s', headScale: '1m' } });
			expect(() => pump.flowAt('1m')).toThrow(/multiple flows/);
		}
	});
	it('inverts piecewise curves without treating jumps as solutions', () => {
		const pump = new Pump({ inlet: port(), curve: {
			definition: { kind: 'piecewise', segments: [
				{ kind: 'polynomial', coefficients: [20, -1], domain: [0, 2] },
				{ kind: 'polynomial', coefficients: [10, -1], domain: [2, 4] },
			] }, flowScale: '1L/s', headScale: '1m',
		} });
		expect(pump.flowAt('7m').eq('3L/s')).toBe(true);
		expect(() => pump.flowAt('15m')).toThrow(/no flow/);
		expect(() => pump.flowAt('18m')).toThrow(/no flow/);
	});
	it('validates unit-bearing head inputs', () => {
		const pump = new Pump({ inlet: port(), curve: curve() });
		for (const head of [1, 'nonsense', '-1m', 'Infinity m'])
			expect(() => pump.flowAt(head)).toThrow(expect.objectContaining({ field: 'head', code: 'INVALID_INPUT' }));
		expect(() => pump.flowAt('1L/s')).toThrow(expect.objectContaining({ field: 'head', code: 'INVALID_DIMENSION' }));
	});

	it('reads head from unit-bearing flows and preserves decimal precision', () => {
		const pump = new Pump({ inlet: port(), curve: curve() });
		expect(pump.headAt('18m3/h').eq('15m')).toBe(true);
		expect(pump.headAt(new Quantity('5L/s')).eq('15m')).toBe(true);
		expect(pump.headAt(new NumberQuantity('0L/s')).eq('20m')).toBe(true);
		expect(() => pump.headAt('11L/s')).toThrow();
		const equation = new Pump({ inlet: port(), curve: {
			definition: { kind: 'polynomial', coefficients: ['0.10000000000000001', '.2'], domain: [0, 1] },
			flowScale: '10L/s', headScale: '10m',
		} });
		expect(equation.headAt('1L/s').eq('1.2000000000000001m')).toBe(true);
	});
	it('validates headAt flows before evaluation', () => {
		const pump = new Pump({ inlet: port(), curve: curve() });
		for (const flow of [1, 'nonsense', '-1L/s', 'Infinity L/s'])
			expect(() => pump.headAt(flow)).toThrow(expect.objectContaining({ field: 'flow', code: 'INVALID_INPUT' }));
		expect(() => pump.headAt('1m')).toThrow(expect.objectContaining({ field: 'flow', code: 'INVALID_DIMENSION' }));
	});
	it('compiles pending fits on first headAt call', () => {
		const pump = new Pump({ inlet: port(), curve: {
			definition: { kind: 'fit', model: 'polynomial', degree: 1, points: [[0, 20], [1, 10], [2, 0]] },
			flowScale: '1L/s', headScale: '1m',
		} });
		expect(pump.headAt('1L/s').to('m').scalar.toNumber()).toBeCloseTo(10, 10);
		expect(pump.headAt('0L/s').to('m').scalar.toNumber()).toBeCloseTo(20, 10);
	});
	it('attaches equations with physical scales and preserves their definition through network JSON', () => {
		const equation = Curve.polynomial({ coefficients: [40, -3, -.5], domain: [0, 6] });
		const pump = new Pump({ inlet: port(), curve: {
			definition: equation.toDefinition(), flowScale: new NumberQuantity('10m3/h'), headScale: '1m',
		}, efficiency: .8 });
		const assembly = new PipeNetwork();
		const a = assembly.addNode({ name: 'a', elevation: '0m' }), b = assembly.addNode({ name: 'b', elevation: '0m' });
		assembly.addComponent({ name: 'Pump', definition: pump, ports: { inlet: a, outlet: b } });
		const restored = PipeNetwork.fromJSON(JSON.stringify(assembly));
		const physical = restored.placements[0].definition.performance.curve;
		expect(physical.flowScale.eq('10m3/h')).toBe(true);
		const compiled = Curve.compile(physical.definition).curve;
		const q = new Quantity('20m3/h').div(physical.flowScale).scalar.toNumber();
		expect(physical.headScale.mul(compiled.evaluate(q)).eq('32m')).toBe(true);
		expect(physical.definition).toEqual(equation.toDefinition());
		expect(Object.isFrozen(physical.definition.coefficients)).toBe(true);
	});
	it('stores interpolation and pending fit requests without running regression', () => {
		for (const definition of [
			{ kind: 'interpolation', method: 'pchip', points: [[0, 40], [2, 32], [4, 20]] },
			{ kind: 'fit', model: 'polynomial', degree: 2, points: [[0, 40], [2, 32], [4, 20]] },
		]) {
			const pump = new Pump({ inlet: port(), curve: { definition, flowScale: '10m3/h', headScale: '1m' } });
			definition.points[0][1] = 999;
			const saved = pump.performance.curve;
			expect(saved.definition.points[0][1]).toBe(40);
			expect(Curve.compile(saved.definition).curve.evaluate(2)).toBeCloseTo(32, 10);
			const segment = new PipeSegment({ pipe: new Pipe('110mm', '5mm'), length: '1m' });
			segment.addComponent({ definition: pump });
			const restored = PipeSegment.fromJSON(JSON.stringify(segment)).components[0].definition.performance;
			expect(restored.curve.definition).toEqual(saved.definition);
			expect(restored.curve.flowScale.eq(saved.flowScale)).toBe(true);
			expect(restored.curve.headScale.eq(saved.headScale)).toBe(true);
		}
		const pending = { kind: 'fit', model: 'powerLaw', points: [[0, 20], [1, 20], [2, 20]] };
		const pump = new Pump({ inlet: port(), curve: { definition: pending, flowScale: '1L/s', headScale: '1m' } });
		expect(pump.performance.curve.definition.kind).toBe('fit');
		expect(() => Curve.compile(pump.performance.curve.definition)).toThrow(expect.objectContaining({ code: 'SINGULAR_FIT' }));
	});
	it('retains decimal coefficients and permits choosing the evaluation backend later', () => {
		const definition = { kind: 'polynomial', coefficients: ['0.1000000000000000000000001', '.2'], domain: [0, 1] };
		const pump = new Pump({ inlet: port(), curve: { definition, flowScale: '1L/s', headScale: '1m' } });
		expect(DecimalCurve.compile(pump.performance.curve.definition).curve.evaluate('.1').toString()).toBe('0.1200000000000000000000001');
	});
	it('validates scale dimensions, physical coordinates, equation data and field paths', () => {
		const base = { definition: { kind: 'polynomial', coefficients: [20, -1], domain: [0, 10] }, flowScale: '1L/s', headScale: '1m' };
		for (const [curve, field] of [
			[{ ...base, flowScale: '1m' }, 'performance.curve.flowScale'],
			[{ ...base, flowScale: 1 }, 'performance.curve.flowScale'],
			[{ ...base, headScale: '0m' }, 'performance.curve.headScale'],
			[{ ...base, headScale: '-1m' }, 'performance.curve.headScale'],
			[{ ...base, unexpected: 1 }, 'performance.curve.unexpected'],
			[{ ...base, definition: { ...base.definition, domain: [-1, 10] } }, 'performance.curve.definition.domain.0'],
			[{ ...base, definition: { ...base.definition, coefficients: [NaN] } }, 'performance.curve.definition.coefficients.0'],
			[{ ...base, definition: { kind: 'interpolation', method: 'pchip', points: [[0, 20], [1, -1]] } }, 'performance.curve.definition.points.1.1'],
			[{ ...base, definition: { kind: 'fit', model: 'polynomial', degree: 3, points: [[0, 20], [1, 1]] } }, 'performance.curve.definition.points'],
		]) expect(() => new Pump({ inlet: port(), curve })).toThrow(expect.objectContaining({ field }));
		let reads = 0;
		expect(() => new Pump({ inlet: port(), curve: { ...base, get definition() { reads++; return base.definition; } } })).toThrow();
		expect(reads).toBe(0);
	});
	it('attaches detached unit-bearing performance and round-trips it without a catalogue', () => {
		const samples = curve(); samples[0].head = new NumberQuantity('20m'); samples[1].flow = new Quantity('10L/s');
		const pump = new Pump({ inlet: port(), curve: samples, efficiency: .8, metadata: { manufacturer: 'Example', serial: 123n } });
		samples[0].head = '200m';
		expect(pump.performance.curve.definition.points).toEqual([['0', '20'], ['0.01', '10']]);
		expect(pump.performance.curve.flowScale.eq('1m3/s')).toBe(true);
		expect(pump.performance.curve.headScale.eq('1m')).toBe(true);
		expect(Object.isFrozen(pump.performance.curve.definition.points[0])).toBe(true);
		expect(() => { pump.performance.curve.definition.points.push([]); }).toThrow();
		const assembly = new PipeNetwork();
		const a = assembly.addNode({ name: 'a', elevation: '0m' }), b = assembly.addNode({ name: 'b', elevation: '0m' });
		const item = assembly.addComponent({ name: 'Pump', definition: pump, ports: { inlet: a, outlet: b } });
		const restored = PipeNetwork.fromJSON(JSON.stringify(assembly));
		expect(restored.placements[0].id).toBe(item.id);
		expect(restored.placements[0].definition.performance.curve.definition).toEqual(pump.performance.curve.definition);
		expect(restored.placements[0].definition.metadata.serial).toBe(123n);
		const segment = new PipeSegment({ pipe: new Pipe('110mm', '5mm'), length: '1m' });
		segment.addComponent({ definition: { kind: 'pump', ports: { inlet: port(), outlet: port() }, performance: { kind: 'pump', flowPath: ['inlet', 'outlet'], curve: curve() } } });
		expect(PipeSegment.fromJSON(JSON.stringify(segment)).components[0].definition.performance.curve.definition).toEqual(pump.performance.curve.definition);
	});
	it('accepts custom physical ports and curves outside a particular solver contract', () => {
		const ports = { suction: port(), discharge: port() };
		const performance = { kind: 'pump', flowPath: ['suction', 'discharge'], curve: [{ flow: '1L/s', head: '10m' }, { flow: '2L/s', head: '20m' }] };
		const component = new Component({ kind: 'pump', ports, performance });
		expect(component.performance.curve.definition.points[1]).toEqual(['0.002', '20']);
		expect(() => normalizePumpPerformance({ ...performance, curve: performance.curve.slice(0, 1) }, ports)).toThrow(expect.objectContaining({ field: 'performance.curve' }));
	});
	it('normalizes unsorted mixed-unit samples to the generic SI interpolation contract', () => {
		const samples = [{ flow: '7.2m3/h', head: '2000cm' }, { flow: '1L/s', head: '30m' }];
		const pump = new Pump({ inlet: port(), curve: samples });
		const saved = pump.performance.curve;
		expect(Array.isArray(saved)).toBe(false);
		expect(saved.definition).toMatchObject({ kind: 'interpolation', method: 'linear', extrapolation: 'error',
			points: [['0.001', '30'], ['0.002', '20']], domain: ['0.001', '0.002'] });
		expect(saved.flowScale.eq('1m3/s')).toBe(true); expect(saved.headScale.eq('1m')).toBe(true);
		expect(Curve.compile(saved.definition).curve.evaluate(.0015)).toBeCloseTo(25, 12);
		expect(() => Curve.compile(saved.definition).curve.evaluate(0)).toThrow();
		expect(samples[0]).toEqual({ flow: '7.2m3/h', head: '2000cm' });
		expect(Object.isFrozen(samples)).toBe(false);
		const normalized = normalizePumpPerformance(pump.performance, pump.ports).curve;
		expect(normalized.definition).toEqual(saved.definition);
		expect(normalized.flowScale.eq(saved.flowScale)).toBe(true);
	});
	it('preserves sample coordinates beyond double precision', () => {
		const pump = new Pump({ inlet: port(), curve: [
			{ flow: '0m3/s', head: '20.1234567890123456789m' },
			{ flow: '0.1000000000000000001m3/s', head: '10m' },
		] });
		expect(pump.performance.curve.definition.points).toEqual([
			['0', '20.1234567890123456789'], ['0.1000000000000000001', '10'],
		]);
	});
	it('rejects duplicate physical flows, insufficient samples and invalid dimensions', () => {
		for (const samples of [[], curve().slice(0, 1),
			[{ flow: '1L/s', head: '20m' }, { flow: '0.001m3/s', head: '10m' }]])
			expect(() => new Pump({ inlet: port(), curve: samples })).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
		expect(() => new Pump({ inlet: port(), curve: [curve()[0], { flow: '1m', head: '10m' }] }))
			.toThrow(expect.objectContaining({ field: 'performance.curve[1].flow', code: 'INVALID_DIMENSION' }));
	});
	it('upgrades old network and segment JSON sample arrays to canonical specifications', () => {
		const pump = new Pump({ inlet: port(), curve: curve() });
		const oldDefinition = { ...pump, performance: { ...pump.performance,
			curve: curve().map(p => ({ flow: new Quantity(p.flow), head: new Quantity(p.head) })) } };
		const assembly = new PipeNetwork();
		assembly.addNode({ id: 'a', name: 'A', elevation: '0m' }); assembly.addNode({ id: 'b', name: 'B', elevation: '0m' });
		assembly.addComponent({ id: 'pump', name: 'Pump', definition: pump, ports: { inlet: 'a', outlet: 'b' } });
		const physical = assembly.toDefinition();
		const legacy = { schemaVersion: 1, kind: 'pipeNetwork', data: encodeSegmentData({ ...physical,
			placements: [{ ...physical.placements[0], definition: oldDefinition }] }) };
		const restored = PipeNetwork.fromJSON(JSON.stringify(legacy));
		expect(restored.getComponent('pump').definition.performance.curve.definition).toEqual(pump.performance.curve.definition);
		expect(PipeNetwork.fromJSON(JSON.stringify(restored)).toJSON()).toEqual(restored.toJSON());
		const run = new PipeSegment({ pipe: new Pipe('110mm', '5mm'), length: '1m' });
		run.addComponent({ id: 'pump', definition: pump });
		const segment = run.toDefinition();
		const oldSegment = { schemaVersion: 1, kind: 'pipeSegment', data: encodeSegmentData({ ...segment,
			components: [{ ...segment.components[0], definition: oldDefinition }] }) };
		const recovered = PipeSegment.fromJSON(JSON.stringify(oldSegment));
		expect(recovered.getComponent('pump').definition.performance.curve.definition).toEqual(pump.performance.curve.definition);
		expect(PipeSegment.fromJSON(JSON.stringify(recovered)).toJSON()).toEqual(recovered.toJSON());
	});
	it.each([
		['sparse samples', Array(2), 'performance.curve[0]', 'INVALID_INPUT'],
		['unitless flow', [{ flow: 1, head: '20m' }, { flow: '2L/s', head: '10m' }], 'performance.curve[0].flow', 'INVALID_INPUT'],
		['wrong flow dimension', [{ flow: '1kg', head: '20m' }, { flow: '2L/s', head: '10m' }], 'performance.curve[0].flow', 'INVALID_DIMENSION'],
		['negative flow', [{ flow: '-1L/s', head: '20m' }, { flow: '2L/s', head: '10m' }], 'performance.curve[0].flow', 'INVALID_INPUT'],
	])('rejects %s at the intended field', (_, curve, field, code) => {
		expect(() => normalizePumpPerformance({ kind: 'pump', flowPath: ['inlet', 'outlet'], curve }, { inlet: port(), outlet: port() }))
			.toThrow(expect.objectContaining({ field, code }));
	});
	it.each([0, 1.01, NaN])('rejects invalid efficiency %s', efficiency => {
		expect(() => normalizePumpPerformance({ kind: 'pump', flowPath: ['inlet', 'outlet'], curve: curve(), efficiency }, { inlet: port(), outlet: port() }))
			.toThrow(expect.objectContaining({ field: 'performance.efficiency', code: 'INVALID_INPUT' }));
	});
});
