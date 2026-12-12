import { it, expect } from 'vitest';
import { Component, Port, resolveComponentHydraulics } from '@neutrium/pipe';
const ports = { inlet: new Port({ internalDiameter: '100mm' }), outlet: new Port({ internalDiameter: '50mm' }) };
const characteristics = (loss, extra = {}) => ({ name: 'Measured', loss, referencePort: 'inlet',
	flowPath: ['inlet', 'outlet'], ...(loss.kind === 'threeK' ? { nominalDiameter: '100mm' } : {}), ...extra });
const fittingLosses = [{ kind: 'fixedK', k: 2 }, { kind: 'twoK', k1: 10, kInfinity: 2 },
	{ kind: 'threeK', k1: 10, kInfinity: 2, kD: 4, diameterUnit: 'in' }, { kind: 'equivalentLength', lengthToDiameter: 10 }];
const areaLosses = ['squareReduction', 'taperedReduction', 'roundedReduction', 'thinOrifice', 'thickOrifice',
	'squareExpansion', 'taperedExpansion', 'roundedExpansion'].map(kind => ({ kind }));

for (const loss of [...fittingLosses, ...areaLosses])
{
	it(`resolves the default direction of ${loss.kind} without modifying source data`, () => {
		const c = new Component({ kind: 'custom', ports, hydraulics: characteristics(loss) });
		const before = JSON.stringify(c);
		const result = resolveComponentHydraulics(c);
		const both = fittingLosses.includes(loss);
		expect(result.direction).toBe(both ? 'both' : 'forward');
		expect(Object.isFrozen(result)).toBe(true);
		expect(resolveComponentHydraulics(c)).toBe(result);
		expect(c.hydraulics.direction).toBeUndefined();
		expect(JSON.stringify(c)).toBe(before);
		const selection = { flowPath: ['outlet', 'inlet'] };
		if (both) {
			const reverse = resolveComponentHydraulics(c, selection);
			expect(reverse.direction).toBe('both');
			expect(reverse.flowPath).toEqual(selection.flowPath);
			expect(reverse.referencePort).toBe('inlet');
			expect(reverse.loss).toBe(result.loss);
			expect(resolveComponentHydraulics(c, selection)).toBe(reverse);
		} else expect(() => resolveComponentHydraulics(c, selection)).toThrow();
	});
}

it('honours explicit directions and selected alternatives', () => {
	const c = new Component({ kind: 'custom', ports, hydraulicModels: { kind: 'paths', defaultModel: 'restricted',
		models: [
			{ id: 'restricted', ...characteristics(fittingLosses[0], { direction: 'forward' }) },
			{ id: 'reversible', ...characteristics(areaLosses[0], { direction: 'both' }) },
			{ id: 'defaulted', ...characteristics(fittingLosses[0]) },
		] } });
	expect(resolveComponentHydraulics(c).direction).toBe('forward');
	expect(() => resolveComponentHydraulics(c, { model: 'restricted', flowPath: ['outlet', 'inlet'] })).toThrow();
	expect(resolveComponentHydraulics(c, { model: 'reversible', flowPath: ['outlet', 'inlet'] }).direction).toBe('both');
	expect(resolveComponentHydraulics(c, { model: 'defaulted' }).direction).toBe('both');
	expect(c.hydraulicModels.models[2].direction).toBeUndefined();
});
