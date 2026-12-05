import { describe, expect, it } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import {
	ASME_B36_10_Pipe as ASME, ASTM_B88_Tube as B88, ASTM_B88M_Tube as B88M,
	ISO_11922_Pipe as PE, BWG_Tube as BWG,
} from '@neutrium/pipe/pipes';

// Fixed reference values retained from the original standard-specific tests.
// Dimensions are exact unless converted from metric to inches. Areas retain
// their original significant-digit precision (or decimal places for raw output).
const cases = [
	{ name: 'ASME DN100 schedule 40', create: () => new ASME('100mm', '40'),
		values: [102.2604, 114.3, 6.0198, 8213.057355, 10260.82645] },
	{ name: 'ASME NPS4 schedule 40', create: () => new ASME('4in', '40'),
		values: [4.026, 4.5, .237, 12.73026436, 15.90431281] },
	{ name: 'ASME NPS4 raw metres', create: () => new ASME('4in', '40'), raw: true, decimals: 9,
		values: [.1022604, .1143, .0060198, .008213057, .010260826] },
	{ name: 'B88 3/4 inch K', create: () => new B88('.75in', 'K'),
		values: [.745, .875, .065, .4359156156, .6013204689] },
	{ name: 'B88 3/4 inch K in millimetres', create: () => new B88('19.05mm', 'K'),
		values: [18.923, 22.225, 1.651, 281.2353186, 387.9479137] },
	{ name: 'B88 3/4 inch K raw metres', create: () => new B88('.75in', 'K'), raw: true, decimals: 13,
		values: [.018923, .022225, .001651, .0002812353186, .0003879479137] },
	{ name: 'B88 1 inch K', create: () => new B88('1in', 'K'),
		values: [.995, 1.125, .065, .7775638167, .9940195505] },
	{ name: 'B88M 10mm A', create: () => new B88M('10mm', 'A'),
		values: [8.2, 10, .9, 52.81017251, 78.53981634] },
	{ name: 'B88M 10mm A in inches', create: () => new B88M(new Quantity('10mm').to('in'), 'A'), converted: true,
		values: [.3228346457, .3937007874, .03543307087, .0818559311, .1217369588] },
	{ name: 'B88M 10mm A raw metres', create: () => new B88M('10mm', 'A'), raw: true, decimals: 14,
		values: [.0082, .01, .0009, .00005281017251, .00007853981634] },
	{ name: 'BWG 1 inch gauge 00', create: () => new BWG('1in', '00'),
		values: [.24, 1, .380, .04523893421, .7853981634] },
	{ name: 'PE 200mm PN10', create: () => new PE('200mm', '10'), precision: 13,
		values: [176.2, 200, 11.9, 24383.81695603, 31415.92653590] },
	{ name: 'PE 200mm PN10 in inches', create: () => new PE(new Quantity('200mm').to('in'), '10'), converted: true,
		values: [6.937007874, 7.874015748, .468503937, 37.79499187, 48.69478352] },
	{ name: 'PE 200mm PN10 raw metres', create: () => new PE('200mm', '10'), raw: true, decimals: 10,
		values: [.1762, .200, .0119, .0243838170, .0314159265] },
];
const fields = ['internalDiameter', 'outerDiameter', 'wallThickness', 'internalCrossSectionalArea', 'externalCrossSectionalArea'];

describe('Catalogue dimensional examples', () => {
	it.each(cases)('$name preserves dimensions and areas', ({ create, raw, converted, precision = 10, decimals, values }) => {
		const pipe = create();
		const output = raw ? pipe.raw('m') : pipe;
		for(const [index, field] of fields.entries()) {
			const area = index >= 3;
			const actual = raw
				? (area ? Number(output[field].toFixed(decimals)) : output[field])
				: (area || converted ? output[field].scalar.toSD(precision) : output[field].scalar).toNumber();
			expect(actual, field).toBe(values[index]);
		}
	});
});

describe('Catalogue constructor diagnostics', () => {
	it.each([
		['ASME size', () => new ASME('42mm', '20'), 'Invalid pipe size provided'],
		['ASME schedule', () => new ASME('100mm', '20'), 'Invalid combination of pipe size and schedule provided'],
		['B88 type', () => new B88('.25in', 'X'), 'Invalid ASTM B88 type must be K, L or M'],
		['B88 size/type', () => new B88('.25in', 'M'), 'Invalid combination of nominal size and ASTM B88 type'],
		['B88M type', () => new B88M('10mm', 'X'), 'Invalid ASTM B88M type must be A, B or C'],
		['BWG gauge', () => new BWG('.25in', '100'), 'Invalid birmingham wire gauge provided'],
		['PE pressure rating', () => new PE('110', '3.2', 'PE100'), 'Invalid nominal pressure rating (PN) specified'],
		['PE size', () => new PE('100mm', '4'), 'Invalid nominal size provided'],
		['PE size/rating', () => new PE('90mm', '4'), 'Invalid combination of PN rating and nominal size provided'],
	])('%s gives a useful selection error', (_name, create, message) => {
		expect(create).toThrow(message);
	});
});
