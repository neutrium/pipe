import { fixedKCatalogue } from '../fixed-k.js';
import { fittingProvider } from './fitting.js';

/** Focused provider for the fixedK fitting data. */
export const fixedKProvider = fittingProvider('fixedK', fixedKCatalogue);
