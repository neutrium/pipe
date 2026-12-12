import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const repository = fileURLToPath(new URL('../', import.meta.url));
const catalogues = [
	['ASME_B36_10_Pipe', Class => Class.fromDN(100, 40), '102.2604mm', ['OD_DATA', 'WT_DATA']],
	['ASTM_B88_Tube', Class => new Class('1in', 'L'), '1.025in', ['NOMINAL_OD', 'OD_DATA', 'WT_DATA']],
	['ASTM_B88M_Tube', Class => new Class('22mm', 'B'), '19.8mm', ['OD_DATA', 'WT_DATA']],
	['ISO_11922_Pipe', Class => new Class('200mm', '10'), '176.2mm', ['SDR_DATA', 'NOMINAL_SIZE_DATA', 'WT_DATA']],
	['BWG_Tube', Class => new Class('1in', '16'), '0.87in', ['BWG_DATA']],
];

function assertFrozenGraph(value)
{
	if(value === null || typeof value !== 'object')
	{
		return;
	}

	assert.ok(Object.isFrozen(value), 'Retained catalogue data must be recursively frozen');

	for(const child of Object.values(value))
	{
		assertFrozenGraph(child);
	}
}

/** Test real package resolution and metadata, both in the checkout and an installed archive. */
export async function testTreeShaking(consumer = repository)
{
	const require = createRequire(join(consumer, 'package.json'));
	const packageRoot = dirname(require.resolve('@neutrium/pipe/package.json'));
	const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
	assert.equal(manifest.sideEffects, false, 'The published manifest must declare sideEffects: false');
	const results = [];

	async function bundle(symbol, subpath, expectedCatalogues = [], fixture)
	{
		const entry = join(consumer, '__tree_shaking_consumer__.js');
		// Only provide an in-memory consumer. Do not override package resolution,
		// moduleSideEffects, dependency externalization or bundler purity settings.
		const generated = await build({
			root: consumer, configFile: false, envFile: false, logLevel: 'silent',
			plugins: [{
				name: 'tree-shaking-consumer',
				resolveId(id) { if(id === entry) return id; },
				load(id) {
					if(id === entry) return `import { ${symbol} } from '@neutrium/pipe${subpath}'; export { ${symbol} }; ${fixture?.source ?? ''}`;
				},
			}],
			build: {
				write: false, minify: true, target: 'es2022',
				rolldownOptions: { input: entry, preserveEntrySignatures: 'strict', output: { format: 'es' } },
			},
		});
		const chunks = (Array.isArray(generated) ? generated : [generated])
			.flatMap(result => result.output).filter(output => output.type === 'chunk');
		assert.equal(chunks.length, 1, 'Each fixture must be a self-contained browser bundle');
		const chunk = chunks[0];
		assert.deepEqual(chunk.imports, []);
		assert.deepEqual(chunk.dynamicImports, []);
		const retained = Object.entries(chunk.modules)
			.filter(([, module]) => module.renderedLength > 0)
			.map(([id]) => relative(packageRoot, id).replaceAll('\\', '/'));
		const retainedCatalogues = catalogues.map(([name]) => name)
			.filter(name => retained.includes(`dist/pipes/${name}.js`));
		assert.deepEqual(retainedCatalogues.sort(), [...expectedCatalogues].sort(), `${symbol}${subpath}: unexpected catalogue retention`);
		assert.ok(!retained.some(id => id.endsWith('@neutrium/math/dist/engine.js')),
			'Physical definitions must exclude math evaluation and regression algorithms');

		if (symbol === 'normalizePipeSegmentDefinition' || symbol === 'resolveSegmentComponentOrientation' || symbol === 'reducerTaperAngle' || symbol === 'PipeNetwork') {
			assert.ok(!retained.some(id => /^dist\/catalogues\//.test(id)), 'Structural helpers must exclude loss catalogues');
			assert.ok(!retained.includes('dist/pipes/PipeSegment.js'), 'Structural helpers must exclude the builder');
		}
		if(symbol === 'finiteNumber')
		{
			assert.ok(!retained.some(id => /^dist\/(pipes|connections|components|fittings|valves)\//.test(id)), 'Scalar validation must exclude geometry and components');
			assert.ok(!Object.keys(chunk.modules).some(id => /node_modules\/@neutrium\/(quantity|decimal)\//.test(id) && chunk.modules[id].renderedLength > 0), 'Scalar validation must exclude Quantity and Decimal');
		}

		if(symbol === 'Pipe')
		{
			assert.ok(retained.includes('dist/pipes/Pipe.js'));
			assert.ok(!retained.includes('dist/pipes/PipeComponent.js'), 'Pipe must exclude its component adapter');
			assert.ok(!retained.includes('dist/pipes/PipeSegment.js'), 'Pipe must exclude segment assembly');
			assert.ok(!retained.some(id => /^dist\/(connections|components|fittings|valves)\//.test(id)), 'Pipe must exclude components');
		}
		if(symbol === 'Port')
		{
			assert.ok(!retained.some(id => /^dist\/(pipes|components|fittings|valves)\//.test(id)), 'Port must exclude pipes and components');
		}
		if(fixture)
		{
			const featureModules = retained.filter(id => /^dist\/(pipes|connections|components|fittings|valves)\//.test(id));
			assert.deepEqual(featureModules.sort(), [...fixture.modules].sort(), `${symbol}${subpath}: unexpected feature retention`);

			if (fixture.lossCatalogues)
			{
				const dataModules = ['fixed-k', 'two-k', 'three-k', 'equivalent-length', 'area-change']
					.filter(name => retained.includes(`dist/catalogues/${name}.js`));
				assert.deepEqual(dataModules.sort(), [...fixture.lossCatalogues].sort(), `${symbol}${subpath}: unexpected loss data retention`);
				assert.ok(!retained.includes('dist/catalogues/lookup.js'), 'Focused catalogues must exclude global lookup tables');
				assert.ok(!retained.includes('dist/pipes/PipeSegment.js'), 'Focused catalogues must exclude the convenience builder');
			}
		}

		if(symbol === 'PipeTypeError')
		{
			assert.ok(!Object.keys(chunk.modules).some(id => /node_modules\/@neutrium\/(quantity|decimal)\//.test(id) && chunk.modules[id].renderedLength > 0), 'Errors must exclude Quantity and Decimal');
		}

		// Execute the exact minified bundle; this also catches initialization removed
		// too aggressively by the metadata. There are no external runtime imports.
		const loaded = await import('data:text/javascript;base64,' + Buffer.from(chunk.code).toString('base64'));
		assert.deepEqual(Object.keys(loaded).sort(), (fixture ? [symbol, 'verify'] : [symbol]).sort());
		if(fixture) assert.equal(loaded.verify(), true, `${symbol}${subpath}: bundled behavior failed`);
		results.push({ import: `${symbol} from @neutrium/pipe${subpath}`, bytes: Buffer.byteLength(chunk.code), gzip: gzipSync(chunk.code).length });

		return loaded[symbol];
	}

	for(const subpath of ['', '/pipes'])
	{
		const Pipe = await bundle('Pipe', subpath);
		const pipe = new Pipe('100mm', '5mm');
		assert.equal(pipe.raw('mm').internalDiameter, 90);
		assert.ok(pipe.internalVolume('2m').gt('0m3'));
		assert.throws(() => { pipe.internalDiameter = null; }, TypeError);

		for(const [name, create, diameter, tables] of catalogues)
		{
			const Class = await bundle(name, subpath, [name]);
			const instance = create(Class);
			assert.ok(instance.internalDiameter.eq(diameter), `${name}: wrong bundled geometry`);

			for(const table of tables)
			{
				assertFrozenGraph(Class[table]);
				assert.throws(() => { Class[table] = {}; }, TypeError);
				assert.throws(() => { Class[table].extra = true; }, TypeError);
			}
		}
	}

	for(const subpath of ['', '/validation'])
	{
		const finiteNumber = await bundle('finiteNumber', subpath);
		assert.equal(finiteNumber(3), 3);
		assert.throws(() => finiteNumber(Infinity), error => error instanceof RangeError && error.field === 'value');
	}

	for(const subpath of ['', '/connections'])
	{
		const Port = await bundle('Port', subpath);
		const port = new Port({ internalDiameter: '20mm' });
		assert.ok(port.internalDiameter.eq('20mm'));
		assert.throws(() => { port.internalDiameter = null; }, TypeError);
	}

	const componentModules = ['dist/components/performance.js', 'dist/valves/performance.js', 'dist/components/Component.js', 'dist/connections/Port.js'];
	const twoPortModules = [...componentModules, 'dist/components/TwoPortComponent.js'];
	const portSetup = `import { Port } from '@neutrium/pipe/connections'; const port = new Port({ internalDiameter: '20mm' });`;
	const fixtures = [
		{
			symbol: 'Pump', subpath: '/pumps', modules: twoPortModules,
			source: `${portSetup} export function verify() {
				const pump = new Pump({ inlet: port, curve: {
					definition: { kind: 'polynomial', coefficients: [40, -3, -.5], domain: [0, 6] },
					flowScale: '10m3/h', headScale: '1m' } });
				return pump.performance.curve.definition.kind === 'polynomial' &&
					pump.performance.curve.flowScale.eq('10m3/h') && Object.isFrozen(pump.performance.curve.definition.coefficients);
			}`,
		},
		{
			symbol: 'PipeNetwork', subpath: '/network',
			modules: [...componentModules, 'dist/pipes/normalizePipeSegmentDefinition.js', 'dist/pipes/segment-data.js', 'dist/pipes/orientation.js'],
			source: `export function verify() {
				const assembly = new PipeNetwork({ name: 'Plant' });
				const a = assembly.addNode({ name: 'A', elevation: '-1m' });
				const restored = PipeNetwork.fromJSON(JSON.stringify(assembly));
				return restored.nodes[0].id === a.id && restored.nodes[0].elevation.eq('-1m');
			}`,
		},
		{
			symbol: 'resolveSegmentComponentOrientation', subpath: '/segments',
			modules: ['dist/pipes/orientation.js'],
			source: `export function verify() {
				const selection = resolveSegmentComponentOrientation({ orientation: 'reverse', selection: { model: 'pending' } });
				return selection.flowPath.join(',') === 'outlet,inlet' && selection.model === 'pending' &&
					Object.isFrozen(selection) && Object.isFrozen(selection.flowPath);
			}`,
		},
		{
			symbol: 'normalizePipeSegmentDefinition', subpath: '/segments',
			modules: [...componentModules, 'dist/pipes/normalizePipeSegmentDefinition.js', 'dist/pipes/segment-data.js', 'dist/pipes/Pipe.js'],
			source: `import { Pipe } from '@neutrium/pipe/pipes'; ${portSetup} export function verify() {
				const pipe = new Pipe('22mm', '1mm');
				const end = { internalDiameter: pipe.internalDiameter, outerDiameter: pipe.outerDiameter };
				const snapshot = normalizePipeSegmentDefinition({ id: 's', name: 'S', pipe, length: '1m', roughness: '.01mm', ports: { inlet: end, outlet: end }, components: [] });
				return normalizePipeSegmentDefinition(snapshot) === snapshot && snapshot.roughness.eq('.01mm');
			}`,
		},
		{
			symbol: 'reducerTaperAngle', subpath: '/geometry', modules: [],
			source: `import { Quantity } from '@neutrium/quantity'; export function verify() {
				const angle = reducerTaperAngle({ style: 'concentric', length: '100mm', ports: {
					inlet: { internalDiameter: new Quantity('100mm') }, outlet: { internalDiameter: new Quantity('50mm') } } });
				return Math.abs(Number(angle.to('rad').scalar) - 2 * Math.atan(.25)) < 1e-12;
			}`,
		},
		{
			symbol: 'PipeSegment', subpath: '/pipes',
			catalogues: catalogues.map(([name]) => name),
			modules: [...twoPortModules, ...catalogues.map(([name]) => `dist/pipes/${name}.js`), 'dist/pipes/catalogue.js', 'dist/pipes/PipeSegment.js', 'dist/pipes/SegmentBuilder.js', 'dist/pipes/normalizePipeSegmentDefinition.js', 'dist/pipes/segment-data.js', 'dist/fittings/Elbow.js', 'dist/pipes/PipeComponent.js', 'dist/pipes/Pipe.js', 'dist/valves/Valve.js'],
			source: `import { Pipe } from '@neutrium/pipe/pipes'; export function verify() {
				const segment = new PipeSegment({ pipe: new Pipe('25mm', '2mm'), length: '10m' });
				const item = segment.addValve({ id: 'isolation', valveType: 'ball' });
				const selected = PipeSegment.fromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40, length: '5m' });
				return selected.pipe.schedule === '40' && selected.length.eq('5m') && item.definition.ports.inlet.internalDiameter.eq('21mm') && segment.length.eq('10m') &&
					segment.components[0] === item && Object.isFrozen(item.definition) && Object.isFrozen(segment.components);
			}`,
		},
		{
			symbol: 'Component', subpath: '/components', modules: componentModules,
			source: `${portSetup} export function verify() {
				const component = new Component({ kind: 'custom', ports: { inlet: port }, metadata: { model: 'test' } });
				return component.ports.inlet === port && Object.isFrozen(component.ports) && Object.isFrozen(component.metadata);
			}`,
		},
		{
			symbol: 'TwoPortComponent', subpath: '/components', modules: twoPortModules,
			source: `${portSetup} export function verify() {
				const component = new TwoPortComponent({ kind: 'custom', inlet: port });
				return component.ports.inlet === port && component.ports.outlet === port && Object.isFrozen(component.ports);
			}`,
		},
		{
			symbol: 'Valve', subpath: '/valves', modules: [...twoPortModules, 'dist/valves/Valve.js'],
			source: `${portSetup} import { resolveComponentHydraulics } from '@neutrium/pipe/losses'; export function verify() {
				const valve = new Valve({ valveType: 'ball', inlet: port, boreDiameter: '15mm', hydraulics: {
					name: 'Test', loss: { kind: 'fixedK', k: 1 }, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] } });
				const resolved = resolveComponentHydraulics(valve);
				return resolved.direction === 'both' && resolved.loss === valve.hydraulics.loss && resolveComponentHydraulics(valve) === resolved &&
					valve.ports.inlet === port && valve.ports.outlet === port && valve.boreDiameter.eq('15mm') &&
					Object.getOwnPropertyDescriptor(valve, 'valveType').writable === false;
			}`,
		},
		{
			symbol: 'Elbow', subpath: '/fittings', modules: [...twoPortModules, 'dist/fittings/Elbow.js'],
			source: `${portSetup} export function verify() {
				const elbow = new Elbow({ port, angle: 45, bendRadius: '30mm' });
				return elbow.angle === 45 && elbow.ports.inlet === port && elbow.bendRadius.eq('30mm') &&
					Object.getOwnPropertyDescriptor(elbow, 'angle').writable === false;
			}`,
		},
		{
			symbol: 'PipeTypeError', subpath: '/errors', modules: [],
			source: `export function verify() {
				const error = new PipeTypeError('Invalid value', { code: 'INVALID_INPUT', field: 'value', value: null });
				return error instanceof TypeError && error.field === 'value' && Object.isFrozen(error.allowedValues) &&
					Object.getOwnPropertyDescriptor(error, 'code').writable === false;
			}`,
		},
	];
	for(const fixture of fixtures)
		for(const subpath of ['', fixture.subpath])
			await bundle(fixture.symbol, subpath, fixture.catalogues ?? [], fixture);

	await bundle('createPipeFromCatalogue', '/catalogues', catalogues.map(([name]) => name), {
		modules: [...componentModules, ...catalogues.map(([name]) => `dist/pipes/${name}.js`), 'dist/pipes/Pipe.js', 'dist/pipes/catalogue.js'],
		lossCatalogues: [],
		source: `export function verify() {
			const pipe = createPipeFromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40 });
			return pipe.dn === 100 && pipe.schedule === '40' && pipe.internalDiameter.eq('102.2604mm');
		}`,
	});

	await bundle('createComponentFromCatalogue', '/catalogues', [], {
		modules: [...twoPortModules, 'dist/fittings/Elbow.js', 'dist/fittings/Tee.js', 'dist/valves/Valve.js'],
		source: `${portSetup} export function verify() {
			const elbow = createComponentFromCatalogue('elbow-45-r1', { pipe: port, method: 'fixedK' });
			return elbow.angle === 45 && elbow.bendRadius.eq('20mm') &&
				elbow.hydraulics.catalogueKey === 'fixedK/elbow-45-r1' && Object.isFrozen(elbow.hydraulics.loss);
		}`,
	});

	const builderModules = [...twoPortModules, 'dist/pipes/SegmentBuilder.js', 'dist/pipes/PipeComponent.js',
		'dist/pipes/normalizePipeSegmentDefinition.js', 'dist/pipes/segment-data.js'];
	await bundle('Catalogue', '/catalogues/core', [], {
		modules: componentModules, lossCatalogues: [],
		source: `export function verify() { return new Catalogue().componentKeys.length === 0; }`,
	});
	await bundle('SegmentBuilder', '/segments', [], {
		modules: [...builderModules, 'dist/pipes/Pipe.js'], lossCatalogues: [],
		source: `import { Catalogue } from '@neutrium/pipe/catalogues/core';
			import { Pipe } from '@neutrium/pipe/pipes';
			import { Port } from '@neutrium/pipe/connections';
			export function verify() {
				const catalogue = new Catalogue({ components: [{ method: 'custom', keys: ['v'], create(key, { pipe }) {
					const port = Port.fromPipe(pipe); return { kind: 'custom', ports: { inlet: port, outlet: port } };
				} }], defaults: { componentMethod: 'custom' } });
				const run = new SegmentBuilder({ pipe: new Pipe('100mm', '5mm'), length: '1m', catalogue });
				run.addCatalogue('v');
				return SegmentBuilder.fromJSON(JSON.stringify(run)).components[0].definition.kind === 'custom';
			}`,
	});
	await bundle('SegmentBuilder', '/segments', ['ASME_B36_10_Pipe'], {
		modules: [...builderModules, 'dist/pipes/Pipe.js', 'dist/pipes/catalogue.js', 'dist/pipes/ASME_B36_10_Pipe.js'],
		lossCatalogues: ['two-k'],
		source: `import { Catalogue } from '@neutrium/pipe/catalogues/core';
			import { asmePipeProvider } from '@neutrium/pipe/catalogues/providers/asme';
			import { twoKProvider } from '@neutrium/pipe/catalogues/providers/two-k';
			export function verify() {
				const catalogue = new Catalogue({ pipes: [asmePipeProvider], components: [twoKProvider],
					defaults: { pipeMethod: 'ASME_B36_10_Pipe', componentMethod: 'twoK' } });
				const run = SegmentBuilder.fromCatalogue('100mm', { catalogue, schedule: 40, length: '1m' });
				const valve = run.addCatalogue('valve-globe');
				const restored = SegmentBuilder.fromJSON(JSON.stringify(run));
				return valve.definition.hydraulics.loss.kind === 'twoK' &&
					restored.pipe.internalDiameter.eq('102.2604mm') && restored.components.length === 1;
			}`,
	});

	console.table(results);
	console.log(`Tree-shaking and bundled initialization checks passed (${results.length} bundles).`);
}

if(process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
{
	await testTreeShaking();
}
