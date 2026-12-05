import type { Quantity } from '@neutrium/quantity';
import type { ASME_B36_10_Pipe } from '../pipes/ASME_B36_10_Pipe.js';
import type { ASTM_B88_Tube } from '../pipes/ASTM_B88_Tube.js';
import type { ASTMB88Type } from '../pipes/ASTM_B88_Tube.js';
import type { ASTM_B88M_Tube } from '../pipes/ASTM_B88M_Tube.js';
import type { ASTMB88MType } from '../pipes/ASTM_B88M_Tube.js';
import type { ISO_11922_Pipe } from '../pipes/ISO_11922_Pipe.js';
import type { PECompound, PressureRating } from '../pipes/ISO_11922_Pipe.js';
import type { BWG_Tube } from '../pipes/BWG_Tube.js';
import type { BWGGauge } from '../pipes/BWG_Tube.js';
import { builtInPipeCatalogue } from './built-in-pipes.js';

/** Select a dimensional catalogue and the designation needed to resolve its wall thickness. */
export type CataloguePipeOptions =
	| { method: 'ASME_B36_10_Pipe'; schedule: string | number }
	| { method: 'ASTM_B88_Tube'; type: ASTMB88Type }
	| { method: 'ASTM_B88M_Tube'; type: ASTMB88MType }
	| { method: 'ISO_11922_Pipe'; pressureRating: PressureRating; compound?: PECompound }
	| { method: 'BWG_Tube'; gauge: BWGGauge };

/** Concrete pipe class selected by a dimensional catalogue method. */
export type CataloguePipe<M extends CataloguePipeOptions['method'] = CataloguePipeOptions['method']> = {
	ASME_B36_10_Pipe: ASME_B36_10_Pipe;
	ASTM_B88_Tube: ASTM_B88_Tube;
	ASTM_B88M_Tube: ASTM_B88M_Tube;
	ISO_11922_Pipe: ISO_11922_Pipe;
	BWG_Tube: BWG_Tube;
}[M];

/**
 * Create a pipe cross-section using the selected dimensional catalogue's existing size policy.
 * @param size - Unit-bearing nominal size (ASME: mm for DN, in for NPS; B88: nominal inches;
 * B88M and ISO: nominal millimetres). For BWG this is the actual outer diameter.
 * @param options - Catalogue method and schedule, copper type, pressure rating or gauge.
 */
export function createPipeFromCatalogue<M extends CataloguePipeOptions['method']>(size: string | Quantity, options: Extract<CataloguePipeOptions, { method: M }> & { method: M }): CataloguePipe<M>;
export function createPipeFromCatalogue(size: string | Quantity, options: CataloguePipeOptions): CataloguePipe
{
	return builtInPipeCatalogue.createPipe(size, options) as CataloguePipe;
}
