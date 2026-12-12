import assert from 'node:assert/strict';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Quantity } from '@neutrium/quantity';
import * as root from '@neutrium/pipe';
import * as pipes from '@neutrium/pipe/pipes';
import * as connections from '@neutrium/pipe/connections';
import * as components from '@neutrium/pipe/components';
import * as fittings from '@neutrium/pipe/fittings';
import * as valves from '@neutrium/pipe/valves';
import * as validation from '@neutrium/pipe/validation';
import * as losses from '@neutrium/pipe/losses';
import * as errors from '@neutrium/pipe/errors';
import * as segments from '@neutrium/pipe/segments';
import * as geometry from '@neutrium/pipe/geometry';
import * as network from '@neutrium/pipe/network';
import * as pumps from '@neutrium/pipe/pumps';
import { Catalogue } from '@neutrium/pipe/catalogues/core';
import { asmePipeProvider } from '@neutrium/pipe/catalogues/providers/asme';
import { twoKProvider } from '@neutrium/pipe/catalogues/providers/two-k';
import { builtInCatalogue } from '@neutrium/pipe/catalogues/built-in';
import { Curve } from '@neutrium/math';

const require = createRequire(import.meta.url);
const consumer = dirname(fileURLToPath(import.meta.url));
const packageDirectory = realpathSync(resolve(consumer, 'node_modules/@neutrium/pipe'));
// Allow pnpm's local store symlinks while rejecting links to the repository checkout.
const fromConsumer = relative(realpathSync(consumer), packageDirectory);
assert.ok(!isAbsolute(fromConsumer) && !fromConsumer.startsWith('..'),
	'The installed package must resolve inside the isolated consumer');
const manifestPath = require.resolve('@neutrium/pipe/package.json');
assert.equal(manifestPath, resolve(packageDirectory, 'package.json'));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const features = { pipes, connections, components, fittings, valves, validation, errors, losses, segments, geometry, network, pumps };
const directionPort = new connections.Port({ internalDiameter: '100mm' });
const directionComponent = new components.Component({ kind: 'custom', ports: { inlet: directionPort, outlet: directionPort },
    hydraulics: { name: 'Loss', referencePort: 'inlet', flowPath: ['inlet', 'outlet'], loss: { kind: 'fixedK', k: 2 } } });
assert.equal(losses.resolveComponentHydraulics(directionComponent).direction, 'both');
assert.equal(directionComponent.hydraulics.direction, undefined);
assert.equal(root.resolveSegmentComponentOrientation, segments.resolveSegmentComponentOrientation);
assert.equal(pipes.resolveSegmentComponentOrientation, segments.resolveSegmentComponentOrientation);
assert.deepEqual(segments.resolveSegmentComponentOrientation({ orientation: 'reverse' }), { flowPath: ['outlet', 'inlet'] });
assert.deepEqual(Object.keys(manifest.exports).sort(), ['.', './catalogues/core', './catalogues/built-in', './catalogues/providers/asme', './catalogues/providers/astm-b88', './catalogues/providers/astm-b88m', './catalogues/providers/iso-11922', './catalogues/providers/bwg', './catalogues/providers/fixed-k', './catalogues/providers/two-k', './catalogues/providers/three-k', './catalogues/providers/equivalent-length', './package.json', './catalogues', './catalogues/three-k', './catalogues/two-k', './catalogues/fixed-k', './catalogues/equivalent-length', './catalogues/area-change', ...Object.keys(features).map(name => './' + name)].sort());

for(const [subpath, entry] of Object.entries(manifest.exports))
{
	if(subpath === './package.json') continue;

	for(const target of [entry.types, entry.default])
	{
		assert.equal(typeof target, 'string');
		const installed = resolve(packageDirectory, target);
		const fromPackage = relative(packageDirectory, installed);
		assert.ok(!isAbsolute(fromPackage) && !fromPackage.startsWith('..'), 'Export must be inside the installed package');
		assert.ok(existsSync(installed), 'Missing packed export: ' + target);
	}

	assert.equal(require.resolve('@neutrium/pipe' + (subpath === '.' ? '' : subpath.slice(1))), resolve(packageDirectory, entry.default));
}
for(const feature of Object.values(features))
{
	for(const [name, value] of Object.entries(feature))
	{
		if (feature === segments && name === 'SegmentBuilder')
		{
			assert.ok(root.PipeSegment.prototype instanceof value);
		}
		else
		{
			assert.equal(root[name], value);
		}
	}
}

// Root exports and implementation boundaries are checked against the installed archive.
const publicNames = new Set(Object.values(features).flatMap(feature => Object.keys(feature)));
assert.deepEqual(Object.keys(root).sort(), [...publicNames].sort());
assert.deepEqual(Object.keys(validation).sort(), [
	'densityQuantity', 'finiteNumber', 'lengthQuantity', 'nonNegativeLength', 'positiveLength',
]);

for(const [create, diameter] of [
	[() => new pipes.Pipe('100mm', '5mm'), '90mm'],
	[() => pipes.ASME_B36_10_Pipe.fromDN(100, 40), '102.2604mm'],
	[() => new pipes.ASTM_B88_Tube('1in', 'L'), '1.025in'],
	[() => new pipes.ASTM_B88M_Tube('22mm', 'B'), '19.8mm'],
	[() => new pipes.ISO_11922_Pipe('200mm', '10'), '176.2mm'],
	[() => new pipes.BWG_Tube('1in', '16'), '0.87in'],
])
{
	assert.ok(create().internalDiameter.eq(diameter));
}

const pipe = new pipes.Pipe('100mm', '5mm');
const selectedCatalogue = new Catalogue({ pipes: [asmePipeProvider], components: [twoKProvider],
	defaults: { pipeMethod: 'ASME_B36_10_Pipe', componentMethod: 'twoK' } });
assert.ok(!('PipeSegment' in segments));
const lightRun = segments.SegmentBuilder.fromCatalogue('100mm', { catalogue: selectedCatalogue, schedule: 40, length: '12m' });
assert.equal(lightRun.addCatalogue('valve-globe').definition.hydraulics.loss.kind, 'twoK');
const lightRestored = segments.SegmentBuilder.fromJSON(JSON.stringify(lightRun), { catalogue: selectedCatalogue });
assert.equal(lightRestored.addCatalogue('valve-globe').definition.hydraulics.loss.kind, 'twoK');
assert.equal(lightRestored.components.length, 2);
assert.equal(Object.hasOwn(lightRun.toDefinition(), 'catalogue'), false);
assert.ok(builtInCatalogue.createPipe('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40 }).internalDiameter.eq('102.2604mm'));
assert.ok(pipe.internalVolume('2m').gt('0m^3'));
assert.equal(pipe.raw('mm').internalDiameter, 90);
const inlet = connections.Port.fromPipe(pipe);
const equationPump = new root.Pump({ inlet, curve: {
	definition: { kind: 'polynomial', coefficients: [40, -3, -.5], domain: [0, 6] },
	flowScale: '10m3/h', headScale: '1m',
} });
assert.equal(Curve.compile(equationPump.performance.curve.definition).curve.evaluate(2), 32);
const fittedPump = new root.Pump({ inlet, curve: {
	definition: { kind: 'fit', model: 'polynomial', degree: 2, points: [[0, 40], [2, 32], [4, 20]] },
	flowScale: '10m3/h', headScale: '1m',
} });
assert.ok(Math.abs(Curve.compile(fittedPump.performance.curve.definition).curve.evaluate(2) - 32) < 1e-10);
const outlet = new connections.Port({ internalDiameter: '50mm' });
const metadata = { supplier: { names: ['Example'] }, dimension: new Quantity('1mm') };
const custom = new components.Component({ kind: 'custom', ports: { inlet }, metadata });
metadata.supplier.names.push('Changed');
assert.deepEqual(custom.metadata.supplier.names, ['Example']);
assert.ok(Object.isFrozen(custom.metadata.supplier.names));
const twoPort = new components.TwoPortComponent({ kind: 'custom', inlet });
assert.equal(twoPort.ports.inlet, twoPort.ports.outlet);
assert.equal(new pipes.PipeComponent(pipe).pipe, pipe);
assert.equal(new fittings.Elbow({ port: inlet }).angle, 90);
assert.equal(new fittings.Tee({ run: inlet, branch: outlet }).ports.branch, outlet);
const junctionTee = new fittings.Tee({ run: inlet, hydraulicModels: {
	kind: 'junction', model: 'portResistance', version: 1, ports: ['run1', 'run2', 'branch'],
	parameters: { headBasis: 'piezometric', coefficients: {
		run1: { inflowK: 1, outflowK: 2 }, run2: { inflowK: 1, outflowK: 2 }, branch: { inflowK: 3, outflowK: 4 },
	} },
} });
assert.equal(junctionTee.hydraulicModels.version, 1);
assert.ok(Object.isFrozen(junctionTee.hydraulicModels.parameters.coefficients.branch));

assert.equal(new fittings.Reducer({ inlet, outlet }).style, 'concentric');
assert.equal(new valves.Valve({ valveType: 'ball', inlet }).valveType, 'ball');
const segment = new pipes.PipeSegment({ pipe, length: '10m', roughness: '.045mm' });
const installedValve = segment.addValve({ id: 'isolation', valveType: 'ball' });
assert.equal(installedValve.definition.valveType, 'ball');
assert.equal(segment.components[0], installedValve);
assert.ok(segment.length.eq('10m'));
assert.ok(valves.Valve.fromPipe(pipe, { valveType: 'globe' }).ports.inlet.internalDiameter.eq(pipe.internalDiameter));
const openingValve = valves.Valve.fromPipe(pipe, { valveType: 'globe', characteristic: {
	kind: 'kv', referenceDensity: '1000kg/m3', definition: { kind: 'polynomial', coefficients: [0, 40], domain: [0, 1] },
} });
assert.equal(openingValve.performance.kind, 'valve');
assert.ok(openingValve.performance.characteristic.referenceDensity.eq('1000kg/m3'));
assert.ok(Object.isFrozen(openingValve.performance.characteristic.definition));
assert.equal(root.normalizeValvePerformance, valves.normalizeValvePerformance);

assert.ok(validation.positiveLength('1in').eq('25.4mm'));
assert.ok(validation.nonNegativeLength('0mm').eq(0));
assert.equal(validation.finiteNumber(0.5), 0.5);
assert.ok(validation.lengthQuantity('20mm').eq('2cm'));
assert.ok(validation.densityQuantity('1000kg/m^3').gt(0));
assert.throws(() => new connections.Port({ internalDiameter: '1kg' }), error => errors.isPipeError(error) && error instanceof errors.PipeTypeError && error instanceof root.PipeTypeError);

for(const subpath of ['dist/index.js', 'src/index.ts', 'dist/internal/readonly.js',
	'dist/pipes/catalogue.js', 'internal/tableKeys', 'fittings/Elbow', 'valves/Valve.js'])
{
	assert.throws(() => require.resolve('@neutrium/pipe/' + subpath), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
}

console.log('All installed public entry points and representative behaviors passed.');

const { fittingCatalogue, getFitting, areaChangeCatalogue, createComponentFromCatalogue, createPipeFromCatalogue } = await import('@neutrium/pipe/catalogues');
assert.equal(fittingCatalogue.length, 141);
assert.equal(areaChangeCatalogue.length, 8);
const nominalPort = connections.Port.fromPipe(pipes.ASME_B36_10_Pipe.fromDN(100, 40));
const characterised = new fittings.Elbow({ port: nominalPort, catalogueKey: 'threeK/elbow-90-flanged-r2' });
assert.deepEqual(characterised.hydraulics.loss, getFitting('threeK/elbow-90-flanged-r2').loss);
assert.ok(characterised.hydraulics.nominalDiameter.eq('4 in'));
assert.ok(Object.isFrozen(characterised.hydraulics.source));
const catalogueValve = createComponentFromCatalogue('valve-gate', { pipe: nominalPort, method: 'threeK' });
assert.ok(catalogueValve instanceof valves.Valve);
assert.equal(catalogueValve.valveType, 'gate');
assert.equal(losses.resolveComponentHydraulics(catalogueValve).loss, catalogueValve.hydraulics.loss);
assert.equal(losses.resolveComponentHydraulics(catalogueValve).direction, 'both');
assert.throws(() => createComponentFromCatalogue('valve-globe', { pipe: nominalPort, method: 'twoK', boreDiameter: '70mm' }), { field: 'boreDiameter' });
const cataloguePlacement = segment.addCatalogue('elbow-45-r1', { method: 'fixedK' });
assert.equal(cataloguePlacement.definition.angle, 45);
assert.ok(cataloguePlacement.definition.bendRadius.eq(segment.pipe.internalDiameter));
const selectedPipe = createPipeFromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40 });
assert.ok(selectedPipe instanceof pipes.ASME_B36_10_Pipe);
const selectedRun = pipes.PipeSegment.fromCatalogue('100mm', { method: 'ASME_B36_10_Pipe', schedule: 40, length: '5m' });
assert.ok(selectedRun.pipe.internalDiameter.eq(selectedPipe.internalDiameter));
assert.ok(selectedRun.length.eq('5m'));
assert.equal(selectedRun.addCatalogue('valve-globe', { method: 'twoK' }).definition.valveType, 'globe');

const snapshot = segment.toDefinition();
const restored = pipes.PipeSegment.fromJSON(JSON.stringify(segment));
assert.equal(restored.id, snapshot.id);
assert.equal(restored.components[0].id, installedValve.id);
assert.equal(restored.components[0].name, installedValve.name);
const elbowPlacement = segment.addElbow({ name: 'Bend', catalogueKey: 'twoK/elbow-90-r1.5' });
assert.equal(elbowPlacement.definition.hydraulics.loss.kind, 'twoK');
assert.equal(losses.resolveComponentHydraulics(elbowPlacement.definition).loss.kind, 'twoK');

assert.equal(segments.normalizePipeSegmentDefinition(snapshot), snapshot);
assert.ok(restored.roughness.eq('.045mm'));
assert.ok(geometry.reducerTaperAngle(new fittings.Reducer({ inlet, outlet, length: '200mm' })).gt('0rad'));

const assembly = new network.PipeNetwork({ name: 'Plant' });
const a = assembly.addNode({ name: 'A', elevation: '0m' });
const b = assembly.addNode({ name: 'B', elevation: '-1m' });
assembly.addSegment({ segment, from: a, to: b });
assert.equal(assembly.placements[0].id, segment.id);
const physicalSnapshot = assembly.toDefinition();
assert.equal(network.normalizePipeNetworkDefinition(physicalSnapshot), physicalSnapshot);
assert.deepEqual(network.PipeNetwork.fromJSON(JSON.stringify(assembly)).toJSON(), assembly.toJSON());

const pump = new pumps.Pump({ inlet: nominalPort, curve: [{ flow: '0L/s', head: '20m' }, { flow: '10L/s', head: '10m' }], efficiency: .8 });
assert.equal(pump.performance.curve.definition.kind, 'interpolation');
assert.deepEqual(pump.performance.curve.definition.points, [['0', '20'], ['0.01', '10']]);
assert.ok(pump.performance.curve.flowScale.eq('1m3/s'));
assert.deepEqual(losses.normalizeHydraulicSelection({}, pump.ports), {});


const editableAssembly = new network.PipeNetwork();
const editA = editableAssembly.addNode({ id: 'edit-a', name: 'A', elevation: '0m' });
const editB = editableAssembly.addNode({ id: 'edit-b', name: 'B', elevation: '0m' });
const editC = editableAssembly.addNode({ id: 'edit-c', name: 'C', elevation: '0m' });
const editRun = new pipes.PipeSegment({ id: 'edit-run', pipe, length: '1m' });
const editValve = editRun.addValve({ id: 'edit-valve', valveType: 'gate' });
editableAssembly.addSegment({ segment: editRun, from: editA, to: editB });
assert.equal(editableAssembly.getComponent(editValve.id).id, editValve.id);
const editSnapshot = editableAssembly.toDefinition();
editableAssembly.replaceComponent(editValve.id, { definition: valves.Valve.fromPipe(pipe, { valveType: 'globe' }) });
assert.equal(editableAssembly.getComponent(editValve.id).definition.valveType, 'globe');
assert.equal(editSnapshot.placements[0].segment.components[0].definition.valveType, 'gate');
editableAssembly.reconnectSegment(editRun.id, { from: editA, to: editC });
assert.equal(editableAssembly.getSegment(editRun.id).ports.outlet, editC.id);
assert.throws(() => editableAssembly.removeNode(editA.id), { code: 'INVALID_PORT' });
const editRestored = network.PipeNetwork.fromJSON(JSON.stringify(editableAssembly));
editRestored.removeNode(editA.id, { attachments: 'remove' });
assert.equal(editRestored.getComponent(editValve.id), undefined);
assert.equal(editRestored.getSegment(editRun.id), undefined);
assert.equal(editRestored.nodes.length, 2);

const customLaw = new components.Component({ kind: 'filter', ports: { inlet, outlet: inlet }, performance: {
	kind: 'custom', model: 'consumer/filter', version: 3, ports: ['inlet', 'outlet'], parameters: { resistance: 1000 },
} });
assert.equal(customLaw.performance.model, 'consumer/filter');
assert.ok(Object.isFrozen(customLaw.performance.parameters));
const customRun = new pipes.PipeSegment({ pipe, length: '1m' });
customRun.addComponent({ definition: customLaw });
assert.equal(pipes.PipeSegment.fromJSON(JSON.stringify(customRun)).components[0].definition.performance.version, 3);

const refinedAssembly = new network.PipeNetwork();
refinedAssembly.addNode({ id: 'ref-a', name: 'A', elevation: '0m' });
refinedAssembly.addNode({ id: 'ref-b', name: 'B', elevation: '2m' });
const refinedRun = new pipes.PipeSegment({ id: 'ref-run', pipe, length: '10m', roughness: '0mm' });
refinedRun.addValve({ id: 'ref-v1', valveType: 'gate', orientation: 'reverse' });
refinedRun.addValve({ id: 'ref-v2', valveType: 'globe' });
refinedAssembly.addSegment({ segment: refinedRun, from: 'ref-a', to: 'ref-b' });
const splitRun = refinedAssembly.splitSegment('ref-run', {
	upstreamLength: '4m', cut: { afterComponent: 'ref-v1' }, node: { id: 'ref-tap', name: 'Tap', elevation: '1m' }, downstream: { id: 'ref-tail' },
});
assert.ok(splitRun.downstream.segment.length.eq('6m'));
assert.equal(refinedAssembly.getComponent('ref-v2').id, 'ref-v2');
const exposedValve = refinedAssembly.exposeComponent('ref-run', 'ref-v1', {
	upstreamLength: '2m', nodes: { upstream: { name: 'Before', elevation: '1m' }, downstream: { name: 'After', elevation: '1m' } },
});
assert.equal(exposedValve.component.ports.outlet, exposedValve.nodes.upstream.id);
assert.equal(exposedValve.component.ports.inlet, exposedValve.nodes.downstream.id);
assert.equal(exposedValve.mapping.components[0].segmentId, null);
assert.equal(network.PipeNetwork.fromJSON(JSON.stringify(refinedAssembly)).getPlacement('ref-v1').kind, 'component');

const editableSegment = new segments.SegmentBuilder({ id: 'editing-run', pipe, length: '10m' });
const sharedValve = valves.Valve.fromPipe(pipe, { valveType: 'gate' });
editableSegment.addComponent({ id: 'editing-a', definition: sharedValve });
editableSegment.insertComponent(0, { id: 'editing-b', definition: sharedValve });
const segmentBeforeEdits = editableSegment.toDefinition();
assert.equal(editableSegment.toDefinition(), segmentBeforeEdits);
assert.equal(editableSegment.components, editableSegment.components);
editableSegment.moveComponent('editing-b', 1);
editableSegment.replaceComponent('editing-a', { name: 'Replacement', definition: sharedValve });
assert.equal(editableSegment.getComponent('editing-a').name, 'Replacement');
editableSegment.removeComponent('editing-b');
assert.equal(segmentBeforeEdits.components.length, 2);
const batchedAssembly = new network.PipeNetwork();
batchedAssembly.edit([
	{ type: 'addSegment', options: { segment: editableSegment, from: 'batch-a', to: 'batch-b' } },
	{ type: 'addNode', options: { id: 'batch-a', name: 'A', elevation: '0m' } },
	{ type: 'addNode', options: { id: 'batch-b', name: 'B', elevation: '0m' } },
]);
assert.equal(batchedAssembly.getComponent('editing-a').name, 'Replacement');
const batchBefore = batchedAssembly.toDefinition(), batchNodes = batchedAssembly.nodes;
assert.throws(() => batchedAssembly.edit([{ type: 'removeNode', id: 'batch-a' }]), { code: 'INVALID_PORT' });
assert.equal(batchedAssembly.toDefinition(), batchBefore);
assert.equal(batchedAssembly.nodes, batchNodes);


assert.throws(() => valves.Valve.fromPipe(pipe, { valveType: 'gate', charcteristic: {} }), { code: 'INVALID_INPUT', field: 'charcteristic' });
const hiddenReplacement = Object.defineProperty({}, 'definition', { value: sharedValve });
assert.throws(() => editableSegment.replaceComponent('editing-a', hiddenReplacement), { code: 'INVALID_INPUT', field: 'definition' });
assert.throws(() => segments.normalizePipeSegmentDefinition({ ...editableSegment.toDefinition(), roughnes: '1mm' }), { code: 'INVALID_INPUT', field: 'segment.roughnes' });
let structuralIteratorCalls = 0;
const customNodeArray = [...batchedAssembly.nodes];
customNodeArray[Symbol.iterator] = function* () { structuralIteratorCalls++; };
assert.throws(() => network.normalizePipeNetworkDefinition({ ...batchedAssembly.toDefinition(), nodes: customNodeArray }), { code: 'INVALID_INPUT' });
assert.equal(structuralIteratorCalls, 0);
