import { performance } from 'node:perf_hooks';
import { Pipe, PipeSegment, PipeNetwork, Valve, resolveComponentHydraulics } from '../dist/index.js';

const iterations = Number(process.env.BENCH_ITERATIONS ?? 1000);
const samples = Number(process.env.BENCH_SAMPLES ?? 5);
const batchSize = Number(process.env.BENCH_BATCH_SIZE ?? 10);
const sizes = (process.env.BENCH_SIZES ?? '100,1000,10000').split(',').map(Number);
if (![iterations, samples, batchSize, ...sizes].every(value => Number.isSafeInteger(value) && value > 0))
	throw new Error('BENCH_ITERATIONS, BENCH_SAMPLES, BENCH_BATCH_SIZE and comma-separated BENCH_SIZES must be positive integers');
const pipe = new Pipe('100mm', '5mm');
const valve = Object.freeze(Valve.fromPipe(pipe, { valveType: 'globe', catalogueKey: 'twoK/valve-globe' }));
const mutable = { ports: valve.ports, hydraulics: { ...valve.hydraulics } };
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// Setups and GC are excluded from timings. Each mutating operation gets a fresh
// fixture, so later samples do not measure a growing or already-edited network.
function measure(name, count, run, setup = () => undefined)
{

	for (let i = 0; i < Math.min(count, 3); i++)
	{
		run(setup());
	}

	const times = [], transient = [], retained = [];

	for (let sample = 0; sample < samples; sample++)
	{
		let fixtures = Array.from({ length: count }, setup);
		global.gc?.();
		const before = process.memoryUsage().heapUsed;
		const start = performance.now();
		let results = fixtures.map(run);
		times.push((performance.now() - start) / count);
		transient.push((process.memoryUsage().heapUsed - before) / count);
		global.gc?.();
		retained.push((process.memoryUsage().heapUsed - before) / count);

		// Keep both inputs and results live until after memory measurements.
		if (results.length !== count || fixtures.length !== count)
		{
			throw new Error('Invalid benchmark results');
		}

		results = undefined; fixtures = undefined;
	}

	console.log(JSON.stringify({ name, count, msPerOperation: median(times), heapGrowthBytesPerOperation: median(transient),
		retainedBytesPerOperation: global.gc ? median(retained) : null }));
}

console.log(JSON.stringify({ benchmark: 'hydraulic-assembly', node: process.version, iterations, samples, sizes, batchSize, explicitGC: Boolean(global.gc) }));
measure('resolve / trusted valve', iterations, () => resolveComponentHydraulics(valve));
measure('resolve / mutable characteristics', iterations, () => resolveComponentHydraulics(mutable));

// Reuse a curve-bearing definition across placements; definition construction is
// excluded so this measures attachment and replacement rather than curve setup.
const curveValve = Valve.fromPipe(pipe, { valveType: 'gate', characteristic: {
	kind: 'k', referencePort: 'inlet', definition: { kind: 'interpolation', method: 'linear',
		points: Array.from({ length: 100 }, (_, i) => [i / 99, 100 - i]) },
}, metadata: { labels: Array.from({ length: 100 }, (_, i) => ({ id: i })) } });

measure('segment / attach shared 100-point valve', iterations,
	s => s.addComponent({ definition: curveValve }), () => new PipeSegment({ pipe, length: '10m' }));
const populated = new PipeSegment({ id: 'populated', pipe, length: '10m' });

for (let i = 0; i < 100; i++)
{
	populated.addComponent({ id: 'inline-' + i, definition: curveValve });
}

const populatedDefinition = populated.toDefinition();

function populatedNetwork()
{
	const n = new PipeNetwork();
	const from = n.addNode({ name: 'A', elevation: '0m' });
	const to = n.addNode({ name: 'B', elevation: '0m' });
	n.addSegment({ segment: populatedDefinition, from, to });
	return n;
}

const replacementCount = Math.max(1, Math.floor(iterations / 100));
measure('segment / replace same-ID 100-valve snapshot', replacementCount,
	n => n.replaceSegment('populated', populatedDefinition), populatedNetwork);
measure('segment / replace one of 100 inline valves', replacementCount,
	n => n.replaceComponent('inline-0', { definition: curveValve }), populatedNetwork);


for (const size of sizes)
{
	const count = Math.max(1, Math.floor(iterations / size));
	const segments = Array.from({ length: size }, (_, i) => new PipeSegment({ id: 'segment-' + i, pipe, length: '10m' }).toDefinition());

	function network(withSegments = true)
	{
		const result = new PipeNetwork({ id: 'network' });

		for (let i = 0; i <= size; i++)
		{
			result.addNode({ id: 'node-' + i, name: String(i), elevation: '0m' });
		}

		for (let i = 0; i < size; i++)
		{
			const inlet = 'node-' + i, outlet = 'node-' + (i + 1);

			if (withSegments)
			{
				result.addSegment({ segment: segments[i], from: inlet, to: outlet });
			}
			else
			{
				result.addComponent({ id: 'valve-' + i, name: 'Globe', definition: valve, ports: { inlet, outlet } });
			}
		}
		return result;
	}

	const setup = () => network();
	const prefix = size + ' placements / ';
	measure(prefix + 'construct shared valves', count, () => network(false));
	measure(prefix + 'construct shared segments', count, setup);
	measure(prefix + 'first snapshot', count, n => n.toDefinition(), setup);
	const cached = network(); cached.toDefinition(); void cached.nodes; void cached.placements;
	measure(prefix + 'cached snapshot', iterations, () => cached.toDefinition());
	measure(prefix + 'cached views', iterations, () => { void cached.nodes; return cached.placements; });
	measure(prefix + 'replace one node', count, n => n.replaceNode('node-0', { name: 'Raised', elevation: '1m' }), setup);
	const edits = Array.from({ length: Math.min(batchSize, size) }, (_, i) => ({ type: 'replaceNode', id: 'node-' + i, options: { name: 'Raised', elevation: '1m' } }));
	measure(prefix + `batch replace ${edits.length} nodes`, count, n => n.edit(edits), setup);
	const componentEdits = Array.from({ length: Math.min(batchSize, size) }, (_, i) => ({ type: 'replaceComponent', id: 'valve-' + i, options: { definition: valve, name: 'Updated' } }));
	measure(prefix + `batch replace ${componentEdits.length} components`, count, n => n.edit(componentEdits), () => network(false));
	measure(prefix + 'encode JSON', count, () => JSON.stringify(cached));
	const json = JSON.stringify(cached);
	measure(prefix + 'decode JSON', count, () => PipeNetwork.fromJSON(json));
}
