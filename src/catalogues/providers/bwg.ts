import { BWG_Tube } from '../../pipes/BWG_Tube.js';
import { validateOptions } from '../../internal/options.js';
import type { PipeCatalogueProvider } from '../core.js';

/** Focused provider loading only the BWG_Tube dimensional table. */
export const bwgProvider: PipeCatalogueProvider = Object.freeze({
	method: 'BWG_Tube',
	create(size, options) {
		validateOptions(options, ['gauge']);
		return new BWG_Tube(size, options.gauge as ConstructorParameters<typeof BWG_Tube>[1]);
	},
} satisfies PipeCatalogueProvider);
