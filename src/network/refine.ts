import type { ComponentDefinition } from '../components/Component.js';
import type { Quantity } from '@neutrium/quantity';
import type { SegmentComponent } from '../pipes/PipeSegmentDefinition.js';
import { normalizePipeSegmentDefinition } from '../pipes/normalizePipeSegmentDefinition.js';
import { nonNegativeLength } from '../validation.js';
import { validateString } from '../internal/validation.js';
import { PipeTypeError, PipeRangeError } from '../errors.js';
import { fields, identity, normalizeNode, normalizePlacement } from './validation.js';
import type { PipeNetworkSegment, PipeNetworkComponent, PipeNetworkSplitOptions, PipeNetworkSplitResult,
	PipeNetworkExposeOptions, PipeNetworkExposeResult, PipeNetworkRefinementMapping, PipeNetworkSegmentCut } from './types.js';

function lengths(original: PipeNetworkSegment, input: string | Quantity): readonly [Quantity, Quantity]
{
	const upstream = nonNegativeLength(input, 'upstreamLength');

	if (upstream.gt(original.segment.length))
	{
		throw new PipeRangeError('Upstream length exceeds the segment length', {
			code: 'INVALID_LENGTH', field: 'upstreamLength', value: input,
		});
	}

	const downstream = nonNegativeLength(original.segment.length.sub(upstream), 'downstreamLength');

	if (!upstream.add(downstream).eq(original.segment.length))
	{
		throw new PipeRangeError('Split lengths must conserve the original straight-pipe length', {
			code: 'INVALID_LENGTH', field: 'upstreamLength', value: input,
		});
	}

	return [upstream, downstream];
}

function componentIndex(original: PipeNetworkSegment, id: string, field: string): number
{
	validateString(id, field);
	const index = original.segment.components.findIndex(item => item.id === id);

	if (index < 0)
	{
		throw new PipeTypeError('Expected an inline component of this segment', { code: 'INVALID_COMPONENT', field, value: id });
	}

	return index;
}

function boundary(original: PipeNetworkSegment, cut: PipeNetworkSegmentCut): number
{
	fields(cut, ['beforeComponent', 'afterComponent', 'componentIndex'], 'cut');

	if (Object.keys(cut).length !== 1)
	{
		throw new PipeTypeError('Specify exactly one component boundary', { code: 'INVALID_INPUT', field: 'cut', value: cut });
	}

	if (Object.hasOwn(cut, 'beforeComponent'))
	{
		return componentIndex(original, cut.beforeComponent!, 'cut.beforeComponent');
	}

	if (Object.hasOwn(cut, 'afterComponent'))
	{
		return componentIndex(original, cut.afterComponent!, 'cut.afterComponent') + 1;
	}

	const index = cut.componentIndex;

	if (!Number.isSafeInteger(index) || index! < 0 || index! > original.segment.components.length)
	{
		throw new PipeRangeError('Component boundary must be an integer from zero through component count', { code: 'INVALID_INPUT', field: 'cut.componentIndex', value: index });
	}

	return index!;
}

function downstreamIdentity(original: PipeNetworkSegment, options: PipeNetworkSplitOptions['downstream'])
{
	const value = options === undefined ? {} : options;
	fields(value, ['id', 'name'], 'downstream');

	return identity(value.id, value.name === undefined ? `${original.name} (downstream)` : value.name);
}

function segment(original: PipeNetworkSegment, label: { id: string; name: string }, length: Quantity,
	components: readonly SegmentComponent[], inlet: string, outlet: string): PipeNetworkSegment
{
	const definition = normalizePipeSegmentDefinition({ ...original.segment, id: label.id, name: label.name, length, components });
	return normalizePlacement({ kind: 'segment', id: label.id, name: label.name, segment: definition, ports: { inlet, outlet } }) as PipeNetworkSegment;
}

function mapping(original: PipeNetworkSegment, upstream: PipeNetworkSegment, downstream: PipeNetworkSegment, exposed?: string): PipeNetworkRefinementMapping
{
	const before = new Set(upstream.segment.components.map(item => item.id));

	return Object.freeze({
		originalSegmentId: original.id,
		segmentIds: Object.freeze([upstream.id, downstream.id] as const),
		components: Object.freeze(original.segment.components.map(item => Object.freeze({
			componentId: item.id,
			segmentId: item.id === exposed ? null : before.has(item.id) ? upstream.id : downstream.id
		})))
	});
}

/** Build a complete candidate; PipeNetwork validates global constraints and commits once. */
export function prepareSplit(original: PipeNetworkSegment, options: PipeNetworkSplitOptions): PipeNetworkSplitResult
{
	fields(options, ['upstreamLength', 'cut', 'node', 'downstream'], 'split');
	const [before, after] = lengths(original, options.upstreamLength);
	const index = boundary(original, options.cut);
	const node = normalizeNode(options.node);
	const label = downstreamIdentity(original, options.downstream);
	const upstream = segment(original, original, before, original.segment.components.slice(0, index), original.ports.inlet, node.id);
	const downstream = segment(original, label, after, original.segment.components.slice(index), node.id, original.ports.outlet);

	return Object.freeze({ upstream, node, downstream, mapping: mapping(original, upstream, downstream) });
}

/** Expose an inline component's physical ports without changing its definition or placement identity. */
export function prepareExposure(original: PipeNetworkSegment, id: string, options: PipeNetworkExposeOptions): PipeNetworkExposeResult
{
	fields(options, ['upstreamLength', 'nodes', 'downstream'], 'expose');
	const index = componentIndex(original, id, 'componentId'), item = original.segment.components[index]!;
	const [before, after] = lengths(original, options.upstreamLength);
	fields(options.nodes, ['upstream', 'downstream'], 'nodes');
	const nodes = Object.freeze({ upstream: normalizeNode(options.nodes.upstream), downstream: normalizeNode(options.nodes.downstream) });
	const label = downstreamIdentity(original, options.downstream);
	const upstream = segment(original, original, before, original.segment.components.slice(0, index), original.ports.inlet, nodes.upstream.id);
	const downstream = segment(original, label, after, original.segment.components.slice(index + 1), nodes.downstream.id, original.ports.outlet);
	const flowPath = item.orientation === 'reverse' ? ['outlet', 'inlet'] as const : ['inlet', 'outlet'] as const;

	if (item.selection?.flowPath && item.selection.flowPath.some((port, i) => port !== flowPath[i]))
	{
		throw new PipeTypeError('Selected flow path conflicts with inline orientation', { code: 'INVALID_PORT', field: 'component.selection.flowPath', value: item.selection.flowPath });
	}

	// Inline fitting evaluation uses the run direction. Preserve that implicit choice when moving to a standalone loss/valve placement.
	// Pump/custom performance owns its port direction and must not receive an invented selection.
	const selection = !item.definition.performance || item.definition.performance.kind === 'valve' ? { ...item.selection, flowPath } : item.selection;
	const component = normalizePlacement({ kind: 'component', id: item.id, name: item.name, definition: item.definition as ComponentDefinition,
		ports: { [flowPath[0]]: nodes.upstream.id, [flowPath[1]]: nodes.downstream.id },
		...(selection === undefined ? {} : { selection }) }) as PipeNetworkComponent;

	return Object.freeze({ upstream, component, nodes, downstream, mapping: mapping(original, upstream, downstream, item.id) });
}
