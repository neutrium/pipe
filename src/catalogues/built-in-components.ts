import { Catalogue } from './core.js';
import { Tee } from '../fittings/Tee.js';
import type { Elbow } from '../fittings/Elbow.js';
import type { Valve } from '../valves/Valve.js';
import type { TwoPortComponent } from '../components/TwoPortComponent.js';
import { prepareCatalogueComponent, constructInlineCatalogueComponent } from './construct.js';
import type { CatalogueComponentOptions } from './construct.js';
import { builtInComponentProviders } from './built-in-providers.js';

function constructCatalogueComponent(catalogueKey: string, options: CatalogueComponentOptions): Elbow | Valve | Tee | TwoPortComponent
{
	const prepared = prepareCatalogueComponent(catalogueKey, options);
	const { entry, port, nominalDiameter, metadata } = prepared;
	if (entry.category === 'tee') {
		return new Tee({ run: port, branchAngle: entry.geometry?.angle,
			catalogueKey: entry.catalogueKey, nominalDiameter, metadata });
	}
	return constructInlineCatalogueComponent(prepared);
}

export const componentProviders = builtInComponentProviders(constructCatalogueComponent);
export const builtInComponentCatalogue = new Catalogue({ components: componentProviders });
