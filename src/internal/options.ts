import { PipeTypeError } from '../errors.js';
import { validateObject } from './validation.js';

/** Options use known, enumerable own data fields; reject anything spreading would lose. */
export function validateOptions(options: object, allowed: readonly string[]): void
{
	if (options === null || typeof options !== 'object' || Array.isArray(options))
	{
		throw new PipeTypeError('Options must be an object', { code: 'INVALID_INPUT', field: 'options', value: options });
	}

	validateObject(options);

	for (const key of allowed)
	{
		if (!Object.hasOwn(options, key) && key in options)
		{
			throw new PipeTypeError('Options must be own data properties', {
				code: 'INVALID_INPUT', field: key, value: options,
			});
		}
	}

	for (const key of Reflect.ownKeys(options))
	{
		const descriptor = Object.getOwnPropertyDescriptor(options, key)!;

		if (typeof key !== 'string' || !allowed.includes(key) || !('value' in descriptor) || !descriptor.enumerable)
		{
			throw new PipeTypeError('Expected a known, enumerable own data option', {
				code: 'INVALID_INPUT', field: String(key), value: 'value' in descriptor ? descriptor.value : options,
			});
		}
	}
}
