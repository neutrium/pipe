import { PipeError } from '../errors.js';
import { validateString } from '../internal/validation.js';
import { threeKCatalogue } from './three-k.js';
import { twoKCatalogue } from './two-k.js';
import { equivalentLengthCatalogue } from './equivalent-length.js';
import { fixedKCatalogue } from './fixed-k.js';
import { areaChangeCatalogue } from './area-change.js';
import type { AreaChangeKind, CatalogueEntry } from '../losses/types.js';


/** All available fixed-K, 2K, 3K, and equivalent-length fitting entries. Area changes are listed separately. */
export const fittingCatalogue: readonly CatalogueEntry[] = Object.freeze([
	...threeKCatalogue, ...twoKCatalogue, ...equivalentLengthCatalogue, ...fixedKCatalogue,
]);
const fittings = new Map(fittingCatalogue.map(value => [value.catalogueKey, value]));
const areaChanges = new Map(areaChangeCatalogue.map(value => [value.catalogueKey, value]));

/**
 * Retrieve a fitting's coefficients, geometry, applicability, and source by its exact catalogue key.
 * Use {@link findFittings} to discover keys matching your equipment.
 * @throws `PipeError` with code `UNKNOWN_CATALOGUE_KEY` for an unknown or unavailable entry.
 */
export function getFitting(catalogueKey: string): CatalogueEntry
{
	validateString(catalogueKey, 'catalogueKey');
	const found = fittings.get(catalogueKey);

	if (!found)
	{
		throw new PipeError(`Unknown or unavailable fitting: ${catalogueKey}`, { code: 'UNKNOWN_CATALOGUE_KEY', field: 'catalogueKey', value: catalogueKey });
	}

	return found;
}

/**
 * Retrieve a reduction, expansion, or orifice correlation, for example `areaChange/tapered-reduction`.
 * The entry identifies the correlation; it does not calculate a loss coefficient or pressure drop.
 * @throws `PipeError` with code `UNKNOWN_CATALOGUE_KEY` for an unknown entry.
 */
export function getAreaChange(catalogueKey: string): CatalogueEntry<{ readonly kind: AreaChangeKind }>
{
	validateString(catalogueKey, 'catalogueKey');
	const found = areaChanges.get(catalogueKey);

	if (!found)
	{
		throw new PipeError(`Unknown area-change method: ${catalogueKey}`, { code: 'UNKNOWN_CATALOGUE_KEY', field: 'catalogueKey', value: catalogueKey });
	}

	return found;
}

export interface FittingSearch
{
	readonly category?: import('../losses/types.js').FittingCategory;
	readonly method?: import('../losses/types.js').FittingLossModel['kind'];
	readonly connection?: string;
	readonly angle?: number;
	readonly bendRadiusRatio?: number;
	readonly valveType?: string;
	readonly boreRatio?: number;
	readonly openingFraction?: number;
	readonly openingAngle?: number;
}

/**
 * Find fitting entries matching all supplied filters, or list all entries when no filters are supplied.
 * Filters match exact source-stated values; an unknown attribute never satisfies a filter.
 * Returns a read-only array, empty when no entries match. Opening cases are not interpolated.
 */
export function findFittings(query: FittingSearch = {}): readonly CatalogueEntry[]
{
	if (!query || typeof query !== 'object' || Array.isArray(query))
	{
		throw new PipeError('Expected search options', { code: 'INVALID_INPUT', field: 'query', value: query });
	}

	const allowed = ['category', 'method', 'connection', 'angle', 'bendRadiusRatio', 'valveType', 'boreRatio', 'openingFraction', 'openingAngle'];

	for (const key of Reflect.ownKeys(query))
	{
		if (typeof key !== 'string' || !allowed.includes(key))
		{
			throw new PipeError('Unknown filter', { code: 'INVALID_INPUT', field: 'query.' + String(key), value: query });
		}
	}

	for (const key of ['category', 'method', 'connection', 'valveType'] as const)
	{
		if (query[key] !== undefined) validateString(query[key], 'query.' + key);
	}

	for (const key of ['angle', 'bendRadiusRatio', 'boreRatio', 'openingFraction', 'openingAngle'] as const)
	{
		if (query[key] !== undefined && (typeof query[key] !== 'number' || !Number.isFinite(query[key]) || query[key] < 0))
		{
			throw new PipeError('Expected a finite nonnegative filter', { code: 'INVALID_INPUT', field: 'query.' + key, value: query[key] });
		}
	}

	return Object.freeze(fittingCatalogue.filter(entry =>
		(query.category === undefined || entry.category === query.category) &&
		(query.method === undefined || entry.loss.kind === query.method) &&
		(query.connection === undefined || entry.geometry?.connections?.includes(query.connection)) &&
		(query.valveType === undefined || entry.geometry?.valveTypes?.includes(query.valveType)) &&
		(['angle', 'bendRadiusRatio', 'boreRatio'] as const).every(key => query[key] === undefined || entry.geometry?.[key] === query[key]) &&
		(['openingFraction', 'openingAngle'] as const).every(key => query[key] === undefined || entry.applicability?.[key] === query[key])
	));
}
