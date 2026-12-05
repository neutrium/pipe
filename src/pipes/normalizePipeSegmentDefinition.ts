import { validateOptions } from '../internal/options.js';
import { assemblyInput, assemblyArray } from '../internal/assembly-input.js';
import type { PipeSegmentDefinition } from './PipeSegmentDefinition.js';
import { snapshotSegmentData } from './segment-data.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { validateObject, validateString, atField } from '../internal/validation.js';
import { validatePortDefinition } from '../internal/ports.js';
import { validatePipeDefinition } from '../internal/pipe-definition.js';
import { prepareSegmentComponent } from '../internal/segment-component.js';
import { segmentRoughness } from '../internal/segment-roughness.js';
import { nonNegativeLength } from '../validation.js';
import { snapshotMetadata } from '../internal/readonly.js';

// Only our detached, validated snapshots qualify. A frozen caller object or an
// appendable builder must still be validated and copied on every call.
const normalizedSegments = new WeakSet<object>();

/**
 * Validate and detach a structural segment or builder without constructing a
 * PipeSegment or looking up catalogue data. The result is immutable and retains
 * IDs, units, custom data and provenance. Passing a result back returns it unchanged.
 */
export function normalizePipeSegmentDefinition(input: PipeSegmentDefinition): PipeSegmentDefinition
{
	if (input && typeof input === 'object' && normalizedSegments.has(input))
	{
		return input;
	}

	input = assemblyInput(input, 'segment', ['id', 'name', 'pipe', 'length', 'roughness', 'ports', 'metadata', 'components']);
	const placements = assemblyArray(input.components, 'components');
	placements.forEach((placement, i) => atField(`components[${i}]`, () => validateOptions(placement, ['id', 'name', 'orientation', 'selection', 'definition'])));
	const value: PipeSegmentDefinition = snapshotSegmentData({ id: input.id, name: input.name, pipe: input.pipe,
		length: input.length, roughness: input.roughness, ports: input.ports,
		metadata: input.metadata, components: placements });

	validateString(value.id, 'id', 'INVALID_COMPONENT');
	validateString(value.name, 'name', 'INVALID_COMPONENT');
	validatePipeDefinition(value.pipe);

	const length = nonNegativeLength(value.length, 'length', 'Segment length');
	const roughness = segmentRoughness(value.roughness, value.pipe);

	validateObject(value.ports, 'ports');

	const inlet = validatePortDefinition(value.ports.inlet, 'ports.inlet');
	const outlet = validatePortDefinition(value.ports.outlet, 'ports.outlet');

	if (Object.keys(value.ports).length !== 2 || !inlet.internalDiameter.eq(value.pipe.internalDiameter) ||
		!outlet.internalDiameter.eq(value.pipe.internalDiameter) || inlet.connection !== outlet.connection ||
		JSON.stringify(inlet.nominalSize) !== JSON.stringify(outlet.nominalSize) ||
		!inlet.outerDiameter?.eq(value.pipe.outerDiameter) || !outlet.outerDiameter?.eq(value.pipe.outerDiameter)
	) {
		throw new PipeTypeError('Segment ports must describe the same uniform pipe', { code: 'INVALID_PORT', field: 'ports', value: value.ports });
	}

	if (value.metadata !== undefined)
	{
		snapshotMetadata(value.metadata);
	}

	if (!Array.isArray(value.components))
	{
		throw new PipeTypeError('Expected component placements', { code: 'INVALID_INPUT', field: 'components', value: value.components });
	}

	const ids = new Set([value.id]);
	const components = value.components.map(placement => {
		validateObject(placement, 'components');
		validateString(placement.id, 'components.id', 'INVALID_COMPONENT');
		validateString(placement.name, 'components.name', 'INVALID_COMPONENT');

		if (ids.has(placement.id))
		{
			throw new PipeRangeError('Component ID must be unique within the segment', { code: 'INVALID_COMPONENT', field: 'id', value: placement.id });
		}

		ids.add(placement.id);

		if (placement.orientation !== 'forward' && placement.orientation !== 'reverse')
		{
			throw new PipeTypeError('Restored placements require orientation', { code: 'INVALID_INPUT', field: 'components.orientation', value: placement.orientation });
		}

		return prepareSegmentComponent(placement, placement.id, value.ports);
	});

	const result = Object.freeze({ ...value, length, roughness, components: Object.freeze(components) });
	normalizedSegments.add(result);

	return result;
}
