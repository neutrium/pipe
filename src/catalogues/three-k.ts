import { freezeDefinition as immutableSnapshot } from '../internal/readonly.js';
import { checkVelocityNote, entry, teeNote } from './sources.js';
import type { FittingCategory, CatalogueGeometry, LossApplicability } from '../losses/types.js';

// Row order and coefficients follow the cited table. Use its inch-based Kd column;
// the rounded millimetre column is not mixed into the numerical implementation.
const rows: readonly (readonly [string, string, FittingCategory, number, number, number, CatalogueGeometry, LossApplicability])[] = [
	['elbow-90-threaded-r1', '90° threaded elbow, R/D 1', 'elbow', 800, .14, 4, {"connections": ["threaded"], "angle": 90, "bendRadiusRatio": 1.0}, {}],
	['elbow-90-threaded-r1.5', '90° threaded elbow, R/D 1.5', 'elbow', 800, .071, 4.2, {"connections": ["threaded"], "angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-flanged-r1', '90° flanged/welded elbow, R/D 1', 'elbow', 800, .091, 4, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 1.0}, {}],
	['elbow-90-flanged-r2', '90° flanged/welded elbow, R/D 2', 'elbow', 800, .056, 3.9, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 2.0}, {}],
	['elbow-90-flanged-r4', '90° flanged/welded elbow, R/D 4', 'elbow', 800, .066, 3.9, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 4.0}, {}],
	['elbow-90-flanged-r6', '90° flanged/welded elbow, R/D 6', 'elbow', 800, .075, 4.2, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 6.0}, {}],
	['elbow-90-miter-1', '90° mitred elbow, one 90° weld', 'elbow', 1000, .27, 4, {"angle": 90}, {}],
	['elbow-90-miter-2', '90° mitred elbow, two 45° welds', 'elbow', 800, .068, 4, {"angle": 90}, {}],
	['elbow-90-miter-3', '90° mitred elbow, three 30° welds', 'elbow', 800, .035, 4.2, {"angle": 90}, {}],
	['elbow-45-threaded-r1', '45° threaded elbow, R/D 1', 'elbow', 500, .071, 4.2, {"connections": ["threaded"], "angle": 45, "bendRadiusRatio": 1.0}, {}],
	['elbow-45-threaded-r1.5', '45° threaded elbow, R/D 1.5', 'elbow', 500, .052, 4, {"connections": ["threaded"], "angle": 45, "bendRadiusRatio": 1.5}, {}],
	['elbow-45-miter-1', '45° mitred elbow, one 45° weld', 'elbow', 500, .086, 4, {"angle": 45}, {}],
	['elbow-45-miter-2', '45° mitred elbow, two 22.5° welds', 'elbow', 500, .052, 4, {"angle": 45}, {}],
	['bend-180-threaded-r1', '180° threaded return, R/D 1', 'elbow', 1000, .23, 4, {"connections": ["threaded"], "angle": 180, "bendRadiusRatio": 1.0}, {}],
	['bend-180-flanged-r1', '180° flanged return, R/D 1', 'elbow', 1000, .12, 4, {"connections": ["flanged"], "angle": 180, "bendRadiusRatio": 1.0}, {}],
	['bend-180-r1.5', '180° return, R/D 1.5', 'elbow', 1000, .1, 4, {"angle": 180, "bendRadiusRatio": 1.5}, {}],
	['tee-branch-threaded-r1', 'Tee branch, threaded, R/D 1', 'tee', 500, .274, 4, {"connections": ["threaded"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-threaded-r1.5', 'Tee branch, threaded, R/D 1.5', 'tee', 800, .14, 4, {"connections": ["threaded"], "bendRadiusRatio": 1.5, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-flanged-r1', 'Tee branch, flanged, R/D 1', 'tee', 800, .28, 4, {"connections": ["flanged"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-stub', 'Tee branch, stub-in', 'tee', 1000, .34, 4, {"angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-run-threaded', 'Tee run, threaded', 'tee', 200, .091, 4, {"connections": ["threaded"], "angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['tee-run-flanged', 'Tee run, flanged', 'tee', 150, .05, 4, {"connections": ["flanged"], "angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['tee-run-stub', 'Tee run, stub-in', 'tee', 100, 0, 0, {"angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['valve-angle-45', '45° angle valve, beta 1', 'valve', 950, .25, 4, {"valveTypes": ["angle"], "boreRatio": 1.0}, {}],
	['valve-angle-90', '90° angle valve, beta 1', 'valve', 1000, .69, 4, {"valveTypes": ["angle"], "boreRatio": 1.0}, {}],
	['valve-globe', 'Standard globe valve, beta 1', 'valve', 1500, 1.7, 3.6, {"valveTypes": ["globe"], "boreRatio": 1.0}, {}],
	['valve-plug-branch', 'Plug valve, branch path', 'valve', 500, .41, 4, {"valveTypes": ["plug"]}, {}],
	['valve-plug-straight', 'Plug valve, straight path', 'valve', 300, .084, 3.9, {"valveTypes": ["plug"]}, {}],
	['valve-plug-three-way', 'Three-way plug valve, through path', 'valve', 300, .14, 4, {"valveTypes": ["plug"]}, {}],
	['valve-gate', 'Standard gate valve, beta 1', 'valve', 300, .037, 3.9, {"valveTypes": ["gate"], "boreRatio": 1.0}, {}],
	['valve-ball', 'Standard ball valve, beta 1', 'valve', 300, .017, 3.5, {"valveTypes": ["ball"], "boreRatio": 1.0}, {}],
	['valve-diaphragm', 'Dam diaphragm valve', 'valve', 1000, .69, 4.9, {"valveTypes": ["diaphragm"]}, {}],
	['valve-check-swing', 'Swing check valve', 'valve', 1500, .46, 4, {"valveTypes": ["check"]}, {}],
	['valve-check-lift', 'Lift check valve', 'valve', 2000, 2.85, 3.8, {"valveTypes": ["check"]}, {}],
];

export const threeKCatalogue = immutableSnapshot(rows.map(([key, name, category, k1, kInfinity, kD, geometry, applicability], i) =>
	entry('threeK', key, name, category, { kind: 'threeK' as const, k1, kInfinity, kD, diameterUnit: 'in' as const }, i + 1,
		category === 'tee' ? [teeNote] : key === 'valve-check-swing' ? [checkVelocityNote(35)] : key === 'valve-check-lift' ? [checkVelocityNote(40)] : [], geometry, applicability)));
