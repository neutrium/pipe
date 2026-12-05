import type { JunctionModel, JunctionModelInput } from './types.js';
import type { PortDefinition } from '../connections/Port.js';
import { validateNumber, validateObject, validateString } from '../internal/validation.js';
import { invalid } from './prepare.js';

/** Called with an already detached, deeply immutable input. Unknown models remain persistable. */
export function normalizeJunctionModel(data: JunctionModelInput, ports: Readonly<Record<string, PortDefinition>>): JunctionModel
{
	validateString(data.model, 'hydraulicModels.model', 'INVALID_LOSS');
	const version = data.version === undefined ? 1 : data.version;

	if (!Number.isSafeInteger(version) || version < 1)
	{
		invalid('hydraulicModels.version', version, 'Expected a positive integer model version');
	}

	if (!Array.isArray(data.ports) || data.ports.length < 3 || new Set(data.ports).size !== data.ports.length)
	{
		invalid('hydraulicModels.ports', data.ports, 'A junction requires at least three distinct named ports');
	}

	for (const name of data.ports)
	{
		validateString(name, 'hydraulicModels.ports', 'INVALID_LOSS');

		if (!Object.hasOwn(ports, name))
		{
			invalid('hydraulicModels.ports', name, 'Unknown junction port');
		}
	}

	if (data.ports.length !== Object.keys(ports).length)
	{
		invalid('hydraulicModels.ports', data.ports, 'A junction model must account for every component port');
	}

	validateObject(data.parameters, 'hydraulicModels.parameters', 'INVALID_LOSS');

	if (data.model === 'portResistance' && version === 1)
	{
		const path = 'hydraulicModels.parameters';
		fields(data.parameters, ['headBasis', 'coefficients'], path);

		if (data.parameters.headBasis !== 'piezometric')
		{
			invalid(`${path}.headBasis`, data.parameters.headBasis, 'Expected piezometric head basis');
		}

		const coefficients = data.parameters.coefficients;
		validateObject(coefficients, `${path}.coefficients`, 'INVALID_LOSS');
		fields(coefficients as object, data.ports, `${path}.coefficients`);

		for (const name of data.ports)
		{
			const entryPath = `${path}.coefficients.${name}`;

			if (!Object.hasOwn(coefficients as object, name))
			{
				invalid(entryPath, undefined, 'Missing port resistance');
			}

			const entry = (coefficients as Record<string, unknown>)[name];
			validateObject(entry, entryPath, 'INVALID_LOSS');
			fields(entry as object, ['inflowK', 'outflowK'], entryPath);

			for (const direction of ['inflowK', 'outflowK'])
			{
				const value = (entry as Record<string, unknown>)[direction];
				validateNumber(value as number, `${entryPath}.${direction}`, 'INVALID_LOSS');

				if ((value as number) < 0)
				{
					invalid(`${entryPath}.${direction}`, value, 'Resistance must be nonnegative');
				}
			}
		}
	}
	return Object.freeze({ ...data, version });
}

function fields(value: object, allowed: readonly string[], path: string): void
{
	for (const key of Reflect.ownKeys(value))
	{
		if (typeof key !== 'string' || !allowed.includes(key))
		{
			invalid(`${path}.${String(key)}`, key, 'Unknown junction parameter');
		}
	}
}
