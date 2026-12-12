import * as performanceNormalization from '../dist/internal/performance.js';
import * as readonly from '../dist/internal/readonly.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Component, Port, Elbow, Tee, Reducer, Pipe, PipeSegment, Valve, normalizeHydraulics, normalizeHydraulicModels, resolveComponentHydraulics } from '@neutrium/pipe';
import { Quantity } from '@neutrium/quantity';

describe('Reusing verified definitions', () => {
	it('preserves identity and geometry across many attachments', () => {
		for(const port of [new Port({ internalDiameter: '20mm' }), { internalDiameter: new Quantity('20mm'), details: { labels: ['shared'] } }]) {
			for(let i = 0; i < 20; i++) {
				const elbow = new Elbow({ port });
				const tee = new Tee({ run: port });
				expect(elbow.ports.inlet).toBe(port);
				expect(tee.ports.branch).toBe(port);
				expect(elbow.ports.inlet.internalDiameter.eq('20mm')).toBe(true);
			}
			expect(Object.isFrozen(port)).toBe(true);
		}
	});

	it('does not trust caller-frozen invalid ports', () => {
		const port = Object.freeze({ internalDiameter: new Quantity('-1mm') });
		for(let i = 0; i < 2; i++)
			expect(() => new Elbow({ port })).toThrow(expect.objectContaining({ field: 'ports.inlet.internalDiameter' }));
	});

	it('does not mistake shallow freezing for successful recursive adoption', () => {
		const details = { values: new Map() };
		const port = Object.freeze({ internalDiameter: new Quantity('20mm'), details });
		for(let i = 0; i < 2; i++) {
			expect(() => new Elbow({ port })).toThrow(expect.objectContaining({ field: 'ports.inlet.details.values' }));
			expect(Object.isFrozen(details)).toBe(false);
		}
		delete details.values;
		new Elbow({ port });
		expect(Object.isFrozen(details)).toBe(true);
	});

	it('does not cache mutable ports after a failed construction', () => {
		const port = { internalDiameter: new Quantity('20mm') };
		expect(() => new Component({ kind: 'custom', ports: { inlet: port }, metadata: { invalid: new Map() } })).toThrow();
		port.internalDiameter = new Quantity('-1mm');
		expect(() => new Tee({ run: port })).toThrow(expect.objectContaining({ field: 'ports.run1.internalDiameter' }));
	});

	it('revalidates accessor-backed dimensions after adoption', () => {
		let diameter = new Quantity('20mm');
		const port = { get internalDiameter() { return diameter; } };
		new Elbow({ port });
		expect(Object.isFrozen(port)).toBe(true);
		diameter = new Quantity('-1mm');
		expect(() => new Tee({ run: port })).toThrow(expect.objectContaining({ field: 'ports.run1.internalDiameter' }));
	});

	it('revalidates inherited dimensions and nested designation getters', () => {
		let diameter = new Quantity('20mm');
		class CustomPort { get internalDiameter() { return diameter; } }
		const inherited = new CustomPort();
		new Elbow({ port: inherited });
		diameter = new Quantity('1kg');
		expect(() => new Elbow({ port: inherited })).toThrow(expect.objectContaining({ code: 'INVALID_DIMENSION' }));
		let value = 20;
		const nominal = { internalDiameter: new Quantity('20mm'), nominalSize: { system: 'DN', get value() { return value; } } };
		new Elbow({ port: nominal });
		value = -1;
		expect(() => new Elbow({ port: nominal })).toThrow(expect.objectContaining({ field: 'ports.inlet.nominalSize.value' }));
	});

	it('rejects removed diameter options on custom definitions before caching', () => {
		const port = { internalDiameter: new Quantity('20mm'), diameter: new Quantity('20mm') };
		for(let i = 0; i < 2; i++)
			expect(() => new Elbow({ port })).toThrow(expect.objectContaining({ code: 'INVALID_PORT', field: 'ports.inlet.diameter' }));
		expect(Object.isFrozen(port)).toBe(false);
	});

	it('still rejects equal reducer ports after both definitions were verified', () => {
		const inlet = { internalDiameter: new Quantity('20mm') };
		const outlet = { internalDiameter: new Quantity('2cm') };
		new Elbow({ port: inlet });
		new Elbow({ port: outlet });
		expect(() => new Reducer({ inlet, outlet })).toThrow(expect.objectContaining({ code: 'INVALID_GEOMETRY' }));
	});
});

describe('trusted hydraulic reuse', () => {
	const pipe = new Pipe('100mm', '5mm');
	const port = Port.fromPipe(pipe);
	const ports = Object.freeze({ inlet: port, outlet: port });
	const characteristics = () => ({ name: 'Test', loss: { kind: 'fixedK', k: 1 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] });
	it('reuses built-in normalized characteristics and reverse paths', () => {
		const valve = Valve.fromPipe(pipe, { valveType: 'globe', catalogueKey: 'twoK/valve-globe' });
		const resolved = resolveComponentHydraulics(valve);
		expect(resolved.loss).toBe(valve.hydraulics.loss);
		expect(resolved.direction).toBe('both');
		expect(resolveComponentHydraulics(valve)).toBe(resolved);
		const reverse = { flowPath: ['outlet', 'inlet'] };
		expect(resolveComponentHydraulics(valve, reverse)).toBe(resolveComponentHydraulics(valve, reverse));
		expect(valve.hydraulics.flowPath).toEqual(['inlet', 'outlet']);
	});
	it('reuses normalized alternatives while still checking model and direction selections', () => {
		const models = normalizeHydraulicModels({ kind: 'paths', models: [{ id: 'a', ...characteristics(), direction: 'forward' }], defaultModel: 'a' }, ports);
		const component = new Component({ kind: 'custom', ports, hydraulicModels: models });
		expect(normalizeHydraulicModels(models, ports)).toBe(models);
		expect(resolveComponentHydraulics(component)).toBe(models.models[0]);
		expect(() => resolveComponentHydraulics(component, { model: 'missing' })).toThrow();
		expect(() => resolveComponentHydraulics(component, { flowPath: ['outlet', 'inlet'] })).toThrow();
	});
	it('revalidates mutable and shallow-frozen caller data', () => {
		const input = Object.freeze(characteristics());
		const component = { ports, hydraulics: input };
		expect(resolveComponentHydraulics(component).loss.k).toBe(1);
		input.loss.k = 2;
		expect(resolveComponentHydraulics(component).loss.k).toBe(2);
		input.loss.k = -1;
		expect(() => resolveComponentHydraulics(component)).toThrow(expect.objectContaining({ field: 'hydraulics.loss.k' }));
	});
	it('revalidates changed ports and accessor-backed port maps', () => {
		const data = normalizeHydraulics(characteristics(), ports);
		const changed = { ...ports };
		expect(normalizeHydraulics(data, changed)).toBe(data);
		changed.inlet = { internalDiameter: new Quantity('-1mm') };
		expect(() => normalizeHydraulics(data, changed)).toThrow();
		let current = port;
		const dynamic = { get inlet() { return current; }, outlet: port };
		normalizeHydraulics(data, dynamic);
		current = { internalDiameter: new Quantity('-1mm') };
		expect(() => normalizeHydraulics(data, dynamic)).toThrow();
	});
});


describe('validated component attachment', () => {
	afterEach(() => vi.restoreAllMocks());
	const pipe = new Pipe('100mm', '5mm');
	const characteristic = () => ({ kind: 'k', referencePort: 'inlet', definition: {
		kind: 'interpolation', method: 'linear', points: [[0, 100], [1, 1]],
	} });
	const segment = () => new PipeSegment({ pipe, length: '1m' });

	it('reuses constructor-validated performance and metadata across attachments', () => {
		const valve = Valve.fromPipe(pipe, { valveType: 'gate', characteristic: characteristic(), metadata: { tags: ['shared'] } });
		const runs = [segment(), segment()];
		const performance = vi.spyOn(performanceNormalization, 'normalizePerformance');
		const metadata = vi.spyOn(readonly, 'snapshotMetadata');
		for (const run of runs) {
			const item = run.addComponent({ definition: valve });
			expect(item.definition).toBe(valve);
			expect(item.definition.performance).toBe(valve.performance);
			expect(item.definition.metadata).toBe(valve.metadata);
		}
		expect(performance).not.toHaveBeenCalled();
		expect(metadata).not.toHaveBeenCalled();
	});

	it('still checks each connection, selection and subclass data', () => {
		const valve = Valve.fromPipe(pipe, { valveType: 'gate', characteristic: characteristic() });
		segment().addComponent({ definition: valve });
		const mismatched = new PipeSegment({ pipe: new Pipe('200mm', '5mm'), length: '1m' });
		expect(() => mismatched.addComponent({ definition: valve })).toThrow();
		expect(mismatched.components).toHaveLength(0);
		const run = segment();
		expect(() => run.addComponent({ definition: valve, selection: { flowPath: ['inlet', 'missing'] } })).toThrow();
		expect(() => run.addComponent({ definition: valve, orientation: 'invalid' })).toThrow();
		class CustomValve extends Valve { details = { invalid: new Map() }; }
		const custom = new CustomValve({ inlet: Port.fromPipe(pipe), valveType: 'gate', characteristic: characteristic() });
		expect(() => run.addComponent({ definition: custom })).toThrow(expect.objectContaining({ field: 'definition.details.invalid' }));
		expect(run.components).toHaveLength(0);
	});

	it.each([false, true])('does not trust caller-frozen definitions or copied Component prototypes (prototype: %s)', forged => {
		const valve = Valve.fromPipe(pipe, { valveType: 'gate', characteristic: characteristic() });
		const definition = Object.assign(Object.create(forged ? Component.prototype : Object.prototype), valve,
			{ performance: { ...valve.performance, flowPath: ['inlet', 'missing'] } });
		Object.freeze(definition);
		const run = segment();
		expect(() => run.addComponent({ definition })).toThrow(expect.objectContaining({ field: 'definition.performance.flowPath' }));
		expect(run.components).toHaveLength(0);
	});

	it('keeps accessor-backed ports on the fully validated path after attachment', () => {
		let diameter = pipe.internalDiameter;
		const port = { get internalDiameter() { return diameter; }, outerDiameter: pipe.outerDiameter };
		const valve = new Valve({ inlet: port, valveType: 'gate', characteristic: characteristic() });
		const run = segment();
		const performance = vi.spyOn(performanceNormalization, 'normalizePerformance');
		run.addComponent({ definition: valve });
		expect(performance).toHaveBeenCalledTimes(1);
		diameter = new Quantity('-1mm');
		expect(() => run.addComponent({ definition: valve })).toThrow();
		expect(run.components).toHaveLength(1);
	});
});
