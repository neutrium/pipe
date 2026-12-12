import { describe, it, expect } from 'vitest';
import { Pipe, PipeSegment, PipeNetwork, resolveSegmentComponentOrientation as rootResolver } from '@neutrium/pipe';
import { resolveSegmentComponentOrientation as resolve } from '@neutrium/pipe/segments';
import { resolveSegmentComponentOrientation as pipesResolver } from '@neutrium/pipe/pipes';

describe('segment component orientation', () => {
	it('shares one resolver across public entry points', () => {
		expect(rootResolver).toBe(resolve);
		expect(pipesResolver).toBe(resolve);
	});

	for (const orientation of ['forward', 'reverse'])
	{
		it(`resolves ${orientation} placements without requiring performance data`, () => {
			const path = orientation === 'forward' ? ['inlet', 'outlet'] : ['outlet', 'inlet'];
			const run = new PipeSegment({ pipe: new Pipe('110mm', '5mm'), length: '10m' });
			const item = run.addValve({ valveType: 'gate', orientation });
			expect(resolve(item)).toEqual({ flowPath: path });
			const selection = { model: 'pending', flowPath: [...path] };
			const result = resolve({ orientation, selection });
			expect(result).toEqual(selection);
			expect(Object.isFrozen(result)).toBe(true);
			expect(Object.isFrozen(result.flowPath)).toBe(true);
			selection.flowPath.reverse();
			expect(result.flowPath).toEqual(path);
			expect(() => resolve({ orientation, selection })).toThrow(expect.objectContaining({
				code: 'INVALID_PORT', field: 'selection.flowPath',
			}));
		});
	}

	it('rejects malformed input without invoking accessors', () => {
		let reads = 0;
		const accessor = { get orientation() { reads++; return 'forward'; } };
		const selectionAccessor = { get flowPath() { reads++; return ['inlet', 'outlet']; } };

		for (const placement of [null, [], {}, { orientation: 'sideways' }, accessor,
			...[null, { unknown: true }, { flowPath: 'ab' }, { flowPath: ['inlet', 'missing'] },
				selectionAccessor].map(selection => ({ orientation: 'forward', selection }))])
		{
			expect(() => resolve(placement)).toThrow();
		}

		expect(reads).toBe(0);
	});

	it('uses the same direction for physical exposure while preserving unresolved selections', () => {
		const run = new PipeSegment({ id: 'run', pipe: new Pipe('110mm', '5mm'), length: '10m' });
		const item = run.addValve({ id: 'v', valveType: 'gate', orientation: 'reverse', selection: { model: 'pending' } });
		const network = new PipeNetwork();
		const from = network.addNode({ id: 'a', name: 'A', elevation: '0m' });
		const to = network.addNode({ id: 'b', name: 'B', elevation: '0m' });
		network.addSegment({ segment: run, from, to });
		network.exposeComponent('run', 'v', { upstreamLength: '5m', downstream: { id: 'tail' },
			nodes: { upstream: { id: 'u', name: 'U', elevation: '0m' }, downstream: { id: 'd', name: 'D', elevation: '0m' } } });
		const exposed = network.getComponent('v');
		expect(exposed.selection).toEqual(resolve(item));
		expect(exposed.ports).toEqual({ inlet: 'd', outlet: 'u' });
	});
});
