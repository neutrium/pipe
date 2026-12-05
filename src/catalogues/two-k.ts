import { freezeDefinition as immutableSnapshot } from '../internal/readonly.js';
import { entry, teeNote } from './sources.js';
import type { FittingCategory, CatalogueGeometry, LossApplicability } from '../losses/types.js';

const rows: readonly (readonly [string, string, FittingCategory, number, number, CatalogueGeometry, LossApplicability])[] = [
	['elbow-90-threaded-r1', '90° threaded elbow, R/D 1', 'elbow', 800, .4, {"connections": ["threaded"], "angle": 90, "bendRadiusRatio": 1.0}, {}],
	['elbow-90-flanged-r1', '90° flanged/welded elbow, R/D 1', 'elbow', 800, .25, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 1.0}, {}],
	['elbow-90-r1.5', '90° elbow, R/D 1.5', 'elbow', 800, .2, {"angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-miter-1', '90° mitred elbow, R/D 1.5, one weld', 'elbow', 1000, 1.15, {"angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-miter-2', '90° mitred elbow, R/D 1.5, two welds', 'elbow', 800, .35, {"angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-miter-3', '90° mitred elbow, R/D 1.5, three welds', 'elbow', 800, .3, {"angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-miter-4', '90° mitred elbow, R/D 1.5, four welds', 'elbow', 800, .27, {"angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-miter-5', '90° mitred elbow, R/D 1.5, five welds', 'elbow', 800, .25, {"angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-45-r1', '45° elbow, R/D 1', 'elbow', 500, .2, {"angle": 45, "bendRadiusRatio": 1.0}, {}],
	['elbow-45-r1.5', '45° elbow, R/D 1.5', 'elbow', 500, .15, {"angle": 45, "bendRadiusRatio": 1.5}, {}],
	['elbow-45-miter-1', '45° mitred elbow, one weld', 'elbow', 500, .25, {"angle": 45}, {}],
	['elbow-45-miter-2', '45° mitred elbow, two welds', 'elbow', 500, .15, {"angle": 45}, {}],
	['bend-180-threaded-r1', '180° threaded return, R/D 1', 'elbow', 1000, .6, {"connections": ["threaded"], "angle": 180, "bendRadiusRatio": 1.0}, {}],
	['bend-180-flanged-r1', '180° flanged/welded return, R/D 1', 'elbow', 1000, .35, {"connections": ["flanged", "welded"], "angle": 180, "bendRadiusRatio": 1.0}, {}],
	['bend-180-r1.5', '180° return, R/D 1.5', 'elbow', 1000, .3, {"angle": 180, "bendRadiusRatio": 1.5}, {}],
	['tee-branch-threaded-r1', 'Tee branch, threaded, R/D 1', 'tee', 500, .7, {"connections": ["threaded"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-threaded-long', 'Tee branch, threaded, long radius', 'tee', 800, .4, {"connections": ["threaded"], "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-flanged-r1', 'Tee branch, flanged/welded, R/D 1', 'tee', 800, .8, {"connections": ["flanged", "welded"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-stub', 'Tee branch, stub-in', 'tee', 1000, 1, {"angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-run-threaded', 'Tee run, threaded', 'tee', 200, .1, {"connections": ["threaded"], "angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['tee-run-flanged', 'Tee run, flanged/welded', 'tee', 150, .05, {"connections": ["flanged", "welded"], "angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['tee-run-stub', 'Tee run, stub-in', 'tee', 100, 0, {"angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['valve-gate-ball-plug-beta1', 'Gate/ball/plug valve, beta 1', 'valve', 300, .1, {"valveTypes": ["gate", "ball", "plug"], "boreRatio": 1.0}, {}],
	['valve-gate-ball-plug-beta0.9', 'Gate/ball/plug valve, beta 0.9', 'valve', 500, .15, {"valveTypes": ["gate", "ball", "plug"], "boreRatio": 0.9}, {}],
	['valve-gate-ball-plug-beta0.8', 'Gate/ball/plug valve, beta 0.8', 'valve', 1000, .25, {"valveTypes": ["gate", "ball", "plug"], "boreRatio": 0.8}, {}],
	['valve-globe', 'Standard globe valve', 'valve', 1500, 4, {"valveTypes": ["globe"]}, {}],
	['valve-globe-angle', 'Angle globe valve', 'valve', 1000, 2, {"valveTypes": ["globe"]}, {}],
	['valve-diaphragm', 'Dam diaphragm valve', 'valve', 1000, 2, {"valveTypes": ["diaphragm"]}, {}],
	['valve-butterfly', 'Butterfly valve', 'valve', 800, .25, {"valveTypes": ["butterfly"]}, {}],
	['valve-check-lift', 'Lift check valve', 'valve', 2000, 10, {"valveTypes": ["check"]}, {}],
	['valve-check-swing', 'Swing check valve', 'valve', 1500, 1.5, {"valveTypes": ["check"]}, {}],
	['valve-check-tilting-disk', 'Tilting-disk check valve', 'valve', 1000, .5, {"valveTypes": ["check"]}, {}],
];

export const twoKCatalogue = immutableSnapshot(rows.map(([key, name, category, k1, kInfinity, geometry, applicability], i) =>
	entry('twoK', key, name, category, { kind: 'twoK' as const, k1, kInfinity }, i + 1,
		category === 'tee' ? [teeNote] : key === 'elbow-45-miter-2' ? ['The source labels this row as two 45° welds; the ambiguous weld-angle description is not corrected by inference.'] : [], geometry, applicability)));
