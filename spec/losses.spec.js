import { describe, it, expect } from 'vitest';
import { ASME_B36_10_Pipe, Port, Elbow, Valve, Tee, Reducer, TwoPortComponent, Pipe, normalizeHydraulics, normalizeLossSpecification, resolveComponentHydraulics, normalizeHydraulicSelection, Component, isPipeError } from '@neutrium/pipe';
import { findFittings, fittingCatalogue, areaChangeCatalogue, getFitting, getAreaChange, unavailableEquivalentLengths } from '@neutrium/pipe/catalogues';
import { threeKCatalogue } from '@neutrium/pipe/catalogues/three-k';
import { twoKCatalogue } from '@neutrium/pipe/catalogues/two-k';
import { fixedKCatalogue } from '@neutrium/pipe/catalogues/fixed-k';
import { equivalentLengthCatalogue } from '@neutrium/pipe/catalogues/equivalent-length';

const port = Port.fromPipe(ASME_B36_10_Pipe.fromDN(100, 40));
const small = new Port({ internalDiameter: '50 mm' });
const custom = () => ({ name: 'Measured valve', loss: { kind: 'fixedK', k: 2 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] });

describe('Sourced loss data and characterised components', () => {
	it('owns the complete immutable dataset with source rows and unavailable cells', () => {
		expect([threeKCatalogue.length, twoKCatalogue.length, fixedKCatalogue.length, equivalentLengthCatalogue.length, areaChangeCatalogue.length]).toEqual([34, 32, 48, 27, 8]);
		const all = [...fittingCatalogue, ...areaChangeCatalogue];
		expect(new Set(all.map(entry => entry.catalogueKey)).size).toBe(149);

		for (const entry of all)
		{
			expect(Object.isFrozen(entry)).toBe(true);
			expect(Object.isFrozen(entry.loss)).toBe(true);
			expect(Object.isFrozen(entry.source)).toBe(true);
			expect(entry.source.url).toMatch(/^https:\/\/neutrium.net\/articles\/fluid-flow\//);
			expect(entry.source.revision).toBe('2026-10-24');
		}

		expect(getFitting('threeK/valve-ball').loss).toEqual({ kind: 'threeK', k1: 300, kInfinity: .017, kD: 3.5, diameterUnit: 'in' });
		expect(getFitting('twoK/valve-check-lift').loss).toEqual({ kind: 'twoK', k1: 2000, kInfinity: 10 });
		expect(getFitting('fixedK/valve-gate-25').loss.k).toBe(24);
		expect(getFitting('equivalentLength/valve-check-lift').loss.lengthToDiameter).toBe(600);
		expect(unavailableEquivalentLengths.map(entry => entry.source.tableRow)).toEqual([11, 15, 16, 18, 20, 22, 23, 32]);

		for (const key of ['missing', '__proto__', 'constructor', ...unavailableEquivalentLengths.map(entry => entry.catalogueKey)])
		{
			expect(() => getFitting(key)).toThrow(expect.objectContaining({ code: 'UNKNOWN_CATALOGUE_KEY' }));
		}

		expect(() => getAreaChange('missing')).toThrow(expect.objectContaining({ code: 'UNKNOWN_CATALOGUE_KEY' }));
	});

	it('attaches coefficients, sources, path and correct DN-to-NPS nominal size in the constructor', () => {
		const elbow = new Elbow({ port, catalogueKey: 'threeK/elbow-90-flanged-r2' });
		expect(elbow.hydraulics.loss).toEqual(getFitting('threeK/elbow-90-flanged-r2').loss);
		expect(elbow.hydraulics.nominalDiameter.eq('4 in')).toBe(true);
		expect(elbow.hydraulics.nominalDiameter.eq('100 mm')).toBe(false);
		expect(elbow.hydraulics.source.tableRow).toBe(4);
		expect(elbow.hydraulics.flowPath).toEqual(['inlet', 'outlet']);
		expect(() => { elbow.hydraulics.loss.k1 = 0; }).toThrow(TypeError);
		expect(() => { elbow.hydraulics = undefined; }).toThrow(TypeError);
		const nps = Port.fromPipe(ASME_B36_10_Pipe.fromNPS(4, 40));
		const valve = new Valve({ inlet: nps, valveType: 'ball', catalogueKey: 'threeK/valve-ball' });
		expect(valve.hydraulics.nominalDiameter.eq('4 in')).toBe(true);
		expect(new Elbow({ port, catalogueKey: 'fixedK/elbow-45-r1' }).angle).toBe(45);
		expect(new Elbow({ port, catalogueKey: 'fixedK/bend-180-close' }).angle).toBe(180);
	});

	it('attaches tee paths and directional reducer correlations', () => {
		expect(new Tee({ run: port, catalogueKey: 'threeK/tee-run-flanged' }).hydraulics.flowPath).toEqual(['run1', 'run2']);
		expect(new Tee({ run: port, catalogueKey: 'fixedK/tee-elbow-branch-entry' }).hydraulics.flowPath).toEqual(['branch', 'run1']);
		expect(new Reducer({ inlet: port, outlet: small, catalogueKey: 'areaChange/rounded-reduction' }).hydraulics.loss.kind).toBe('roundedReduction');
		expect(new Reducer({ inlet: small, outlet: port, length: '200mm', catalogueKey: 'areaChange/tapered-expansion' }).hydraulics.loss.kind).toBe('taperedExpansion');
	});

	it('snapshots custom data and leaves uncharacterised geometry explicitly unknown', () => {
		const data = custom();
		const valve = new Valve({ inlet: port, valveType: 'custom', hydraulics: data });
		data.loss.k = 9;
		data.flowPath[0] = 'bad';
		expect(valve.hydraulics.loss.k).toBe(2);
		expect(valve.hydraulics.flowPath[0]).toBe('inlet');
		expect(Object.isFrozen(data.loss)).toBe(false);
		expect(new Valve({ inlet: port, valveType: 'ball' }).hydraulics).toBeUndefined();
		expect(new Elbow({ port }).hydraulics).toBeUndefined();
	});

	it('requires an explicit convention where nominal size cannot be inferred', () => {
		const bare = new Port({ internalDiameter: '100mm' });
		expect(() => new Elbow({ port: bare, catalogueKey: 'threeK/elbow-90-flanged-r2' })).toThrow(expect.objectContaining({ code: 'INVALID_LOSS' }));
		expect(new Elbow({ port: bare, catalogueKey: 'threeK/elbow-90-flanged-r2', nominalDiameter: '4in' }).hydraulics.nominalDiameter.eq('4in')).toBe(true);
		const copper = new Port({ internalDiameter: '20mm', nominalSize: { system: 'ASTM_B88', value: .75 } });
		expect(() => new Elbow({ port: copper, catalogueKey: 'threeK/elbow-90-flanged-r2' })).toThrow();
	});

	it('rejects category, geometry, correlation and path conflicts', () => {
		for (const create of [
			() => new Elbow({ port, catalogueKey: 'threeK/valve-ball' }),
			() => new Elbow({ port, angle: 45, catalogueKey: 'threeK/elbow-90-flanged-r2' }),
			() => new Elbow({ port, bendRadius: '100mm', catalogueKey: 'threeK/elbow-90-flanged-r2' }),
			() => new Valve({ inlet: port, valveType: 'gate', catalogueKey: 'threeK/valve-ball' }),
			() => new Valve({ inlet: port, valveType: 'ball', boreDiameter: '50mm', catalogueKey: 'threeK/valve-ball' }),
			() => new Tee({ run: port, branch: small, catalogueKey: 'threeK/tee-branch-flanged-r1' }),
			() => new Reducer({ inlet: port, outlet: small, catalogueKey: 'areaChange/square-expansion' }),
			() => new Reducer({ inlet: port, outlet: small, catalogueKey: 'areaChange/thin-orifice' }),
			() => new Reducer({ inlet: port, outlet: small, catalogueKey: 'areaChange/tapered-reduction' }),
			() => new Elbow({ port, catalogueKey: 'fixedK/elbow-90-r1', hydraulics: custom() }),
			() => new TwoPortComponent({ kind: 'custom', inlet: port, hydraulics: { ...custom(), referencePort: 'missing' } }),
			() => new TwoPortComponent({ kind: 'custom', inlet: port, hydraulics: { ...custom(), loss: { kind: 'fixedK', k: -1 } } }),
			() => new TwoPortComponent({ kind: 'custom', inlet: port, hydraulics: { ...custom(), loss: { kind: '__proto__' } } }),
		]) expect(create).toThrow();
	});
});

describe('hydraulic error fields', () => {
	const pipe = new Pipe('100mm', '5mm');
	const port = Port.fromPipe(pipe);
	const ports = Object.freeze({ inlet: port, outlet: port });
	const characteristics = () => ({ name: 'Test', loss: { kind: 'fixedK', k: 1 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] });
	it.each([
		[{ referencePort: 'missing' }, 'hydraulics.referencePort'],
		[{ flowPath: ['inlet', 'missing'] }, 'hydraulics.flowPath[1]'],
		[{ reference: { kind: 'port', port: 'missing' } }, 'hydraulics.reference.port'],
	])('identifies the actual invalid field', (extra, field) => {
		expect(() => normalizeHydraulics({ ...characteristics(), ...extra }, ports)).toThrow(expect.objectContaining({ code: 'INVALID_LOSS', field }));
	});
	it('wraps invalid reference area parsing with a cause and field', () => {
		try {
			normalizeHydraulics({ ...characteristics(), reference: { kind: 'section', section: { name: 'Bore', area: 'nonsense', hydraulicDiameter: '90mm' } } }, ports);
			expect.fail('Expected invalid area');
		} catch (error) {
			expect(isPipeError(error)).toBe(true);
			expect(error.field).toBe('hydraulics.reference.section.area');
			expect(error.value).toBe('nonsense');
			expect(error.cause).toBeInstanceOf(Error);
		}
	});
});

describe('hydraulic model selection and reference data', () => {
    const pipe = () => ASME_B36_10_Pipe.fromDN(100, 40);
    const fixed = (k, extra = {}) => ({ name: 'Custom', loss: { kind: 'fixedK', k }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'], ...extra });
	it('resolves alternatives explicitly, preserves distinct paths, and honours direction', () => {
		const p = Port.fromPipe(pipe());
		const c = new Component({ kind: 'custom', ports: { inlet: p, outlet: p }, hydraulicModels: { kind: 'paths', models: [
			{ id: 'forward', ...fixed(2, { direction: 'forward' }) },
			{ id: 'reverse', ...fixed(7, { direction: 'forward', referencePort: 'outlet', flowPath: ['outlet', 'inlet'] }) },
		] } });
		expect(() => resolveComponentHydraulics(c)).toThrow(/multiple/);
		expect(resolveComponentHydraulics(c, { flowPath: ['inlet', 'outlet'] }).loss.k).toBe(2);
		expect(resolveComponentHydraulics(c, { flowPath: ['outlet', 'inlet'] }).loss.k).toBe(7);
		expect(() => resolveComponentHydraulics(c, { model: 'forward', flowPath: ['outlet', 'inlet'] })).toThrow();
		expect(() => new Component({ kind: 'custom', ports: { inlet: p, outlet: p }, hydraulics: fixed(1), hydraulicModels: c.hydraulicModels })).toThrow();
		const alternative = new Component({ kind: 'custom', ports: c.ports, hydraulicModels: { kind: 'paths', defaultModel: 'b', models: [
			{ id: 'a', ...fixed(2) }, { id: 'b', ...fixed(3) },
		] } });
		expect(resolveComponentHydraulics(alternative).loss.k).toBe(3);
		expect(resolveComponentHydraulics(alternative, { model: 'a' }).loss.k).toBe(2);
	});
	it('distinguishes a coupled junction from independent tee paths', () => {
		const p = Port.fromPipe(pipe());
		const c = new Component({ kind: 'tee', ports: { run1: p, run2: p, branch: p }, hydraulicModels: {
			kind: 'junction', model: 'manufacturer/dividing-flow', ports: ['run1', 'run2', 'branch'], parameters: { revision: '1' },
		} });
		expect(() => resolveComponentHydraulics(c)).toThrow(/junction solver/);
	});
	it('normalizes internal sections and source applicability without catalogue access', () => {
		const p = Port.fromPipe(pipe());
		const input = fixed(2, { reference: { kind: 'section', section: { name: 'Throat', area: '20cm2', hydraulicDiameter: '50mm' } }, applicability: { openingFraction: .5, reynoldsNumber: { min: 1000, max: 1e6 } } });
		const data = normalizeHydraulics(input, { inlet: p, outlet: p });
		expect(data.reference.section.area.eq('0.002m2')).toBe(true);
		expect(data.reference.section.hydraulicDiameter.eq('0.05m')).toBe(true);
		input.applicability.openingFraction = 1;
		expect(data.applicability.openingFraction).toBe(.5);
		expect(() => normalizeHydraulics(fixed(1, { reference: { kind: 'section', section: { name: 'bad', area: '1m', hydraulicDiameter: '1m' } } }), { inlet: p, outlet: p })).toThrow();
		expect(() => normalizeLossSpecification({ name: 'Bad', loss: { kind: 'fixedK', k: -1 } })).toThrow();
		expect(() => normalizeLossSpecification({ name: 'Bad', loss: { kind: 'fixedK', k: 1 }, applicability: { reynoldsNumber: { min: 20, max: 10 } } })).toThrow();
	});
	it('finds source-stated variants without parsing identifiers or matching unknown fields', () => {
		expect(findFittings({ method: 'threeK', category: 'elbow', angle: 90, connection: 'flanged', bendRadiusRatio: 2 }).map(v => v.catalogueKey))
			.toEqual(['threeK/elbow-90-flanged-r2']);
		expect(findFittings({ category: 'valve', valveType: 'gate', openingFraction: .25 }).map(v => v.catalogueKey)).toEqual(['fixedK/valve-gate-25']);
		expect(findFittings({ openingAngle: 60 })).toHaveLength(2);
		expect(getFitting('twoK/valve-gate-ball-plug-beta0.9').geometry.boreRatio).toBe(.9);
		expect(fittingCatalogue.every(row => Object.isFrozen(row.geometry))).toBe(true);
		expect(() => findFittings({ typo: 1 })).toThrow();
	});
});

describe('structural hydraulic selections', () => {
	it('validates independently of available or supported correlations and snapshots input', () => {
		const ports = { a: new Port({ internalDiameter: '100mm' }), b: new Port({ internalDiameter: '100mm' }), c: new Port({ internalDiameter: '100mm' }) };
		const selection = { model: 'future', flowPath: ['a', 'c'] };
		const checked = normalizeHydraulicSelection(selection, ports);
		selection.flowPath[1] = 'b';
		expect(checked.flowPath).toEqual(['a', 'c']);
		expect(normalizeHydraulicSelection({}, ports)).toEqual({});
		expect(Object.isFrozen(checked.flowPath)).toBe(true);
		for (const bad of [null, { extra: true }, { model: '' }, { flowPath: ['a', 'a'] }, { flowPath: ['a', 'missing'] }, { flowPath: Array(2) }])
			expect(() => normalizeHydraulicSelection(bad, ports)).toThrow();
		let reads = 0;
		expect(() => normalizeHydraulicSelection({ get model() { reads++; return 'x'; } }, ports)).toThrow();
		expect(reads).toBe(0);
	});
});
