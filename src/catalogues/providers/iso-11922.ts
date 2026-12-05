import { ISO_11922_Pipe } from '../../pipes/ISO_11922_Pipe.js';
import { validateOptions } from '../../internal/options.js';
import type { PipeCatalogueProvider } from '../core.js';

/** Focused provider loading only the ISO_11922_Pipe dimensional table. */
export const iso11922Provider: PipeCatalogueProvider = Object.freeze({
	method: 'ISO_11922_Pipe',
	create(size, options) {
		validateOptions(options, ['pressureRating', 'compound']);
		return new ISO_11922_Pipe(size, options.pressureRating as ConstructorParameters<typeof ISO_11922_Pipe>[1], options.compound as ConstructorParameters<typeof ISO_11922_Pipe>[2]);
	},
} satisfies PipeCatalogueProvider);
