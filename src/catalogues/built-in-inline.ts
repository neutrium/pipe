import { Catalogue } from './core.js';
import { pipeProviders } from './built-in-pipes.js';
import { builtInComponentProviders } from './built-in-providers.js';
import { createInlineComponentFromCatalogue } from './construct.js';

export const builtInInlineCatalogue = new Catalogue({
	pipes: pipeProviders,
	components: builtInComponentProviders(createInlineComponentFromCatalogue)
});
