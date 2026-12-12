import type { HydraulicSelection } from '../losses/types.js';
import type { SegmentComponent } from './PipeSegmentDefinition.js';
import { normalizeHydraulicSelection } from '../losses/selection.js';
import { validateOptions } from '../internal/options.js';
import { PipeTypeError } from '../errors.js';

/** A selection oriented along a segment's inlet-to-outlet direction. */
export type OrientedSegmentSelection = HydraulicSelection & {
	readonly flowPath: readonly [string, string];
};

/**
 * Resolve an inline placement's orientation and check its optional selected path.
 * Does not resolve a loss law or require performance data. Pump/custom performance
 * retains its own reference direction; this result describes physical placement.
 */
export function resolveSegmentComponentOrientation(
	placement: Pick<SegmentComponent, 'orientation' | 'selection'>,
): OrientedSegmentSelection
{
	// Accept full SegmentComponent handles as well as the minimal structural input.
	validateOptions(placement, ['id', 'name', 'definition', 'orientation', 'selection']);
	if (placement.orientation !== 'forward' && placement.orientation !== 'reverse')
	{
		throw new PipeTypeError('Expected forward or reverse', {
			code: 'INVALID_INPUT', field: 'orientation', value: placement.orientation,
		});
	}

	const selection = normalizeHydraulicSelection(placement.selection === undefined ? {} : placement.selection,
		{ inlet: undefined, outlet: undefined });
	const flowPath: readonly [string, string] = Object.freeze(placement.orientation === 'reverse'
		? ['outlet', 'inlet'] : ['inlet', 'outlet']);

	if (selection.flowPath?.some((port, index) => port !== flowPath[index]))
	{
		throw new PipeTypeError('Selected flow path conflicts with inline orientation', {
			code: 'INVALID_PORT', field: 'selection.flowPath', value: selection.flowPath,
		});
	}

	return Object.freeze({ ...selection, flowPath });
}
