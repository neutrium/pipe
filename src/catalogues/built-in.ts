import { Catalogue } from './core.js';
import { pipeProviders } from './built-in-pipes.js';
import { componentProviders } from './built-in-components.js';

/** All supported dimensional and fitting providers. Methods remain explicit; no loss method is assumed. */
export const builtInCatalogue = new Catalogue({ pipes: pipeProviders, components: componentProviders });
