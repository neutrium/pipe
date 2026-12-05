import { ASTM_B88M_Tube } from '../../pipes/ASTM_B88M_Tube.js';
import { validateOptions } from '../../internal/options.js';
import type { PipeCatalogueProvider } from '../core.js';

/** Focused provider loading only the ASTM_B88M_Tube dimensional table. */
export const astmB88MProvider: PipeCatalogueProvider = Object.freeze({
	method: 'ASTM_B88M_Tube',
	create(size, options) {
		validateOptions(options, ['type']);
		return new ASTM_B88M_Tube(size, options.type as 'A' | 'B' | 'C');
	},
} satisfies PipeCatalogueProvider);
