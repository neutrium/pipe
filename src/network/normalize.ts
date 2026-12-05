import { assemblyInput, assemblyArray } from '../internal/assembly-input.js';
import type { PipeNetworkDefinition } from './types.js';
import { AssemblyIndex, normalizeNode, normalizePlacement } from './validation.js';
import { validateString } from '../internal/validation.js';
import { snapshotMetadata } from '../internal/readonly.js';
import { snapshotSegmentData } from '../pipes/segment-data.js';
import { PipeTypeError } from '../errors.js';
const snapshots = new WeakSet<object>();

/** Detach and validate physical topology without an assembly builder or catalogue lookup. */
export function normalizePipeNetworkDefinition(input: PipeNetworkDefinition): PipeNetworkDefinition
{
	if (input && typeof input === 'object' && snapshots.has(input))
	{
		return input;
	}

	input = assemblyInput(input, 'network', ['id', 'name', 'metadata', 'nodes', 'placements']);
	validateString(input.id, 'id');
	validateString(input.name, 'name');

	if (!Array.isArray(input.nodes) || !Array.isArray(input.placements))
	{
		throw new PipeTypeError('Expected nodes and placements arrays', { code: 'INVALID_INPUT', field: 'network', value: input });
	}

	const index = new AssemblyIndex(input.id);
	const nodes = assemblyArray(input.nodes, 'nodes').map(node => {
		const result = normalizeNode(node); index.addNode(result); return result;
	});
	const placements = assemblyArray(input.placements, 'placements').map(placement => {
		const result = normalizePlacement(placement); index.addPlacement(result); return result;
	});
	const metadata = input.metadata === undefined ? undefined : snapshotSegmentData(snapshotMetadata(input.metadata));
	const result = Object.freeze({ id: input.id, name: input.name, nodes: Object.freeze(nodes), placements: Object.freeze(placements),
		...(metadata === undefined ? {} : { metadata }) });
	snapshots.add(result);

	return result;
}
