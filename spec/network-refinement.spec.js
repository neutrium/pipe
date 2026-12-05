import { expectUnchangedAssembly as unchanged } from './helpers/unchanged-assembly.js';
import { describe, it, expect } from 'vitest';
import { Quantity } from '@neutrium/quantity';
import { Pipe, PipeSegment, PipeNetwork, Port, Valve, Pump, Component } from '@neutrium/pipe';
const data = value => value instanceof Quantity ? value.toString() : Array.isArray(value) ? value.map(data) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key,item]) => [key,data(item)])) : value;
const pipe = () => new Pipe('110mm', '5mm');

function setup({ length = '50m', orientation = 'forward', selection, empty = false } = {})
{
	const network = new PipeNetwork({ id: 'network' });
	const a = network.addNode({ id: 'a', name: 'A', elevation: '0m' });
	const b = network.addNode({ id: 'b', name: 'B', elevation: '4m' });
	const segment = new PipeSegment({ id: 'run', name: 'Main', pipe: pipe(), length, roughness: '.045mm', metadata: { source: { tag: 'test' } } });

	if (!empty)
	{
		segment.addValve({ id: 'v1', valveType: 'gate', orientation, selection });
		segment.addValve({ id: 'v2', valveType: 'globe' });
		segment.addElbow({ id: 'e1', angle: 45 });
	}

	const installed = network.addSegment({ segment, from: a, to: b });

	return { network, segment, installed };
}

const node = (id = 'tap') => ({ id, name: id, elevation: '2m' });
const splitOptions = () => ({ upstreamLength: '20m', cut: { afterComponent: 'v1' }, node: node(), downstream: { id: 'down', name: 'Down' } });
const exposeOptions = () => ({ upstreamLength: '20m', nodes: { upstream: node('before'), downstream: node('after') }, downstream: { id: 'down' } });

describe('physical segment refinement', () => {
	it('splits lengths and ordered components while preserving identities, data and earlier snapshots', () => {
		const { network, installed, segment } = setup(); const snapshot = network.toDefinition();
		const { upstream, node: tap, downstream, mapping } = network.splitSegment('run', splitOptions());
		expect(upstream.id).toBe('run'); expect(upstream.name).toBe('Main');
		expect(upstream.segment.length.eq('20m')).toBe(true); expect(downstream.segment.length.eq('30m')).toBe(true);
		expect(upstream.ports).toEqual({ inlet: 'a', outlet: 'tap' }); expect(downstream.ports).toEqual({ inlet: 'tap', outlet: 'b' });
		expect(upstream.segment.components.map(c => c.id)).toEqual(['v1']); expect(downstream.segment.components.map(c => c.id)).toEqual(['v2','e1']);
		for (const part of [upstream, downstream]) {
			expect(JSON.stringify(data(part.segment.pipe))).toBe(JSON.stringify(data(installed.segment.pipe))); expect(JSON.stringify(data(part.segment.ports))).toBe(JSON.stringify(data(installed.segment.ports)));
			expect(part.segment.roughness.eq('.045mm')).toBe(true); expect(part.segment.metadata).toEqual(installed.segment.metadata);
		}
		expect(mapping).toEqual({ originalSegmentId: 'run', segmentIds: ['run','down'], components: [
			{ componentId:'v1',segmentId:'run' },{ componentId:'v2',segmentId:'down' },{ componentId:'e1',segmentId:'down' },
		] });
		expect(Object.isFrozen(mapping.components[0])).toBe(true); expect(Object.isFrozen(downstream.segment.components)).toBe(true);
		expect(network.getNode('tap')).toBe(tap); expect(network.getSegment('run')).toBe(upstream);
		expect(segment.length.eq('50m')).toBe(true); expect(installed.segment.components).toHaveLength(3); expect(snapshot.placements).toHaveLength(1);
		expect(network.placements.map(p => p.id)).toEqual(['run','down']);
	});
	it.each([{ beforeComponent:'v2' },{ afterComponent:'v1' },{ componentIndex:1 }])('supports explicit component boundary %j', cut => {
		const { network }=setup();const result=network.splitSegment('run',{...splitOptions(),cut});
		expect(result.upstream.segment.components.map(c=>c.id)).toEqual(['v1']);
	});
	it('conserves mixed units and permits endpoint/zero-length cuts without allocating components implicitly',()=>{
		const { network }=setup({length:'100ft'});
		const result=network.splitSegment('run',{...splitOptions(),upstreamLength:'12in',cut:{componentIndex:0}});
		expect(result.downstream.segment.length.eq('99ft')).toBe(true);
		expect(result.upstream.segment.length.add(result.downstream.segment.length).eq('100ft')).toBe(true);
		expect(result.upstream.segment.components).toHaveLength(0);
		for(const length of ['0m','50m']){
			const {network}=setup();const split=network.splitSegment('run',{...splitOptions(),upstreamLength:length,cut:{componentIndex:3}});
			expect(split.upstream.segment.components).toHaveLength(3);expect(split.downstream.segment.components).toHaveLength(0);
			expect(split.upstream.segment.length.add(split.downstream.segment.length).eq('50m')).toBe(true);
		}
		const empty=setup({empty:true,length:'0m'}).network;
		expect(empty.splitSegment('run',{upstreamLength:'0m',cut:{componentIndex:0},node:node()}).downstream.segment.length.eq('0m')).toBe(true);
	});
	it.each([
		options=>{options.upstreamLength='-1m';},options=>{options.upstreamLength='51m';},options=>{options.upstreamLength='1s';},
		options=>{options.upstreamLength=20;},options=>{delete options.cut;},options=>{options.cut={};},
		options=>{options.cut={beforeComponent:'v1',afterComponent:'v2'};}, options=>{options.cut={afterComponent:'missing'};},
		options=>{options.cut={componentIndex:-1};},options=>{options.cut={componentIndex:4};},options=>{options.cut={componentIndex:1.5};},
		options=>{options.node.id='a';},options=>{options.node.id='v2';},options=>{options.downstream.id='run';},
		options=>{options.downstream.id='tap';},options=>{delete options.node.elevation;},
		options=>{options.node.port=new Port({internalDiameter:'50mm'});},options=>{options.extra=true;},
	])('rejects invalid split %# atomically and keeps generated/requested IDs available', mutate=>{
		const {network}=setup();const options=splitOptions();mutate(options);unchanged(network,()=>network.splitSegment('run',options));
		expect(network.splitSegment('run',splitOptions()).downstream.id).toBe('down');
	});
	it.each(['forward','reverse'])('exposes a %s inline valve with two physical pressure locations',orientation=>{
		const {network,installed}=setup({orientation});const snapshot=network.toDefinition();
		const result=network.exposeComponent('run','v1',exposeOptions());
		expect(result.component.id).toBe('v1');expect(result.component.name).toBe(installed.segment.components[0].name);
		expect(result.component.definition).toEqual(installed.segment.components[0].definition);
		expect(result.upstream.segment.components).toHaveLength(0);expect(result.downstream.segment.components.map(c=>c.id)).toEqual(['v2','e1']);
		expect(result.component.ports).toEqual(orientation==='forward'?{inlet:'before',outlet:'after'}:{outlet:'before',inlet:'after'});
		expect(result.component.selection.flowPath).toEqual(orientation==='forward'?['inlet','outlet']:['outlet','inlet']);
		expect(result.upstream.ports).toEqual({inlet:'a',outlet:'before'});expect(result.downstream.ports).toEqual({inlet:'after',outlet:'b'});
		expect(result.mapping.components[0]).toEqual({componentId:'v1',segmentId:null});
		expect(network.getComponent('v1')).toBe(result.component);expect(network.getPlacement('v1')).toBe(result.component);
		expect(snapshot.placements[0].segment.components).toHaveLength(3);
		expect(network.placements.map(p=>p.id)).toEqual(['run','v1','down']);
		expect(Object.isFrozen(result.nodes)).toBe(true);expect(Object.isFrozen(result)).toBe(true);
	});
	it('preserves selected alternative model IDs and inline placement data on both remaining halves',()=>{
		const {network}=setup({selection:{model:'chosen'},orientation:'reverse'});
		const exposed=network.exposeComponent('run','v1',exposeOptions());
		expect(exposed.component.selection).toEqual({model:'chosen',flowPath:['outlet','inlet']});
		expect(exposed.downstream.segment.components[0].orientation).toBe('forward');
	});
	it('splits around a middle component and derives lengths without adding equipment face-to-face length',()=>{
		const {network}=setup();const original=network.getSegment('run');
		network.replaceComponent('v2',{definition:Valve.fromPipe(pipe(),{valveType:'globe',faceToFaceLength:'1m'})});
		const result=network.exposeComponent('run','v2',exposeOptions());
		expect(result.upstream.segment.components.map(c=>c.id)).toEqual(['v1']);expect(result.downstream.segment.components.map(c=>c.id)).toEqual(['e1']);
		expect(result.upstream.segment.length.add(result.downstream.segment.length).eq(original.segment.length)).toBe(true);
		expect(result.component.definition.faceToFaceLength.eq('1m')).toBe(true);
	});
	it('does not invent hydraulic selections for custom or pump performance when exposing equipment',()=>{
		for(const definition of [
			new Pump({inlet:Port.fromPipe(pipe()),curve:[{flow:'0L/s',head:'10m'},{flow:'10L/s',head:'0m'}]}),
			new Component({kind:'filter',ports:{inlet:Port.fromPipe(pipe()),outlet:Port.fromPipe(pipe())},performance:{kind:'custom',model:'test/filter',version:1,ports:['inlet','outlet'],parameters:{}}}),
		]){
			const {network}=setup();network.replaceComponent('v1',{definition});
			const result=network.exposeComponent('run','v1',exposeOptions());
			expect(result.component.selection).toBeUndefined();expect(JSON.stringify(data(result.component.definition.performance))).toBe(JSON.stringify(data(definition.performance)));
		}
	});
	it.each([
		options=>{options.nodes.downstream.id='before';},options=>{options.nodes.upstream.id='v1';},
		options=>{options.downstream.id='v1';},options=>{options.downstream.id='v2';},options=>{options.upstreamLength='100m';},
		options=>{delete options.nodes.downstream.elevation;},options=>{options.nodes.downstream.port=new Port({internalDiameter:'50mm'});},
	])('rejects invalid exposure %# without removing the original inline component',mutate=>{
		const {network}=setup();const options=exposeOptions();mutate(options);
		unchanged(network,()=>network.exposeComponent('run','v1',options));
		expect(network.getPlacement('v1')).toBeUndefined();expect(network.getComponent('v1')).toBeDefined();
		expect(network.exposeComponent('run','v1',exposeOptions()).component.id).toBe('v1');
	});
	it('rejects unknown parents, components from other segments and orientation conflicts',()=>{
		const {network}=setup({selection:{flowPath:['outlet','inlet']}});
		unchanged(network,()=>network.exposeComponent('run','v1',exposeOptions()));
		unchanged(network,()=>network.exposeComponent('run','missing',exposeOptions()));
		unchanged(network,()=>network.exposeComponent('missing','v1',exposeOptions()));
		unchanged(network,()=>network.splitSegment('v1',splitOptions()));
	});
	it('rejects option accessors without invoking them',()=>{
		const {network}=setup();let reads=0;
		unchanged(network,()=>network.splitSegment('run',{...splitOptions(),get upstreamLength(){reads++;return '20m';}}));
		const options=exposeOptions();Object.defineProperty(options.nodes,'upstream',{enumerable:true,get(){reads++;return node();}});
		unchanged(network,()=>network.exposeComponent('run','v1',options));expect(reads).toBe(0);
	});
	it('round-trips refined topology and permits further editing without changing earlier results',()=>{
		const {network}=setup();const first=network.splitSegment('run',splitOptions());
		const restored=PipeNetwork.fromJSON(JSON.stringify(network));expect(restored.toJSON()).toEqual(network.toJSON());
		const second=restored.exposeComponent('down','v2',{...exposeOptions(),upstreamLength:'5m',downstream:{id:'last'}});
		expect(second.downstream.segment.length.eq('25m')).toBe(true);expect(first.downstream.segment.length.eq('30m')).toBe(true);
		expect(PipeNetwork.fromJSON(JSON.stringify(restored)).getPlacement('v2').kind).toBe('component');
		restored.removeComponent('v2');expect(restored.getNode('before')).toBeDefined();
	});
});
