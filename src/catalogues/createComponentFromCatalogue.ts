import type { Tee } from '../fittings/Tee.js';
import type { Elbow } from '../fittings/Elbow.js';
import type { Valve } from '../valves/Valve.js';
import type { TwoPortComponent } from '../components/TwoPortComponent.js';
import { builtInComponentCatalogue } from './built-in-components.js';
import type { CatalogueComponentOptions } from './construct.js';
export type { CatalogueComponentOptions } from './construct.js';

/**
 * Create geometry and loss characteristics from a catalogue entry using a pipe's actual dimensions.
 * Supports elbows, valves, equal tees, joiners and meters. Unknown dimensions remain unspecified.
 * A tee retains three ports and only the loss path described by the selected row.
 * Area changes need explicit geometry and must be constructed separately.
 * @param catalogueKey - Component key, e.g. `valve-globe` with `options.method: 'twoK'`, or a full method/key.
 * @param options - Pipe dimensions, loss method and optional component details.
 * @throws PipeError for unknown keys, conflicting methods or ambiguous valve types.
 */
export function createComponentFromCatalogue(catalogueKey: string, options: CatalogueComponentOptions): Elbow | Valve | Tee | TwoPortComponent
{
	return builtInComponentCatalogue.createComponent(catalogueKey, options) as Elbow | Valve | Tee | TwoPortComponent;
}
