import { describe, it, expect } from 'vitest';
import { buildAssembly, buildNetwork } from '../demo/assembly.ts';
import { ASME_B36_10_Pipe, Pipe } from '../src/index.ts';
import { findFittings } from '../src/catalogues/index.ts';

const fixture = extra => ({ pipe: ASME_B36_10_Pipe.fromDN(100, 40), length: '6m',
	roughness: '0.045mm', elevation: '3m', fittings: [], pump: true, pumpHead: '20m', ...extra });

describe('demo assembly scenarios', () => {
	it('persists the connected pump, run, fitting order and source data', () => {
		const keys = ['twoK/elbow-90-r1.5', 'threeK/valve-ball'];
		const result = buildAssembly(fixture({ fittings: keys }));
		expect(result.restored.nodes).toHaveLength(3);
		expect(result.restored.placements).toHaveLength(2);
		const restoredRun = result.restored.placements.find(item => item.kind === 'segment').segment;
		expect(restoredRun.components.map(item => item.definition.hydraulics.catalogueKey)).toEqual(keys);
		expect(restoredRun.components[0].definition.hydraulics.source.url).toBeTruthy();
		expect(restoredRun.components[1].definition.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(result.restored.placements.find(item => item.kind === 'component').definition.performance.kind).toBe('pump');
		const edited = buildAssembly(fixture({ fittings: [...keys].reverse(), pump: false }));
		expect(edited.restored.nodes).toHaveLength(2);
		expect(edited.run.components.map(item => item.definition.hydraulics.catalogueKey)).toEqual([...keys].reverse());
	});
	it('supports every fitting offered by the UI for a DN pipe', () => {

		for (const method of ['fixedK', 'twoK', 'threeK', 'equivalentLength'])
		{
			for (const category of ['elbow', 'valve'])
			{
				const choices = findFittings({ method, category }).filter(entry => !entry.geometry?.valveTypes || entry.geometry.valveTypes.length === 1);

				for (const entry of choices)
				{
					expect(() => buildAssembly(fixture({ fittings: [entry.catalogueKey] })), entry.catalogueKey).not.toThrow();
				}
			}
		}
	});
	it('rejects invalid assembly input instead of exporting stale results', () => {
		expect(() => buildAssembly(fixture({ roughness: '-1mm' }))).toThrow();
		expect(() => buildAssembly(fixture({ length: '-1m' }))).toThrow();
		expect(() => buildAssembly(fixture({ pumpHead: '-1m' }))).toThrow();
		expect(() => buildAssembly(fixture({ elevation: '3kg' }))).toThrow();
	});
});


describe('demo multi-segment network', () => {
	const segment = (id, extra = {}) => ({ ...fixture(), id, pump: false, ...extra });
	it('keeps equipment attached to its own segment across selection, reorder and deletion', () => {
		const first = segment('first', { fittings: ['twoK/elbow-90-r1.5'], length: '4m' });
		const second = segment('second', { fittings: ['threeK/valve-ball'], length: '8m', pump: true });
		const original = buildNetwork([first, second], '3m');
		const restoredRuns = original.restored.placements.filter(item => item.kind === 'segment');
		expect(restoredRuns.map(item => item.id)).toEqual(['first', 'second']);
		expect(restoredRuns[0].segment.components[0].definition.kind).toBe('elbow');
		expect(restoredRuns[1].segment.components[0].definition.kind).toBe('valve');
		expect(restoredRuns[0].ports.outlet).toBe(original.restored.placements.find(item => item.kind === 'component').ports.inlet);
		const reordered = buildNetwork([second, first], '3m');
		expect(reordered.runs.map(item => item.id)).toEqual(['second', 'first']);
		expect(reordered.runs[0].components[0].definition.kind).toBe('valve');
		const removed = buildNetwork([second], '3m');
		expect(removed.runs).toHaveLength(1);
		expect(removed.restored.placements.some(item => item.id === 'first')).toBe(false);
	});
	it('rejects incompatible connected pipes and an empty network', () => {
		expect(() => buildNetwork([], '3m')).toThrow('Add a pipe segment');
		expect(() => buildNetwork([segment('first'), segment('second', { pipe: new Pipe('50mm', '3mm') })], '3m')).toThrow();
	});
});
