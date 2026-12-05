import { normalizeCustomPerformance } from '../components/performance.js';
import type { CustomPerformance } from '../components/performance.js';
import { snapshotMetadata } from './readonly.js';
import type { ComponentMetadata } from '../components/Component.js';
import { normalizePumpPerformanceData } from '../pumps/performance.js';
import type { PumpPerformance, PumpPerformanceInput } from '../pumps/performance.js';
import { normalizeValvePerformanceData } from '../valves/performance.js';
import type { ValvePerformance, ValvePerformanceInput } from '../valves/performance.js';
import { PipeTypeError } from '../errors.js';
import { validateObject } from './validation.js';

export type EquipmentPerformanceInput = PumpPerformanceInput | ValvePerformanceInput | CustomPerformance;
export type EquipmentPerformance = PumpPerformance | ValvePerformance | CustomPerformance;

export function normalizePerformance(input: EquipmentPerformanceInput, ports: Readonly<Record<string, unknown>>): EquipmentPerformance
{
	validateObject(input, 'performance');
	input = snapshotMetadata(input as unknown as ComponentMetadata, 'performance') as unknown as EquipmentPerformanceInput;

	if (input.kind === 'custom')
	{
		return normalizeCustomPerformance(input, ports);
	}

	if (input.kind === 'pump')
	{
		return normalizePumpPerformanceData(input, ports);
	}

	if (input.kind === 'valve')
	{
		return normalizeValvePerformanceData(input, ports);
	}

	throw new PipeTypeError('Unknown equipment performance kind', { code: 'INVALID_INPUT', field: 'performance.kind', value: input });
}
