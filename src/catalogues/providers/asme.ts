import { ASME_B36_10_Pipe } from '../../pipes/ASME_B36_10_Pipe.js';
import { validateOptions } from '../../internal/options.js';
import type { PipeCatalogueProvider } from '../core.js';

/** Focused provider loading only the ASME_B36_10_Pipe dimensional table. */
export const asmePipeProvider: PipeCatalogueProvider = Object.freeze({
	method: 'ASME_B36_10_Pipe',
	create(size, options) {
		validateOptions(options, ['schedule']);
		return new ASME_B36_10_Pipe(size, options.schedule as string | number);
	},
} satisfies PipeCatalogueProvider);
