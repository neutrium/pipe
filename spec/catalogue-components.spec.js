import { describe, expect, it } from 'vitest';
import { ASME_B36_10_Pipe, Pipe, PipeSegment, Elbow, Valve, Tee, TwoPortComponent } from '@neutrium/pipe';
import { errorFrom } from './helpers/error-from.js';
import { builtInCatalogue, createComponentFromCatalogue, fittingCatalogue, getFitting } from '@neutrium/pipe/catalogues';

const pipe = ASME_B36_10_Pipe.fromDN(100, 40);
const create = (catalogueKey, options = {}) => createComponentFromCatalogue(catalogueKey, { pipe, ...options });

describe('catalogue component factory', () => {
	it('derives elbow radius and valve bore from the actual bore, preserving nominal dimensions separately', () => {
		const bend = create('fixedK/elbow-45-r1');
		expect(bend.angle).toBe(45);
		expect(bend.bendRadius.eq(pipe.internalDiameter)).toBe(true);
		const valve = create('threeK/valve-gate');
		expect(valve).toBeInstanceOf(Valve);
		expect(valve.valveType).toBe('gate');
		expect(valve.boreDiameter.eq(pipe.internalDiameter)).toBe(true);
		expect(valve.faceToFaceLength).toBeUndefined();
		expect(valve.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(create('fixedK/valve-gate-open').boreDiameter).toBeUndefined();
		expect(create('fixedK/elbow-90-square').bendRadius).toBeUndefined();
	});

	it('accepts short keys with an explicit method and matching namespaced keys', () => {
		expect(create('valve-gate', { method: 'threeK' }).hydraulics.catalogueKey).toBe('threeK/valve-gate');
		expect(create('threeK/valve-gate', { method: 'threeK' }).valveType).toBe('gate');

	});

	it('requires a supported valve type for ambiguous rows', () => {
		const key = 'twoK/valve-gate-ball-plug-beta0.8';
		expect(() => create(key)).toThrow(expect.objectContaining({ field: 'valveType', allowedValues: ['gate', 'ball', 'plug'] }));
		const valve = create(key, { valveType: 'ball' });
		expect(valve.valveType).toBe('ball');
		expect(valve.boreDiameter.eq(pipe.internalDiameter.mul(.8))).toBe(true);
		expect(() => create(key, { valveType: 'globe' })).toThrow(expect.objectContaining({ field: 'valveType' }));
		expect(() => create('fixedK/elbow-45-r1', { valveType: 'ball' })).toThrow(expect.objectContaining({ field: 'valveType' }));
	});

	it('keeps connection choices explicit and validates conflicts', () => {
		expect(create('threeK/elbow-90-threaded-r1').ports.inlet.connection).toBe('threaded');
		expect(create('threeK/elbow-90-flanged-r1').ports.inlet.connection).toBeUndefined();
		expect(create('threeK/elbow-90-flanged-r1', { connection: 'welded' }).ports.inlet.connection).toBe('welded');
		expect(() => create('threeK/elbow-90-threaded-r1', { connection: 'flanged' })).toThrow(expect.objectContaining({ code: 'INVALID_LOSS' }));
		expect(() => create('fixedK/elbow-45-r1', { connection: null })).toThrow(expect.objectContaining({ field: 'connection' }));
	});

	it('retains source opening conditions without inventing operating state', () => {
		const valve = create('fixedK/valve-gate-50');
		expect(valve.hydraulics.applicability.openingFraction).toBe(.5);
		expect(valve.openingFraction).toBeUndefined();
		expect(Object.isFrozen(valve.hydraulics.loss)).toBe(true);
	});

	it('creates three-port tees and generic inline joiners and meters', () => {
		const tee = create('threeK/tee-branch-threaded-r1');
		expect(tee).toBeInstanceOf(Tee);
		expect(Object.keys(tee.ports)).toEqual(['run1', 'run2', 'branch']);
		expect(tee.hydraulics.flowPath).toEqual(['run1', 'branch']);
		for (const category of ['joiner', 'meter']) {
			const entry = fittingCatalogue.find(row => row.category === category);
			expect(create(entry.catalogueKey)).toBeInstanceOf(TwoPortComponent);
		}
	});

	it('accepts explicit nominal diameter and metadata for custom pipes', () => {
		const component = create('threeK/valve-gate', { pipe: new Pipe('100mm', '5mm'), nominalDiameter: '4in', metadata: { tag: 'V1' } });
		expect(component.hydraulics.nominalDiameter.eq('4in')).toBe(true);
		expect(component.metadata.tag).toBe('V1');
		expect(() => createComponentFromCatalogue(null)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }));
		expect(() => create('fixedK/elbow-45-r1', { pipe: null })).toThrow(expect.objectContaining({ field: 'pipe' }));
	});
});

describe('PipeSegment.addCatalogue', () => {
	it('uses the same key-first signature and method resolution as the standalone factory', () => {
		const segment = new PipeSegment({ pipe, length: '1m' });
		const options = { method: 'twoK' };
		const standalone = createComponentFromCatalogue('valve-globe', { pipe, ...options });
		const installed = segment.addCatalogue('valve-globe', options).definition;
		expect(installed).toBeInstanceOf(Valve);
		expect(installed.valveType).toBe(standalone.valveType);
		expect(installed.hydraulics.catalogueKey).toBe('twoK/valve-globe');
		expect(installed.hydraulics.loss).toEqual(standalone.hydraulics.loss);
		expect(installed.ports.inlet.internalDiameter.eq(standalone.ports.inlet.internalDiameter)).toBe(true);
		for (const key of [null, '', 123]) {
			expect(() => createComponentFromCatalogue(key, { pipe, ...options })).toThrow(expect.objectContaining({ field: 'catalogueKey' }));
			expect(() => segment.addCatalogue(key, options)).toThrow(expect.objectContaining({ field: 'catalogueKey' }));
		}
		expect(segment.components).toHaveLength(1);
	});

	it('creates ordered immutable placements with inherited details and saves complete loss data', () => {
		const segment = new PipeSegment({ pipe, length: '10m', connection: 'flanged' });
		const old = segment.components;
		segment.addCatalogue('fixedK/elbow-45-r1');
		const valve = segment.addCatalogue('valve-gate', { method: 'threeK', id: 'V1', name: 'Isolation', orientation: 'reverse', metadata: { tag: 'V1' } });
		expect(old).toEqual([]);
		expect(valve.name).toBe('Isolation');
		expect(valve.orientation).toBe('reverse');
		expect(valve.definition.ports.inlet.connection).toBe('flanged');
		expect(valve.definition.ports.inlet.nominalSize).toEqual(segment.ports.inlet.nominalSize);
		expect(Object.isFrozen(valve.definition)).toBe(true);
		expect(segment.components[0].name).toBe(getFitting('fixedK/elbow-45-r1').name);
		const saved = PipeSegment.fromJSON(JSON.stringify(segment));
		expect(saved.components.map(item => item.id)).toEqual(segment.components.map(item => item.id));
		const restored = saved.components[1].definition.hydraulics;
		expect(restored.loss).toEqual(valve.definition.hydraulics.loss);
		expect(restored.source).toEqual(valve.definition.hydraulics.source);
		expect(restored.catalogueKey).toBe('threeK/valve-gate');
		expect(restored.nominalDiameter.eq(valve.definition.hydraulics.nominalDiameter)).toBe(true);
	});

	it('rejects branches, incompatible connections, duplicate IDs and invalid placements atomically', () => {
		const segment = new PipeSegment({ pipe, length: '1m', connection: 'flanged' });
		for (const [key, options] of [
			['threeK/tee-run-flanged', {}],
			['threeK/elbow-90-threaded-r1', {}],
			['fixedK/elbow-45-r1', { orientation: 'sideways' }],
			['fixedK/elbow-45-r1', { selection: { flowPath: ['missing', 'outlet'] } }],
			['not-found', {}],
		]) {
			expect(() => segment.addCatalogue(key, { id: 'test', ...options })).toThrow();
			expect(segment.components).toHaveLength(0);
		}
		expect(() => segment.addCatalogue('threeK/elbow-90-threaded-r1', { id: 'test', connection: 'threaded' })).toThrow(expect.objectContaining({ field: 'definition.ports.inlet.connection' }));
		const placed = segment.addCatalogue('threeK/valve-gate', { id: 'test' });
		expect(placed.definition.ports.inlet.connection).toBe('flanged');
		expect(() => segment.addCatalogue('threeK/valve-gate', { id: 'test' })).toThrow(expect.objectContaining({ field: 'id' }));
		expect(segment.components).toHaveLength(1);
	});
});

it('uses the same catalogue selection errors for standalone and segment factories', () => {
	for (const [key, options, expected] of [
		['valve-gate', {}, { code: 'INVALID_INPUT', field: 'catalogueKey', allowedValues: expect.arrayContaining(['threeK/valve-gate']) }],
		['threeK/valve-gate', { method: 'twoK' }, { code: 'INVALID_INPUT', field: 'method' }],
		['missing/valve-gate', {}, { code: 'INVALID_INPUT', field: 'method' }],
		['valve-gate', { method: '3K' }, { code: 'INVALID_INPUT', field: 'method' }],
		['twoK/missing', {}, { code: 'UNKNOWN_CATALOGUE_KEY', field: 'catalogueKey' }],
		['twoK/valve-gate', {}, { code: 'UNKNOWN_CATALOGUE_KEY', field: 'catalogueKey' }],
		['areaChange/sudden-reduction', {}, { code: 'INVALID_INPUT', field: 'method' }],
	]) {
		const actions = [
			() => builtInCatalogue.createComponent(key, { pipe, ...options }),
			() => createComponentFromCatalogue(key, { pipe, ...options }),
			() => new PipeSegment({ pipe, length: '1m' }).addCatalogue(key, options),
		];
		const diagnostics = actions.map(action => {
			const { code, field, value, allowedValues } = errorFrom(action);
			return { code, field, value, allowedValues };
		});
		expect(diagnostics[0]).toMatchObject(expected);
		expect(diagnostics[1]).toEqual(diagnostics[0]);
		expect(diagnostics[2]).toEqual(diagnostics[0]);
	}
});
