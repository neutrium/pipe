import { freezeDefinition as immutableSnapshot } from '../internal/readonly.js';
import { entry } from './sources.js';
import type { AreaChangeKind } from '../losses/types.js';

const rows: readonly (readonly [AreaChangeKind, string, string])[] = [
	['squareReduction', 'square-reduction', 'Square Reduction'],
	['taperedReduction', 'tapered-reduction', 'Tapered Reduction'],
	['roundedReduction', 'rounded-reduction', 'Rounded Pipe Reducer'],
	['thinOrifice', 'thin-orifice', 'Thin Sharp Orifice'],
	['thickOrifice', 'thick-orifice', 'Thick Orifice'],
	['squareExpansion', 'square-expansion', 'Square Expansion'],
	['taperedExpansion', 'tapered-expansion', 'Tapered Expansion'],
	['roundedExpansion', 'rounded-expansion', 'Rounded Pipe Reducer (as expansion)'],
];

export const areaChangeCatalogue = immutableSnapshot(rows.map(([kind, key, section]) => {
	const data = entry('areaChange', key, section, 'areaChange', { kind });
	return { ...data, source: { ...data.source, section } };
}));
