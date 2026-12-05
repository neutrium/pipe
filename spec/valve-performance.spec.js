import { describe, it, expect } from 'vitest';
import { Valve, Port, Pipe, PipeSegment, PipeNetwork, Component } from '@neutrium/pipe';
import { Curve } from '@neutrium/math/curves';
const port = () => new Port({ internalDiameter: '100mm' });
const characteristic = (kind = 'k') => ({ kind, definition: { kind: 'polynomial', coefficients: [20, -10], domain: [.1, 1], extrapolation: 'error' },
	...(kind === 'k' ? { referencePort: 'inlet' } : { referenceDensity: '1000kg/m3' }) });

describe('opening-dependent valve characteristics', () => {
	it.each(['k', 'cv', 'kv'])('stores immutable %s equipment data through segment and network JSON', kind => {
		const input = characteristic(kind);
		const valve = new Valve({ valveType: 'globe', inlet: port(), characteristic: input });
		input.definition.coefficients[0] = 999;
		expect(valve.performance.characteristic.definition.coefficients[0]).toBe(20);
		expect(Object.isFrozen(valve.performance.characteristic.definition.coefficients)).toBe(true);
		expect(() => { valve.performance.characteristic.kind = 'other'; }).toThrow();
		const segment = new PipeSegment({ pipe: new Pipe('110mm', '5mm'), length: '10m' });
		segment.addComponent({ id: 'v1', definition: valve });
		segment.addValve({ id: 'v2', valveType: 'gate', characteristic: characteristic(kind) });
		const restored = PipeSegment.fromJSON(JSON.stringify(segment));
		expect(restored.components[0].id).toBe('v1');
		expect(restored.components[1].definition.performance.kind).toBe('valve');
		const network = new PipeNetwork();
		const a = network.addNode({ name: 'A', elevation: '0m' }), b = network.addNode({ name: 'B', elevation: '0m' });
		network.addSegment({ segment: restored, from: a, to: b });
		const saved = PipeNetwork.fromJSON(JSON.stringify(network)).placements[0].segment.components[0].definition.performance;
		expect(saved.characteristic.definition).toEqual(valve.performance.characteristic.definition);
		if (kind !== 'k') expect(saved.characteristic.referenceDensity.eq('1000kg/m3')).toBe(true);
	});
	it('accepts deferred fits, interpolation and decimal coefficients without evaluating', () => {
		for (const definition of [
			{ kind: 'fit', model: 'powerLaw', points: [[.1, 10], [.5, 10], [1, 10]] },
			{ kind: 'interpolation', method: 'pchip', points: [[.1, 50], [.5, 20], [1, 2]] },
			{ kind: 'polynomial', coefficients: ['20.000000000000000000001', '-10'], domain: [.1, 1] },
		]) {
			const valve = new Valve({ valveType: 'custom', inlet: port(), characteristic: { ...characteristic(), definition } });
			expect(valve.performance.characteristic.definition.kind).toBe(definition.kind);
			if (definition.kind === 'fit') expect(() => Curve.compile(valve.performance.characteristic.definition)).toThrow();
		}
	});
	it('supports structural components and custom port names', () => {
		const p = port(), performance = { kind: 'valve', flowPath: ['a', 'b'], characteristic: { ...characteristic(), referencePort: 'b' } };
		const component = new Component({ kind: 'customValve', ports: { a: p, b: p }, performance });
		expect(component.performance.characteristic.referencePort).toBe('b');
		expect(Object.isFrozen(component.performance)).toBe(true);
	});
	it('rejects ambiguous loss data', () => {
		expect(() => new Valve({ valveType: 'globe', inlet: port(), characteristic: characteristic(), catalogueKey: 'twoK/valve-globe' })).toThrow();
		const pipe = new Pipe('110mm', '5mm');
		const loss = { name: 'Resistance', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] };
		expect(() => Valve.fromPipe(pipe, { valveType: 'gate', characteristic: characteristic(), hydraulics: loss })).toThrow();
		expect(() => new PipeSegment({ pipe, length: '1m' }).addValve({ valveType: 'gate', characteristic: characteristic(), catalogueKey: 'threeK/valve-gate' })).toThrow();
	});
	it.each([
		[{ kind: 'other' }, 'performance.characteristic.kind'],
		[{ ...characteristic(), referencePort: 'missing' }, 'performance.characteristic.referencePort'],
		[{ ...characteristic(), definition: { kind: 'polynomial', coefficients: [2], domain: [-.1, 1] } }, 'performance.characteristic.definition.domain'],
		[{ ...characteristic(), definition: { kind: 'polynomial', coefficients: [2], domain: [0, 1.1] } }, 'performance.characteristic.definition.domain'],
		[{ ...characteristic('cv'), referenceDensity: '1m' }, 'performance.characteristic.referenceDensity'],
		[{ ...characteristic('kv'), referenceDensity: '0kg/m3' }, 'performance.characteristic.referenceDensity'],
		[{ ...characteristic('cv'), referenceDensity: 1000 }, 'performance.characteristic.referenceDensity'],
		[{ ...characteristic('cv'), referenceDensity: undefined }, 'performance.characteristic.referenceDensity'],
		[{ ...characteristic(), openingFraction: .5 }, 'performance.characteristic.openingFraction'],
		[{ ...characteristic(), definition: { kind: 'interpolation', method: 'linear', points: [[0, 1], [1, -1]] } }, 'performance.characteristic.definition.points.1.1'],
	])('rejects invalid characteristic %# with a field path', (value, field) => {
		expect(() => new Valve({ valveType: 'gate', inlet: port(), characteristic: value })).toThrow(expect.objectContaining({ field }));
	});
});
