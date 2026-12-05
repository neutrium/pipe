import { describe, expect, it, vi } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { Catalogue } from '@neutrium/pipe/catalogues/core';
import { builtInCatalogue } from '@neutrium/pipe/catalogues/built-in';
import { asmePipeProvider } from '@neutrium/pipe/catalogues/providers/asme';
import { astmB88Provider } from '@neutrium/pipe/catalogues/providers/astm-b88';
import { astmB88MProvider } from '@neutrium/pipe/catalogues/providers/astm-b88m';
import { iso11922Provider } from '@neutrium/pipe/catalogues/providers/iso-11922';
import { bwgProvider } from '@neutrium/pipe/catalogues/providers/bwg';
import { twoKProvider } from '@neutrium/pipe/catalogues/providers/two-k';
import { threeKProvider } from '@neutrium/pipe/catalogues/providers/three-k';
import { fixedKProvider } from '@neutrium/pipe/catalogues/providers/fixed-k';
import { equivalentLengthProvider } from '@neutrium/pipe/catalogues/providers/equivalent-length';
import { SegmentBuilder as PipeSegment } from '@neutrium/pipe/segments';
import { Pipe, PipeSegment as ConvenienceSegment } from '@neutrium/pipe/pipes';
import { Elbow, Valve, Tee, TwoPortComponent, PipeComponent } from '@neutrium/pipe';
import { PipeNetwork } from '@neutrium/pipe/network';
import { Port } from '@neutrium/pipe/connections';
import { createComponentFromCatalogue, createPipeFromCatalogue, fittingCatalogue } from '@neutrium/pipe/catalogues';

const pipe = new Pipe('100mm', '5mm');
const catalogue = new Catalogue({ pipes: [asmePipeProvider], components: [twoKProvider, threeKProvider],
	defaults: { pipeMethod: 'ASME_B36_10_Pipe', componentMethod: 'twoK' } });
const component = (key, options) => ({ kind: key, ports: { inlet: Port.fromPipe(options.pipe), outlet: Port.fromPipe(options.pipe) },
	metadata: options.parameters });

describe('Injected catalogues', () => {
	it('uses defaults, explicit overrides and full keys without changing the defaults', () => {
		const run = PipeSegment.fromCatalogue('100mm', { catalogue, schedule: 40, length: '12m' });
		expect(run.addCatalogue('valve-globe').definition.hydraulics.loss.kind).toBe('twoK');
		expect(run.addCatalogue('valve-gate', { method: 'threeK' }).definition.hydraulics.loss.kind).toBe('threeK');
		expect(run.addCatalogue('threeK/valve-gate').definition.hydraulics.loss.kind).toBe('threeK');
		expect(run.addCatalogue('valve-globe').definition.hydraulics.loss.kind).toBe('twoK');
		expect(run.pipe.internalDiameter.eq('102.2604mm')).toBe(true);
		expect(run.components[1].definition.hydraulics.nominalDiameter.eq('4in')).toBe(true);
	});

	it('does not infer a method even with only one installed provider', () => {
		const noDefault = new Catalogue({ components: [threeKProvider] });
		expect(() => noDefault.createComponent('valve-gate', { pipe })).toThrow(expect.objectContaining({
			field: 'catalogueKey', allowedValues: ['threeK/valve-gate'],
		}));
	});

	it('rejects missing providers, conflicting methods and missing keys without fallback', () => {
		expect(() => catalogue.createComponent('valve-gate', { pipe })).toThrow(expect.objectContaining({ code: 'UNKNOWN_CATALOGUE_KEY' }));
		expect(() => catalogue.createComponent('threeK/valve-gate', { pipe, method: 'twoK' })).toThrow(expect.objectContaining({ field: 'method' }));
		expect(() => catalogue.createComponent('fixedK/elbow-45-r1', { pipe })).toThrow(expect.objectContaining({ field: 'method' }));
		expect(() => catalogue.createPipe('100mm', { method: 'missing' })).toThrow(expect.objectContaining({ field: 'method' }));
		expect(() => new Catalogue().createPipe('100mm')).toThrow(expect.objectContaining({ field: 'method' }));
	});

	it('supports custom structural definitions, scoped keys and provider parameters', () => {
		const dimensions = Object.fromEntries(['internalDiameter', 'outerDiameter', 'wallThickness', 'internalCrossSectionalArea',
			'externalCrossSectionalArea', 'materialCrossSectionalArea'].map(key => [key, pipe[key]]));
		const custom = new Catalogue({
			pipes: [{ method: 'fabricated', create: (size, { parameters }) => ({ ...dimensions, material: parameters.material }) }],
			components: [{ method: 'supplier', keys: ['control'], create: component }],
			defaults: { pipeMethod: 'fabricated', componentMethod: 'supplier' },
		});
		const run = PipeSegment.fromCatalogue('100mm', { catalogue: custom, length: '1m', parameters: { material: 'custom' } });
		const item = run.addCatalogue('control', { parameters: { series: 'X' } });
		expect(run.pipe).not.toBeInstanceOf(Pipe);
		expect(run.pipe.material).toBe('custom');
		expect(item.definition.kind).toBe('control');
		expect(item.definition.metadata.series).toBe('X');
		expect(Object.isFrozen(run.pipe)).toBe(true);
		expect(Object.isFrozen(item.definition.metadata)).toBe(true);
		expect(PipeSegment.fromJSON(JSON.stringify(run)).components[0].definition.metadata.series).toBe('X');
	});

	it('preserves custom structural component fields through adoption and assembly JSON', () => {
		const definition = { ...component('filter', { pipe }), filterArea: new Quantity('2m2'),
			media: { layers: [{ grade: 'fine' }] },
			hydraulics: { name: 'Filter', loss: { kind: 'threeK', k1: 100, kInfinity: .1, kD: 1, diameterUnit: 'mm' },
				flowPath: ['inlet', 'outlet'], referencePort: 'inlet', nominalDiameter: '100mm' } };
		const custom = new Catalogue({ components: [{ method: 'supplier', keys: ['filter'], create: () => definition }] });
		const resolved = custom.createComponent('supplier/filter', { pipe });
		expect(resolved.filterArea.eq('2m2')).toBe(true);
		expect(resolved.hydraulics.nominalDiameter.eq('100mm')).toBe(true);
		expect(Object.isFrozen(resolved)).toBe(true);
		expect(Object.isFrozen(resolved.media.layers[0])).toBe(true);
		expect(() => { resolved.media.layers[0].grade = 'coarse'; }).toThrow();
		const run = new PipeSegment({ pipe, length: '1m', catalogue: custom });
		run.addCatalogue('supplier/filter', { id: 'inline-filter' });
		const restored = PipeSegment.fromJSON(JSON.stringify(run)).getComponent('inline-filter').definition;
		expect(restored.filterArea.eq('2m2')).toBe(true);
		expect(restored.media).toEqual(resolved.media);
		const network = new PipeNetwork();
		const inlet = network.addNode({ name: 'A', elevation: '0m' });
		const outlet = network.addNode({ name: 'B', elevation: '0m' });
		network.addComponent({ id: 'filter', definition: resolved, ports: { inlet, outlet } });
		const recovered = PipeNetwork.fromJSON(JSON.stringify(network)).getComponent('filter').definition;
		expect(recovered.filterArea.eq('2m2')).toBe(true);
		expect(recovered.media).toEqual(resolved.media);
	});

	it('still validates standard fields and custom data graphs on structural provider results', () => {
		const valid = { ...component('filter', { pipe }), filterArea: '2m2' };
		let definition = valid;
		const custom = new Catalogue({ components: [{ method: 'supplier', keys: ['filter'], create: () => definition }] });
		for (const bad of [
			{ ...valid, kind: '' }, { ...valid, ports: {} },
			{ ...valid, hydraulics: { name: 'Invalid', loss: { kind: 'fixedK', k: -1 }, flowPath: ['inlet', 'outlet'], referencePort: 'inlet' } },
			{ ...valid, media: new Map([['grade', 'fine']]) },
		]) {
			definition = bad;
			expect(() => custom.createComponent('supplier/filter', { pipe })).toThrow();
		}
	});

	it('copies and freezes configuration without freezing or retaining mutable registration objects', () => {
		const provider = { method: 'custom', keys: ['valve'], create: component };
		const providers = [provider];
		const defaults = { componentMethod: 'custom' };
		const original = new Catalogue({ components: providers, defaults });
		provider.keys.push('another'); provider.method = 'changed'; provider.create = () => { throw Error('mutated'); };
		providers.length = 0; defaults.componentMethod = 'changed';
		expect(original.createComponent('valve', { pipe }).kind).toBe('valve');
		expect(original.componentKeys).toEqual(['custom/valve']);
		expect(original.defaults.componentMethod).toBe('custom');
		expect(() => { original.defaults.componentMethod = 'changed'; }).toThrow(TypeError);
		expect(() => { original.componentKeys.push('changed'); }).toThrow(TypeError);
		expect(() => { original.defaults = {}; }).toThrow(TypeError);
		expect(new Catalogue().componentKeys).toEqual([]);
	});

	it.each([
		[{ components: [twoKProvider, twoKProvider] }, 'components.1.method'],
		[{ pipes: [asmePipeProvider, asmePipeProvider] }, 'pipes.1.method'],
		[{ components: [{ method: 'x', keys: ['same', 'same'], create: component }] }, 'components.0.keys'],
		[{ components: [{ method: 'x', keys: ['two/parts'], create: component }] }, 'components.0.keys.0'],
		[{ components: [{ method: 'two/parts', keys: [], create: component }] }, 'components.0.method'],
		[{ pipes: [{ method: 'x', create: 1 }] }, 'pipes.0.create'],
		[{ defaults: { componentMethod: 'missing' } }, 'defaults.componentMethod'],
		[{ defaults: { pipeMethod: 'missing' } }, 'defaults.pipeMethod'],
		[{ pipes: null }, 'pipes'], [{ components: null }, 'components'],
		[{ unexpected: true }, 'unexpected'],
	])('rejects invalid catalogue configuration %#', (options, field) => {
		expect(() => new Catalogue(options)).toThrow(expect.objectContaining({ field }));
	});

	it('allows the same key in distinct methods but requires an explicit resolution policy', () => {
		const ambiguous = new Catalogue({ components: ['a', 'b'].map(method => ({ method, keys: ['valve'], create: component })) });
		expect(() => ambiguous.createComponent('valve', { pipe })).toThrow(expect.objectContaining({ allowedValues: ['a/valve', 'b/valve'] }));
		expect(ambiguous.createComponent('b/valve', { pipe }).kind).toBe('valve');
	});

	it('restores saved dimensions and coefficients independently of provider availability or changes', () => {
		const run = PipeSegment.fromCatalogue('100mm', { catalogue, schedule: 40, length: '12m' });
		run.addCatalogue('valve-globe');
		const json = JSON.stringify(run);
		expect(json).not.toContain('catalogue"');
		expect(Object.hasOwn(run.toDefinition(), 'catalogue')).toBe(false);
		const restored = PipeSegment.fromJSON(json);
		expect(restored.toJSON()).toEqual(run.toJSON());
		expect(() => restored.addCatalogue('twoK/valve-globe')).toThrow(expect.objectContaining({ field: 'catalogue' }));
		const factory = vi.fn(() => { throw Error('Unavailable supplier'); });
		const unavailable = new Catalogue({ components: [{ method: 'custom', keys: ['v'], create: factory }] });
		expect(PipeSegment.fromJSON(json, { catalogue: unavailable }).toJSON()).toEqual(run.toJSON());
		expect(factory).not.toHaveBeenCalled();
		const rebound = PipeSegment.fromDefinition(run.toDefinition(), { catalogue });
		rebound.addCatalogue('valve-globe');
		expect(rebound.components).toHaveLength(2);
		expect(restored.components).toHaveLength(1);
	});

	it('validates provider output and keeps failed additions atomic', () => {
		let definition = {};
		const create = vi.fn(() => definition);
		const custom = new Catalogue({ components: [{ method: 'custom', keys: ['v'], create }],
			pipes: [{ method: 'bad', create: () => ({}) }] });
		const run = new PipeSegment({ pipe, length: '1m', catalogue: custom });
		expect(() => custom.createPipe('100mm', { method: 'bad' })).toThrow();
		expect(() => run.addCatalogue('custom/v', { id: 'v' })).toThrow();
		definition = { kind: 'custom', ports: { inlet: new Port({ internalDiameter: '1mm' }), outlet: new Port({ internalDiameter: '1mm' }) } };
		expect(() => run.addCatalogue('custom/v', { id: 'v' })).toThrow(expect.objectContaining({ field: 'definition.ports.inlet.internalDiameter' }));
		expect(run.components).toHaveLength(0);
		definition = component('custom', { pipe });
		run.addCatalogue('custom/v', { id: 'v' });
		expect(() => run.addCatalogue('custom/v', { id: 'v' })).toThrow(expect.objectContaining({ field: 'id' }));
		expect(create).toHaveBeenCalledTimes(3);
	});

	it('preserves the convenience builder and supports injected catalogues there too', () => {
		const run = ConvenienceSegment.fromCatalogue('100mm', { catalogue, schedule: 40, length: '1m' });
		expect(run).toBeInstanceOf(ConvenienceSegment);
		expect(run).toBeInstanceOf(PipeSegment);
		run.addCatalogue('valve-globe');
		run.addValve({ valveType: 'gate' });
		const restored = ConvenienceSegment.fromJSON(JSON.stringify(run), { catalogue });
		expect(restored).toBeInstanceOf(ConvenienceSegment);
		restored.addCatalogue('valve-globe');
		restored.addElbow();
		expect(restored.components).toHaveLength(4);
	});

	it('rejects tees as inline items while allowing catalogue tees in networks', () => {
		const run = new PipeSegment({ pipe, length: '1m', catalogue });
		const key = 'twoK/tee-run-threaded';
		expect(() => run.addCatalogue(key)).toThrow(expect.objectContaining({ field: 'definition.ports' }));
		expect(run.components).toHaveLength(0);
		const tee = catalogue.createComponent(key, { pipe });
		const network = new PipeNetwork({ name: 'Test' });
		const nodes = ['run1', 'run2', 'branch'].map(name => network.addNode({ name, elevation: '0m' }));
		const placed = network.addComponent({ name: 'Tee', definition: tee, ports: { run1: nodes[0], run2: nodes[1], branch: nodes[2] } });
		expect(placed.definition.hydraulics.flowPath).toEqual(['run1', 'run2']);
	});

	it('honours connection constraints and refuses unsupported built-in options', () => {
		const run = new PipeSegment({ pipe, length: '1m', connection: 'flanged', catalogue });
		expect(() => run.addCatalogue('twoK/elbow-90-threaded-r1')).toThrow(expect.objectContaining({ field: 'catalogueKey' }));
		expect(run.addCatalogue('twoK/elbow-90-flanged-r1').definition.ports.inlet.connection).toBe('flanged');
		expect(() => catalogue.createComponent('valve-globe', { pipe, parameters: {} })).toThrow(expect.objectContaining({ field: 'parameters' }));
		expect(() => catalogue.createPipe('100mm', { schedule: 40, type: 'L' })).toThrow(expect.objectContaining({ field: 'type' }));
		expect(() => run.addCatalogue('valve-globe', { unexpected: true })).toThrow(expect.objectContaining({ field: 'unexpected' }));
	});
});

describe('Focused built-in provider parity', () => {
	const focused = new Catalogue({ components: [fixedKProvider, twoKProvider, threeKProvider, equivalentLengthProvider] });
	it.each(fittingCatalogue)('preserves geometry, coefficients and provenance for $catalogueKey', entry => {
		const options = { pipe, nominalSize: { system: 'DN', value: 100 },
			...(entry.geometry?.valveTypes ? { valveType: entry.geometry.valveTypes[0] } : {}) };
		const actual = focused.createComponent(entry.catalogueKey, options);
		const expected = createComponentFromCatalogue(entry.catalogueKey, options);
        expect(expected.kind).toBe(entry.category);
        expect(expected).toBeInstanceOf({ elbow: Elbow, valve: Valve, tee: Tee, joiner: TwoPortComponent, meter: TwoPortComponent }[entry.category]);
        expect(expected.hydraulics.loss).toEqual(entry.loss);
        expect(expected.hydraulics.source).toEqual(entry.source);
        expect(expected.hydraulics.applicability).toEqual(entry.applicability);
        expect(expected.hydraulics.catalogueKey).toBe(entry.catalogueKey);
        const firstPort = Object.values(expected.ports)[0];
        expect(firstPort.internalDiameter.eq(pipe.internalDiameter)).toBe(true);
		expect(actual.hydraulics).toEqual(expected.hydraulics);
		expect(actual.ports).toEqual(expected.ports);
		for (const field of ['angle', 'bendRadius', 'valveType', 'boreDiameter', 'branchAngle', 'faceToFaceLength']) expect(actual[field]).toEqual(expected[field]);
		expect(Object.isFrozen(actual)).toBe(true);
		expect(builtInCatalogue.createComponent(entry.catalogueKey, options)).toBeInstanceOf(expected.constructor);
	});

	it.each([
		[asmePipeProvider, '100mm', { schedule: 40 }], [astmB88Provider, '1in', { type: 'L' }],
		[astmB88MProvider, '22mm', { type: 'B' }], [iso11922Provider, '200mm', { pressureRating: '10' }],
		[bwgProvider, '1in', { gauge: '16' }],
	])('resolves the same dimensional geometry %#', (provider, size, options) => {
		const focused = new Catalogue({ pipes: [provider], defaults: { pipeMethod: provider.method } });
		const expected = createPipeFromCatalogue(size, { ...options, method: provider.method });
		expect(focused.createPipe(size, options).raw()).toEqual(expected.raw());
		expect(builtInCatalogue.createPipe(size, { ...options, method: provider.method }).raw()).toEqual(expected.raw());
		expect(() => focused.createPipe(size, { ...options, parameters: {} })).toThrow(expect.objectContaining({ field: 'parameters' }));
	});
});


describe('catalogue pipe adoption', () => {
	const dimensions = () => Object.fromEntries(['internalDiameter', 'outerDiameter', 'wallThickness',
		'internalCrossSectionalArea', 'externalCrossSectionalArea', 'materialCrossSectionalArea'].map(key => [key, pipe[key]]));
	const adopt = definition => new Catalogue({ pipes: [{ method: 'custom', create: () => definition }] })
		.createPipe('100mm', { method: 'custom' });

	it.each([
		['zero bore', { internalDiameter: new Quantity('0mm') }, 'internalDiameter', 'INVALID_LENGTH'],
		['wrong bore dimension', { internalDiameter: new Quantity('1s') }, 'internalDiameter', 'INVALID_DIMENSION'],
		['outer diameter below bore', { outerDiameter: new Quantity('1mm') }, 'outerDiameter', 'INVALID_PORT'],
		['negative wall', { wallThickness: new Quantity('-1mm') }, 'wallThickness', 'INVALID_LENGTH'],
		['wrong area dimension', { internalCrossSectionalArea: new Quantity('1m') }, 'internalCrossSectionalArea', 'INVALID_DIMENSION'],
		['zero material area', { materialCrossSectionalArea: new Quantity('0m2') }, 'materialCrossSectionalArea', 'INVALID_GEOMETRY'],
		['unknown designation system', { nominalSize: { system: 'unknown', value: 100 } }, 'nominalSize.system', 'INVALID_PORT'],
		['zero nominal size', { nominalSize: { system: 'DN', value: 0 } }, 'nominalSize.value', 'INVALID_PORT'],
		['nonfinite nominal size', { nominalSize: { system: 'DN', value: NaN } }, 'nominalSize.value', 'INVALID_PORT'],
		['unsupported extra data', { details: new Map() }, 'pipe.details', 'INVALID_INPUT'],
	])('rejects %s consistently without freezing input', (_, override, field, code) => {
		for (const create of [adopt, definition => new PipeComponent(definition)]) {
			const definition = { ...dimensions(), ...override };
			expect(() => create(definition)).toThrow(expect.objectContaining({ code, field }));
			expect(Object.isFrozen(definition)).toBe(false);
		}
	});

	it('preserves provider identity, methods and recursively freezes extra data', () => {
		const definition = { ...dimensions(), nominalSize: { system: 'DN', value: 100 },
			details: { layers: [{ material: 'steel' }] }, label() { return 'custom'; } };
		expect(adopt(definition)).toBe(definition);
		expect(definition.label()).toBe('custom');
		expect(Object.isFrozen(definition.nominalSize)).toBe(true);
		expect(Object.isFrozen(definition.details.layers[0])).toBe(true);
	});
});
