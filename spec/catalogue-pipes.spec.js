import { describe, expect, it } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { ASME_B36_10_Pipe, ASTM_B88_Tube, ASTM_B88M_Tube, ISO_11922_Pipe, BWG_Tube, PipeSegment, PipeNetwork } from '@neutrium/pipe';
import { createPipeFromCatalogue } from '@neutrium/pipe/catalogues';

const cases = [
	['100mm', { method: 'ASME_B36_10_Pipe', schedule: 40 }, ASME_B36_10_Pipe.fromDN(100, 40)],
	['4in', { method: 'ASME_B36_10_Pipe', schedule: '40' }, ASME_B36_10_Pipe.fromNPS(4, '40')],
	['1in', { method: 'ASTM_B88_Tube', type: 'L' }, new ASTM_B88_Tube('1in', 'L')],
	['22mm', { method: 'ASTM_B88M_Tube', type: 'B' }, new ASTM_B88M_Tube('22mm', 'B')],
	['200mm', { method: 'ISO_11922_Pipe', pressureRating: '10' }, new ISO_11922_Pipe('200mm', '10')],
	['200mm', { method: 'ISO_11922_Pipe', pressureRating: '10', compound: 'PE80' }, new ISO_11922_Pipe('200mm', '10', 'PE80')],
	['1in', { method: 'BWG_Tube', gauge: '16' }, new BWG_Tube('1in', '16')],
];

describe('pipe catalogue construction', () => {
	it.each(cases)('resolves %s with %j through the existing catalogue', (size, options, expected) => {
		const pipe = createPipeFromCatalogue(size, options);
		expect(pipe).toBeInstanceOf(expected.constructor);
		expect(Object.isFrozen(pipe)).toBe(true);
		expect(pipe.raw('mm')).toEqual(expected.raw('mm'));
		expect(pipe.nominalSize).toEqual(expected.nominalSize);
		const run = PipeSegment.fromCatalogue(size, { ...options, length: '10m' });
		expect(run.pipe).toBeInstanceOf(expected.constructor);
		expect(run.pipe.raw('mm')).toEqual(expected.raw('mm'));
		expect(run.length.eq('10m')).toBe(true);
		expect(Object.isFrozen(run.pipe)).toBe(true);
	});

	it('accepts Quantity sizes and normalizes numeric schedules', () => {
		const pipe = createPipeFromCatalogue(new Quantity('100mm'), { method: 'ASME_B36_10_Pipe', schedule: 40 });
		expect(pipe.schedule).toBe('40');
		expect(pipe.dn).toBe(100);
		expect(pipe.nps).toBe(4);
	});

	it('preserves segment details, supports inline fittings and round trips into a network', () => {
		const options = { method: 'ASME_B36_10_Pipe', schedule: 40, id: 'main', name: 'Main line',
			length: '12m', roughness: '.045mm', connection: 'flanged', metadata: { service: 'Water' } };
		const run = PipeSegment.fromCatalogue('100mm', options);
		expect(options).not.toHaveProperty('pipe');
		expect(run.id).toBe('main');
		expect(run.name).toBe('Main line');
		expect(run.metadata.service).toBe('Water');
		expect(run.roughness.eq('.045mm')).toBe(true);
		expect(run.ports.inlet.connection).toBe('flanged');
		expect(run.ports.inlet.nominalSize).toEqual({ system: 'DN', value: 100 });
		const valve = run.addCatalogue('valve-globe', { method: 'twoK' });
		expect(valve.definition.ports.inlet.internalDiameter.eq(run.pipe.internalDiameter)).toBe(true);
		const restored = PipeSegment.fromJSON(JSON.stringify(run));
		expect(restored.pipe.schedule).toBe('40');
		expect(restored.pipe.internalDiameter.eq(run.pipe.internalDiameter)).toBe(true);
		expect(restored.components[0].definition.hydraulics.catalogueKey).toBe('twoK/valve-globe');
		const network = new PipeNetwork();
		const from = network.addNode({ name: 'Start', elevation: '0m' });
		const to = network.addNode({ name: 'End', elevation: '0m' });
		expect(network.addSegment({ segment: run, from, to }).segment.id).toBe('main');
	});

	it.each([
		['100mm', { method: 'missing', schedule: 40 }, 'method'],
		['100mm', {}, 'method'],
		['100mm', { method: 'ASME_B36_10_Pipe' }, 'schedule'],
		['100mm', { method: 'ASME_B36_10_Pipe', schedule: 999 }, 'schedule'],
		['101mm', { method: 'ASME_B36_10_Pipe', schedule: 40 }, 'size'],
		['1in', { method: 'ASTM_B88_Tube', type: 'B' }, 'type'],
		['22mm', { method: 'ASTM_B88M_Tube', type: 'L' }, 'type'],
		['200mm', { method: 'ISO_11922_Pipe', pressureRating: 'missing' }, 'pressureRating'],
		['200mm', { method: 'ISO_11922_Pipe', pressureRating: '10', compound: 'PE50' }, 'compound'],
		['1in', { method: 'BWG_Tube', gauge: 'missing' }, 'gauge'],
	])('shares validation of %s with %j', (size, options, field) => {
		expect(() => createPipeFromCatalogue(size, options)).toThrow(expect.objectContaining({ field }));
		expect(() => PipeSegment.fromCatalogue(size, { ...options, length: '1m' })).toThrow(expect.objectContaining({ field }));
	});

	it('validates factory options and segment length', () => {
		expect(() => createPipeFromCatalogue('100mm', null)).toThrow(expect.objectContaining({ field: 'options' }));
		expect(() => PipeSegment.fromCatalogue('100mm', null)).toThrow(expect.objectContaining({ field: 'options' }));
		const options = { method: 'ASME_B36_10_Pipe', schedule: 40 };
		expect(() => PipeSegment.fromCatalogue('100mm', options)).toThrow(expect.objectContaining({ field: 'length' }));
		expect(() => PipeSegment.fromCatalogue('100mm', { ...options, length: '-1m' })).toThrow(expect.objectContaining({ field: 'length' }));
		expect(PipeSegment.fromCatalogue('100mm', { ...options, length: '0m' }).length.eq('0m')).toBe(true);
	});
});
