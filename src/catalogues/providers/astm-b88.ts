import { ASTM_B88_Tube } from '../../pipes/ASTM_B88_Tube.js';
import { validateOptions } from '../../internal/options.js';
import type { PipeCatalogueProvider } from '../core.js';

/** Focused provider loading only the ASTM_B88_Tube dimensional table. */
export const astmB88Provider: PipeCatalogueProvider = Object.freeze({
	method: 'ASTM_B88_Tube',
	create(size, options) {
		validateOptions(options, ['type']);
		return new ASTM_B88_Tube(size, options.type as 'K' | 'L' | 'M');
	},
} satisfies PipeCatalogueProvider);
