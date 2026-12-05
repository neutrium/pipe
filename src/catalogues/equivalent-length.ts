import { freezeDefinition as immutableSnapshot } from '../internal/readonly.js';
import { checkVelocityNote, entry, teeNote, lossSources } from './sources.js';
import type { FittingCategory, CatalogueGeometry, LossApplicability } from '../losses/types.js';

// Null means the source cell is blank. It is not a zero or a value to interpolate.
const rows: readonly (readonly [string, string, FittingCategory, number | null, CatalogueGeometry, LossApplicability])[] = [
	['elbow-90-threaded-r1', '90° threaded elbow, R/D 1', 'elbow', 30, {"connections": ["threaded"], "angle": 90, "bendRadiusRatio": 1.0}, {}],
	['elbow-90-threaded-r1.5', '90° threaded elbow, R/D 1.5', 'elbow', 16, {"connections": ["threaded"], "angle": 90, "bendRadiusRatio": 1.5}, {}],
	['elbow-90-flanged-r1', '90° flanged/welded elbow, R/D 1', 'elbow', 20, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 1.0}, {}],
	['elbow-90-flanged-r2', '90° flanged/welded elbow, R/D 2', 'elbow', 17, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 2.0}, {}],
	['elbow-90-flanged-r4', '90° flanged/welded elbow, R/D 4', 'elbow', 14, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 4.0}, {}],
	['elbow-90-flanged-r6', '90° flanged/welded elbow, R/D 6', 'elbow', 12, {"connections": ["flanged", "welded"], "angle": 90, "bendRadiusRatio": 6.0}, {}],
	['elbow-90-miter-1', '90° mitred elbow, one 90° weld', 'elbow', 60, {"angle": 90}, {}],
	['elbow-90-miter-2', '90° mitred elbow, two 45° welds', 'elbow', 15, {"angle": 90}, {}],
	['elbow-90-miter-3', '90° mitred elbow, three 30° welds', 'elbow', 8, {"angle": 90}, {}],
	['elbow-45-threaded-r1', '45° threaded elbow, R/D 1', 'elbow', 16, {"connections": ["threaded"], "angle": 45, "bendRadiusRatio": 1.0}, {}],
	['elbow-45-threaded-r1.5', '45° threaded elbow, R/D 1.5', 'elbow', null, {"connections": ["threaded"], "angle": 45, "bendRadiusRatio": 1.5}, {}],
	['elbow-45-miter-1', '45° mitred elbow, one 45° weld', 'elbow', 15, {"angle": 45}, {}],
	['elbow-45-miter-2', '45° mitred elbow, two 22.5° welds', 'elbow', 6, {"angle": 45}, {}],
	['bend-180-threaded-r1', '180° threaded return, R/D 1', 'elbow', 50, {"connections": ["threaded"], "angle": 180, "bendRadiusRatio": 1.0}, {}],
	['bend-180-flanged-r1', '180° flanged return, R/D 1', 'elbow', null, {"connections": ["flanged"], "angle": 180, "bendRadiusRatio": 1.0}, {}],
	['bend-180-r1.5', '180° return, R/D 1.5', 'elbow', null, {"angle": 180, "bendRadiusRatio": 1.5}, {}],
	['tee-branch-threaded-r1', 'Tee branch, threaded, R/D 1', 'tee', 60, {"connections": ["threaded"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-threaded-r1.5', 'Tee branch, threaded, R/D 1.5', 'tee', null, {"connections": ["threaded"], "bendRadiusRatio": 1.5, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-flanged-r1', 'Tee branch, flanged, R/D 1', 'tee', 20, {"connections": ["flanged"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-branch-stub', 'Tee branch, stub-in', 'tee', null, {"angle": 90, "flowPath": ["run1", "branch"]}, {}],
	['tee-run-threaded', 'Tee run, threaded, R/D 1', 'tee', 20, {"connections": ["threaded"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['tee-run-flanged', 'Tee run, flanged, R/D 1', 'tee', null, {"connections": ["flanged"], "bendRadiusRatio": 1.0, "angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['tee-run-stub', 'Tee run, stub-in', 'tee', null, {"angle": 90, "flowPath": ["run1", "run2"]}, {}],
	['valve-angle-45', '45° angle valve, beta 1', 'valve', 55, {"valveTypes": ["angle"], "boreRatio": 1.0}, {}],
	['valve-angle-90', '90° angle valve, beta 1', 'valve', 150, {"valveTypes": ["angle"], "boreRatio": 1.0}, {}],
	['valve-globe', 'Standard globe valve, beta 1', 'valve', 340, {"valveTypes": ["globe"], "boreRatio": 1.0}, {}],
	['valve-plug-branch', 'Plug valve, branch path', 'valve', 90, {"valveTypes": ["plug"]}, {}],
	['valve-plug-straight', 'Plug valve, straight path', 'valve', 18, {"valveTypes": ["plug"]}, {}],
	['valve-plug-three-way', 'Three-way plug valve, through path', 'valve', 30, {"valveTypes": ["plug"]}, {}],
	['valve-gate', 'Standard gate valve, beta 1', 'valve', 8, {"valveTypes": ["gate"], "boreRatio": 1.0}, {}],
	['valve-ball', 'Standard ball valve, beta 1', 'valve', 3, {"valveTypes": ["ball"], "boreRatio": 1.0}, {}],
	['valve-diaphragm', 'Dam diaphragm valve', 'valve', null, {"valveTypes": ["diaphragm"]}, {}],
	['valve-check-swing', 'Swing check valve', 'valve', 100, {"valveTypes": ["check"]}, {}],
	['valve-check-lift', 'Lift check valve', 'valve', 600, {"valveTypes": ["check"]}, {}],
	['hose-coupling', 'Simple full-bore hose coupling', 'joiner', 5, {}, {}],
];

export const equivalentLengthCatalogue = immutableSnapshot(rows.flatMap(([key, name, category, lengthToDiameter, geometry, applicability], i) =>
	lengthToDiameter === null ? [] : [entry('equivalentLength', key, name, category, { kind: 'equivalentLength' as const, lengthToDiameter }, i + 1,
		category === 'tee' ? [teeNote] : key === 'valve-check-swing' ? [checkVelocityNote(35)] : key === 'valve-check-lift' ? [checkVelocityNote(40)] :
			key === 'hose-coupling' ? ['Classified here as a joiner; the source lists the hose coupling under tees.'] : [], geometry, applicability)])
);

export const unavailableEquivalentLengths = immutableSnapshot(rows.flatMap(([key, name, , value], i) => value === null ? [{
	catalogueKey: `equivalentLength/${key}`, name, reason: 'No coefficient supplied in the source table.',
	source: { ...lossSources.equivalentLength, tableRow: i + 1 },
}] : []));
