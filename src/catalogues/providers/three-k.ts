import { threeKCatalogue } from '../three-k.js';
import { fittingProvider } from './fitting.js';

/** Focused provider for the threeK fitting data. */
export const threeKProvider = fittingProvider('threeK', threeKCatalogue);
