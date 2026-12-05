import { twoKCatalogue } from '../two-k.js';
import { fittingProvider } from './fitting.js';

/** Focused provider for the twoK fitting data. */
export const twoKProvider = fittingProvider('twoK', twoKCatalogue);
