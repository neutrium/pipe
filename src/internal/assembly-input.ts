import { PipeTypeError } from '../errors.js';
import { validateOptions } from './options.js';
import { atField } from './validation.js';

// Only library constructors register readers. Do not call arbitrary toDefinition
// methods or structural getters, including overridden methods on subclasses.
const readers = new WeakMap<object, { kind: string; read: () => object }>();
export function registerAssemblyReader(builder: object, kind: string, read: () => object): void {
	readers.set(builder, { kind, read });
}
export function assemblyInput<T extends object>(input: T, kind: string, keys: readonly string[]): T
{
	const reader = input !== null && typeof input === 'object' ? readers.get(input) : undefined;

	if (reader?.kind === kind)
	{
		return reader.read() as T;
	}

	atField(kind, () => validateOptions(input, keys));
	return input;
}

/** Snapshot a dense array's own data entries without invoking its iterator or getters. */
export function assemblyArray<T>(input: readonly T[], field: string): T[] {
	const invalid = (path: string): never => {
		throw new PipeTypeError('Expected a dense array of enumerable data entries', { code: 'INVALID_INPUT', field: path, value: input });
	};

	if (!Array.isArray(input))
	{
		invalid(field);
	}

	for (const key of Reflect.ownKeys(input))
	{
		if (key === 'length')
		{
			continue;
		}

		const descriptor = Object.getOwnPropertyDescriptor(input, key)!;

		if (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= input.length ||
			!('value' in descriptor) || !descriptor.enumerable)
		{
			invalid(`${field}.${String(key)}`);
		}
	}

	const result: T[] = [];

	for (let i = 0; i < input.length; i++)
	{
		const descriptor = Object.getOwnPropertyDescriptor(input, String(i));

		if (!descriptor)
		{
			invalid(`${field}[${i}]`);
		}

		result.push(descriptor!.value);
	}
	return result;
}
