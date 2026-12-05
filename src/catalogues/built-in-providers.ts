import type { ComponentCatalogueProvider } from './core.js';
import type { ComponentDefinition } from '../components/Component.js';
import type { CatalogueComponentOptions } from './construct.js';
import { fittingCatalogue } from './lookup.js';
import { validateOptions } from '../internal/options.js';

/** Shared provider selection for built-in factories and inline construction. */
export function builtInComponentProviders(create: (key: string, options: CatalogueComponentOptions) => ComponentDefinition): readonly ComponentCatalogueProvider[]
{
	return (['fixedK', 'twoK', 'threeK', 'equivalentLength'] as const).map(method => Object.freeze({
		method,
		keys: Object.freeze(fittingCatalogue.filter(entry => entry.loss.kind === method)
			.map(entry => entry.catalogueKey.slice(method.length + 1))),
		create(key, options) {
			validateOptions(options, ['pipe', 'valveType', 'nominalDiameter', 'metadata', 'connection', 'nominalSize']);
			return create(key, { ...options, method });
		},
	} satisfies ComponentCatalogueProvider));
}
