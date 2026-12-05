import { describe, expect, it } from 'vitest';
import { Component, TwoPortComponent, Port, normalizePumpPerformance, normalizeValvePerformance } from '@neutrium/pipe';
import { errorFrom } from './helpers/error-from.js';

// The two public normalizers and Component's dispatch share these contracts.
// Physical curve constraints and persistence remain in the pump/valve suites.
describe.each([
	{ kind: 'pump', field: 'curve', normalize: normalizePumpPerformance,
		curve: definition => ({ definition, flowScale: '1L/s', headScale: '1m' }) },
	{ kind: 'valve', field: 'characteristic', normalize: normalizeValvePerformance,
		curve: definition => ({ kind: 'k', definition, referencePort: 'inlet' }) },
])('$kind performance contract', ({ kind, field, normalize, curve }) => {
	const port = new Port({ internalDiameter: '100mm' });
	const ports = { inlet: port, outlet: port };
	const input = () => ({ kind, flowPath: ['inlet', 'outlet'], [field]: curve({
		kind: 'interpolation', method: 'linear', points: [[0, 20], [1, 10]],
	}) });

	describe.each(['normalizer', 'component'])('%s entry point', entry => {
		const create = value => entry === 'normalizer' ? normalize(value, ports)
			: new Component({ kind, ports, performance: value }).performance;

		it('detaches curve tables and paths without freezing caller data', () => {
			const value = input(), points = value[field].definition.points;
			const result = create(value);
			points[0][1] = 999;
			value.flowPath[0] = 'changed';
			expect(result[field].definition.points[0][1]).toBe(20);
			expect(result.flowPath).toEqual(['inlet', 'outlet']);
			expect(Object.isFrozen(result[field].definition.points[0])).toBe(true);
			expect(Object.isFrozen(points)).toBe(false);
		});

		it('reports invalid paths and preserves their error causes', () => {
			for (const flowPath of [['inlet', 'missing'], ['inlet', 'inlet'], ['inlet'], 'inlet', null, undefined]) {
				const error = errorFrom(() => create({ ...input(), flowPath }));
				expect(error).toMatchObject({ code: 'INVALID_PORT', field: 'performance.flowPath', value: flowPath });
				if (flowPath !== undefined) expect(error.cause).toMatchObject({ code: 'INVALID_PORT', field: 'selection.flowPath' });
			}
		});

		it('rejects null and unknown fields with diagnostic paths', () => {
			expect(() => create(null)).toThrow(expect.objectContaining({ field: 'performance' }));
			for (const key of ['extra', Symbol('extra')]) {
				const error = errorFrom(() => create({ ...input(), [key]: true }));
				expect(error).toMatchObject({ code: 'INVALID_INPUT', field: `performance.${String(key)}` });
				expect(error.value[key]).toBe(true);
			}
		});

		it('rejects curve accessors without invoking them', () => {
			let reads = 0;
			const value = input();
			Object.defineProperty(value, field, { get() { reads++; return {}; } });
			expect(() => create(value)).toThrow(expect.objectContaining({ field: `performance.${field}` }));
			expect(reads).toBe(0);
		});
	});

	it('rejects conflicting hydraulic sources in generic constructors', () => {
		const hydraulics = { name: 'Resistance', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] };
		const hydraulicModels = { kind: 'paths', models: [{ ...hydraulics, id: 'one' }] };
		const performance = input();
		for (const sources of [{ hydraulics, hydraulicModels }, { hydraulics, performance }, { hydraulicModels, performance }]) {
			expect(() => new Component({ kind, ports, ...sources })).toThrow(expect.objectContaining({ code: 'INVALID_LOSS' }));
			expect(() => new TwoPortComponent({ kind, inlet: port, ...sources })).toThrow(expect.objectContaining({ code: 'INVALID_LOSS' }));
		}
	});
});
