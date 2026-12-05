import { describe, it, expect } from 'vitest';
import { Component, PipeNetwork, Port, PipeSegment, Pipe } from '@neutrium/pipe';
const ports = () => ({ inlet: new Port({ internalDiameter: '90mm' }), outlet: new Port({ internalDiameter: '90mm' }) });
const performance = () => ({ kind: 'custom', model: 'example/filter', version: 1, ports: ['inlet','outlet'], parameters: { resistance: 10, nested: [1,2] } });
describe('custom equipment performance', () => {
	it('detaches custom data and retains unknown model versions in physical and segment JSON', () => {
		const input=performance();input.version=100;
		const component=new Component({ kind:'filter', ports:ports(), performance:input });
		input.parameters.nested.push(3);input.ports.reverse();
		expect(component.performance.parameters.nested).toEqual([1,2]);
		expect(component.performance.ports).toEqual(['inlet','outlet']);
		expect(Object.isFrozen(component.performance.parameters.nested)).toBe(true);
		const assembly=new PipeNetwork();const a=assembly.addNode({name:'A',elevation:'0m'}),b=assembly.addNode({name:'B',elevation:'0m'});
		assembly.addComponent({id:'filter',name:'Filter',definition:component,ports:{inlet:a,outlet:b}});
		expect(PipeNetwork.fromJSON(JSON.stringify(assembly)).getComponent('filter').definition.performance).toEqual(component.performance);
		const segment=new PipeSegment({pipe:new Pipe('100mm','5mm'),length:'1m'});
		segment.addComponent({definition:component});
		expect(PipeSegment.fromJSON(JSON.stringify(segment)).components[0].definition.performance.version).toBe(100);
	});
	it('preserves arbitrary multi-port physical roles without claiming solver support',()=>{
		const p=ports();p.branch=p.inlet;
		const data=performance();data.ports.push('branch');
		expect(new Component({kind:'custom',ports:p,performance:data}).performance.ports).toHaveLength(3);
	});
	it.each([
		[data=>{data.version=0;},'performance.version'],
		[data=>{data.version=1.1;},'performance.version'],
		[data=>{delete data.version;},'performance.version'],
		[data=>{data.model=' ';},'performance.model'],
		[data=>{data.ports=['inlet','inlet'];},'performance.ports'],
		[data=>{data.ports=['inlet'];},'performance.ports'],
		[data=>{data.ports=['inlet','missing'];},'performance.ports'],
		[data=>{data.extra=1;},'performance.extra'],
		[data=>{data.parameters=null;},'performance.parameters'],
		[data=>{data.parameters.bad=Infinity;},'performance.parameters'],
		[data=>{data.parameters.bad=Symbol('bad');},'performance.parameters'],
		[data=>{data.parameters.cycle=data.parameters;},'performance.parameters'],
		[data=>{data.parameters.nested.extra=1;},'performance.parameters'],
		[data=>{data.parameters[Symbol('key')]=1;},'performance.parameters'],
	])('rejects invalid schema %# with precise paths',(mutate,field)=>{
		const data=performance();mutate(data);
		expect(()=>new Component({kind:'filter',ports:ports(),performance:data})).toThrow(expect.objectContaining({field}));
	});
	it('rejects executable parameters and accessors without invoking them',()=>{
		const data=performance();let reads=0;
		Object.defineProperty(data.parameters,'bad',{get(){reads++;return 1;},enumerable:true});
		expect(()=>new Component({kind:'filter',ports:ports(),performance:data})).toThrow();expect(reads).toBe(0);
		data.parameters={callback:()=>1};
		expect(()=>new Component({kind:'filter',ports:ports(),performance:data})).toThrow();
	});
	it('keeps custom performance mutually exclusive with loss data',()=>{
		expect(()=>new Component({kind:'filter',ports:ports(),performance:performance(),hydraulics:{name:'Loss',flowPath:['inlet','outlet'],referencePort:'inlet',loss:{kind:'fixedK',k:1}}})).toThrow(expect.objectContaining({code:'INVALID_LOSS'}));
	});
});
