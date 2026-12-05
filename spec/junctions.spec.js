import { describe, it, expect } from 'vitest';
import { Tee, Component, Port, PipeNetwork, normalizeHydraulicModels } from '@neutrium/pipe';
const names = ['run1', 'run2', 'branch'];
const port = () => new Port({ internalDiameter: '100mm' });
const law = () => ({ kind: 'junction', model: 'portResistance', version: 1, ports: names,
	parameters: { headBasis: 'piezometric', coefficients: Object.fromEntries(names.map(name => [name, { inflowK: 1, outflowK: 2 }])) } });

describe('versioned junction models', () => {
	it('attaches immutable named-port resistance data to a tee and preserves it in physical JSON', () => {
		const input = law(), tee = new Tee({ run: port(), hydraulicModels: input });
		input.parameters.coefficients.branch.inflowK = 9;
		expect(tee.hydraulicModels.parameters.coefficients.branch.inflowK).toBe(1);
		expect(Object.isFrozen(tee.hydraulicModels.parameters.coefficients.branch)).toBe(true);
		const network = new PipeNetwork();
		const nodes = names.map(name => network.addNode({ name, elevation: '0m' }));
		network.addComponent({ id: 'tee', name: 'Tee', definition: tee, ports: Object.fromEntries(names.map((p,i) => [p,nodes[i]])) });
		const restored = PipeNetwork.fromJSON(JSON.stringify(network));
		expect(restored.placements[0].definition.hydraulicModels).toEqual(tee.hydraulicModels);
		expect(restored.placements[0].id).toBe('tee');
	});
	it('defaults legacy versions to 1 and preserves unknown future model schemas', () => {
		const ports = Object.fromEntries(names.map(name => [name, port()]));
		const legacy = { kind: 'junction', model: 'manufacturer/model', ports: names, parameters: { source: 'example' } };
		expect(normalizeHydraulicModels(legacy, ports).version).toBe(1);
		expect(normalizeHydraulicModels({ ...legacy, model: 'portResistance', version: 2 }, ports).parameters.source).toBe('example');
	});
	it('supports arbitrary multi-port component roles and zero resistance', () => {
		const ports = Object.fromEntries(['north','east','south','west'].map(name => [name, port()]));
		const hydraulicModels = { kind: 'junction', model: 'portResistance', version: 1, ports: Object.keys(ports), parameters: {
			headBasis: 'piezometric', coefficients: Object.fromEntries(Object.keys(ports).map(name => [name, { inflowK: 0, outflowK: 0 }])) } };
		expect(new Component({ kind: 'manifold', ports, hydraulicModels }).hydraulicModels.ports).toHaveLength(4);
	});
	it.each([
		[value => { value.version = 0; }, 'hydraulicModels.version'],
		[value => { value.version = 1.5; }, 'hydraulicModels.version'],
		[value => { value.ports = ['run1','run2']; }, 'hydraulicModels.ports'],
		[value => { value.ports = ['run1','run2','missing']; }, 'hydraulicModels.ports'],
		[value => { value.parameters.headBasis = 'total'; }, 'hydraulicModels.parameters.headBasis'],
		[value => { delete value.parameters.coefficients.branch; }, 'hydraulicModels.parameters.coefficients.branch'],
		[value => { value.parameters.coefficients.branch.inflowK = -1; }, 'hydraulicModels.parameters.coefficients.branch.inflowK'],
		[value => { value.parameters.coefficients.branch.outflowK = NaN; }, 'hydraulicModels.parameters.coefficients.branch.outflowK'],
		[value => { value.parameters.coefficients.branch.inflowK = '1'; }, 'hydraulicModels.parameters.coefficients.branch.inflowK'],
		[value => { value.parameters.coefficients.extra = { inflowK: 1, outflowK: 1 }; }, 'hydraulicModels.parameters.coefficients.extra'],
		[value => { value.parameters.extra = 1; }, 'hydraulicModels.parameters.extra'],
	])('rejects malformed junction data %# with a field path', (mutate, field) => {
		const value = law(); mutate(value);
		expect(() => new Tee({ run: port(), hydraulicModels: value })).toThrow(expect.objectContaining({ field }));
	});
	it('does not invoke accessors while normalizing coefficient data', () => {
		const value = law(); let reads = 0;
		Object.defineProperty(value.parameters.coefficients.branch, 'inflowK', { get() { reads++; return 1; }, enumerable: true });
		expect(() => new Tee({ run: port(), hydraulicModels: value })).toThrow();
		expect(reads).toBe(0);
	});
});
