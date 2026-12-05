import { PipeNetwork, PipeSegment, Port, Pump } from '../src/index.js';
import type { PipeDefinition } from '../src/index.js';

export interface SegmentOptions
{
	id: string;
	pipe: PipeDefinition;
	length: string;
	roughness: string;
	fittings: readonly string[];
	pump: boolean;
	pumpHead: string;
}
export interface AssemblyOptions extends Omit<SegmentOptions, 'id'> { elevation: string }

/** Build ordered runs and equipment through the public API and restore the saved data. */
export function buildNetwork(segments: readonly SegmentOptions[], elevation: string)
{
	if (segments.length === 0)
	{
		throw new Error('Add a pipe segment above, then add equipment to it.');
	}

	const network = new PipeNetwork({ id: 'demo-network', name: 'Pipe Explorer assembly' });
	let from = network.addNode({ id: 'supply', name: 'Supply', elevation: '0m' });

	const runs = segments.map((options, segmentIndex) => {
		const run = new PipeSegment({
			id: options.id,
			name: `Segment ${segmentIndex + 1}`,
			pipe: options.pipe,
			length: options.length,
			roughness: options.roughness
		});

		options.fittings.forEach((key, index) => run.addCatalogue(key, {
			id: `${options.id}-fitting-${index + 1}`,
		}));

		if (options.pump)
		{
			const discharge = network.addNode({
				id: `${options.id}-discharge`,
				name: `Segment ${segmentIndex + 1} pump discharge`,
				elevation: '0m'
			});

			network.addComponent({ id: `${options.id}-pump`, name: `Segment ${segmentIndex + 1} pump`, definition: new Pump({
				inlet: Port.fromPipe(options.pipe),
				curve: [{ flow: '0L/s', head: options.pumpHead }, { flow: '10L/s', head: '0m' }],
			}), ports: { inlet: from, outlet: discharge } });

			from = discharge;
		}

		const last = segmentIndex === segments.length - 1;
		const to = network.addNode({
			id: last ? 'delivery' : `${options.id}-end`,
			name: last ? 'Delivery' : `Connection ${segmentIndex + 1}`,
			elevation: last ? elevation : '0m'
		});

		network.addSegment({ segment: run, from, to });
		from = to;

		return run;
	});

	const json = JSON.stringify(network, null, 2);

	return { runs, network, json, restored: PipeNetwork.fromJSON(json) };
}

export function buildAssembly(options: AssemblyOptions)
{
	const result = buildNetwork([{ ...options, id: 'run' }], options.elevation);

	return { ...result, run: result.runs[0]! };
}
