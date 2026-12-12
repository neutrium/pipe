import { ASME_B36_10_Pipe, Port, Elbow, Valve, Reducer, Component, type ComponentDefinition } from '@neutrium/pipe';
import type { HydraulicCharacteristics, HydraulicCharacteristicsInput, FittingLossModel } from '@neutrium/pipe/losses';
import { resolveComponentHydraulics, type ResolvedHydraulicCharacteristics } from '@neutrium/pipe/losses';
import { getFitting, getAreaChange } from '@neutrium/pipe/catalogues';
import { threeKCatalogue } from '@neutrium/pipe/catalogues/three-k';
const port = Port.fromPipe(ASME_B36_10_Pipe.fromDN(100, 40));
const elbow = new Elbow({ port, catalogueKey: 'threeK/elbow-90-flanged-r2' });
const characteristics: HydraulicCharacteristics | undefined = elbow.hydraulics;
const model: FittingLossModel = getFitting('fixedK/valve-gate-open').loss;
const custom: HydraulicCharacteristicsInput = { name: 'Measured', loss: model, referencePort: 'inlet', flowPath: ['inlet', 'outlet'] };
const valve: ComponentDefinition = new Valve({ inlet: port, valveType: 'ball', hydraulics: custom });
const reducer = new Reducer({ inlet: port, outlet: new Port({ internalDiameter: '50mm' }), catalogueKey: 'areaChange/rounded-reduction' });
const component: ComponentDefinition = new Component({ kind: 'custom', ports: { inlet: port, outlet: port }, hydraulics: custom });
void characteristics; void valve; void reducer; void component; void getAreaChange; void threeKCatalogue;
const resolved: ResolvedHydraulicCharacteristics = resolveComponentHydraulics(component);
const direction: 'both' | 'forward' = resolved.direction;
const rootResolved: import('@neutrium/pipe').ResolvedHydraulicCharacteristics = resolved;
void direction; void rootResolved;
// @ts-expect-error Resolved direction is required.
const unresolved: ResolvedHydraulicCharacteristics = custom;
// @ts-expect-error Resolved data is immutable.
resolved.direction = 'forward';
// @ts-expect-error Fixed-K requires a numeric coefficient.
new Elbow({ port, hydraulics: { ...custom, loss: { kind: 'fixedK', k: '2' } } });
// @ts-expect-error Flow paths identify exactly two ports.
new Elbow({ port, hydraulics: { ...custom, flowPath: ['inlet'] } });

if (elbow.hydraulics)
{
	// @ts-expect-error Attached characteristics are immutable.
	elbow.hydraulics.name = 'Changed';
}
