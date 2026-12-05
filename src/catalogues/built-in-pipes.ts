import { Catalogue } from './core.js';
import { asmePipeProvider } from './providers/asme.js';
import { astmB88Provider } from './providers/astm-b88.js';
import { astmB88MProvider } from './providers/astm-b88m.js';
import { iso11922Provider } from './providers/iso-11922.js';
import { bwgProvider } from './providers/bwg.js';

export const pipeProviders = [asmePipeProvider, astmB88Provider, astmB88MProvider, iso11922Provider, bwgProvider];
export const builtInPipeCatalogue = new Catalogue({ pipes: pipeProviders });
