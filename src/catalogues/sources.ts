import { freezeDefinition as immutableSnapshot } from '../internal/readonly.js';
import type { CatalogueEntry, FittingCategory, LossSource, CatalogueGeometry, LossApplicability } from '../losses/types.js';

const base = 'https://neutrium.net/articles/fluid-flow/pressure-loss-from-fittings-';
const revision = '2026-10-24';

function source(title: string, slug: string, section: string): LossSource
{
	return {
		title: `Pressure Loss from Fittings - ${title}`,
		url: `${base}${slug}/`,
		section,
		accessed: revision,
		revision
	};
}

/** Primary sources; numeric coefficients are transcribed, not fitted or inferred. */
export const lossSources = immutableSnapshot({
	threeK: source('3K Method', '3k-method', 'Table of 3K Coefficients'),
	twoK: source('2K Method', '2k-method', 'Values of K1 and K∞ for Various Fitting Types'),
	equivalentLength: source('Equivalent Length Method', 'equivalent-length-method', 'Values for the Equivalent Length of Pipe for Various Fittings'),
	fixedK: source('Excess Head (K) Method', 'excess-head-k-method', 'Values of K for Various Fitting Types'),
	areaChange: source('Expansion and Reduction in Pipe Size', 'expansion-and-reduction-in-pipe-size', 'Calculation of K-values for Pipe Size Changes'),
});

export function entry<M>(
	method: keyof typeof lossSources,
	slug: string, name: string,
	category: FittingCategory,
	loss: M,
	tableRow?: number,
	notes: readonly string[] = [],
	geometry?: CatalogueGeometry,
	applicability?: LossApplicability): CatalogueEntry<M>
{
	return {
		catalogueKey: `${method}/${slug}`,
		name,
		category,
		loss,
		source: { ...lossSources[method], ...(tableRow === undefined ? {} : { tableRow }) },
		notes, ...(geometry === undefined ? {} : { geometry }), ...(applicability === undefined ? {} : { applicability })
	};
}

export const checkVelocityNote = (factor: number) =>
	`Source condition: Vmin = ${factor}/sqrt(density in lbm/ft³). The table does not state the velocity unit; verify valve applicability before using this coefficient.`;
export const teeNote = 'A single flow path through a tee; this is not a coupled dividing/combining-flow junction model.';
