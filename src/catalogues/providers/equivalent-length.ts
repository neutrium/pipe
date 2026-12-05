import { equivalentLengthCatalogue } from '../equivalent-length.js';
import { fittingProvider } from './fitting.js';

/** Focused provider for the equivalentLength fitting data. */
export const equivalentLengthProvider = fittingProvider('equivalentLength', equivalentLengthCatalogue);
