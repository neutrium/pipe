import { describe, expect, it } from 'vitest';
import { ASME_B36_10_Pipe } from '@neutrium/pipe/pipes';

describe("Explicit nominal-size factories", function() {
	it.each([
		[100, 4, "40", 0.1143],
		[6, 1 / 8, "40", 0.0103],
		[900, 36, "STD", 0.9144],
	])('DN %s and NPS %s select the same pipe', function(dn, nps, schedule, od) {
		const metric = ASME_B36_10_Pipe.fromDN(dn, schedule);
		const imperial = ASME_B36_10_Pipe.fromNPS(nps, schedule);

		for (const pipe of [metric, imperial])
		{
			expect(pipe).toBeInstanceOf(ASME_B36_10_Pipe);
			expect(pipe.dn).toBe(dn);
			expect(pipe.nps).toBe(nps);
			expect(pipe.schedule).toBe(schedule);
			expect(pipe.raw("m").outerDiameter).toBe(od);
		}

		for (const key of ["internalDiameter", "outerDiameter", "wallThickness", "internalCrossSectionalArea", "externalCrossSectionalArea"])
		{
			expect(metric.raw("m")[key]).toBeCloseTo(imperial.raw("m")[key], 12);
		}

		expect(metric.outerDiameter.units()).toBe("mm");
		expect(imperial.outerDiameter.units()).toBe("in");
		expect(metric.raw()).toEqual(new ASME_B36_10_Pipe(`${dn}mm`, schedule).raw());
		expect(imperial.raw()).toEqual(new ASME_B36_10_Pipe(`${nps}in`, schedule).raw());
	});

	it.each([
		["fromDN", 4],
		["fromDN", 100.4],
		["fromNPS", 100],
		["fromNPS", 4.01],
	])('%s rejects unsupported nominal size %s without rounding', function(factory, size) {
		expect(() => ASME_B36_10_Pipe[factory](size, "40")).toThrow("Invalid pipe size provided");
	});

	describe.each(["fromDN", "fromNPS"])('%s validation', function(factory) {
		it.each([0, -1, NaN, Infinity, -Infinity, "4", null, undefined])(
			'rejects invalid size %s', function(size) {
				expect(() => ASME_B36_10_Pipe[factory](size, "40")).toThrow("Invalid pipe size provided");
			}
		);

		it('rejects an unavailable schedule for a valid size', function() {
			const size = factory === "fromDN" ? 100 : 4;
			expect(() => ASME_B36_10_Pipe[factory](size, "20"))
				.toThrow("Invalid combination of pipe size and schedule provided");
		});
	});
});
