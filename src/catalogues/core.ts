import { equipmentOptions } from '../internal/equipment-options.js';
import type { Quantity } from '@neutrium/quantity';
import { Component } from '../components/Component.js';
import type { ComponentDefinition, ComponentMetadata } from '../components/Component.js';
import type { PortDefinition, PortDetails } from '../connections/Port.js';
import type { PipeDefinition } from '../pipes/PipeDefinition.js';
import { adoptPipeDefinition } from '../internal/pipe-definition.js';
import { PipeError, PipeTypeError } from '../errors.js';
import { validateObject, validateString, atField } from '../internal/validation.js';
import { validateOptions } from '../internal/options.js';
import { freezeDefinition } from '../internal/readonly.js';
import type { DeepReadonly } from '../readonly.js';

/** Provider-specific arguments belong in parameters; built-in designations have named fields. */
export interface PipeCatalogueSelection
{
	method?: string;
	schedule?: string | number;
	type?: string;
	pressureRating?: string;
	compound?: string;
	gauge?: string;
	parameters?: ComponentMetadata;
}

export interface ComponentCatalogueSelection extends Pick<PortDetails, 'connection' | 'nominalSize'>
{
	pipe: Pick<PortDefinition, 'internalDiameter' | 'outerDiameter' | 'nominalSize'>;
	method?: string;
	valveType?: string;
	nominalDiameter?: string | Quantity;
	metadata?: ComponentMetadata;
	parameters?: ComponentMetadata;
}

/** A dimensional standard or a user-supplied source of pipe cross-sections. */
export interface PipeCatalogueProvider
{
	readonly method: string;
	/** Validate the designations and parameters supported by this provider. */
	readonly create: (size: string | Quantity, options: Omit<PipeCatalogueSelection, 'method'>) => PipeDefinition;
}

/** Keys are short identifiers, scoped to this provider's method. No subclassing is required. */
export interface ComponentCatalogueProvider
{
	readonly method: string;
	readonly keys: readonly string[];
	/** Receives a short key and must validate its supported options. */
	readonly create: (key: string, options: Omit<ComponentCatalogueSelection, 'method'>) => ComponentDefinition;
}

export interface CatalogueDefaults
{
	readonly pipeMethod?: string;
	readonly componentMethod?: string;
}

export interface CatalogueOptions
{
	pipes?: readonly PipeCatalogueProvider[];
	components?: readonly ComponentCatalogueProvider[];
	defaults?: CatalogueDefaults;
}

function identifier(value: string, field: string): void
{
	validateString(value, field);

	if (value.includes('/') || value !== value.trim())
	{
		throw new PipeTypeError('Expected an identifier without slashes or surrounding whitespace', { code: 'INVALID_INPUT', field, value });
	}
}

function arrayValues<T>(input: readonly T[], field: string): T[]
{
	if (!Array.isArray(input))
	{
		throw new PipeTypeError('Expected an array', { code: 'INVALID_INPUT', field, value: input });
	}

	const result: T[] = [];

	for (let index = 0; index < input.length; index++)
	{
		const descriptor = Object.getOwnPropertyDescriptor(input, String(index));

		if (!descriptor || !('value' in descriptor))
		{
			throw new PipeTypeError('Expected an array data item', {
				code: 'INVALID_INPUT', field: `${field}.${index}`, value: input,
			});
		}
		result.push(descriptor.value);
	}

	return result;
}

function providers<T extends PipeCatalogueProvider | ComponentCatalogueProvider>(input: readonly T[], field: 'pipes' | 'components'): ReadonlyMap<string, T>
{
	const result = new Map<string, T>();
	arrayValues(input, field).forEach((provider, index) => {
		const path = `${field}.${index}`;
		atField(path, () => validateOptions(provider, field === 'pipes' ? ['method', 'create'] : ['method', 'keys', 'create']));
		identifier(provider.method, `${path}.method`);

		if (result.has(provider.method))
		{
			throw new PipeTypeError('Duplicate provider method', { code: 'INVALID_INPUT', field: `${path}.method`, value: provider.method });
		}

		if (typeof provider.create !== 'function')
		{
			throw new PipeTypeError('Expected a provider factory', { code: 'INVALID_INPUT', field: `${path}.create`, value: provider.create });
		}

		let keys: readonly string[] | undefined;

		if (field === 'components')
		{
			const inputKeys = (provider as ComponentCatalogueProvider).keys;
			keys = Object.freeze(arrayValues(inputKeys, `${path}.keys`));
			keys.forEach((key, i) => identifier(key, `${path}.keys.${i}`));

			if (new Set(keys).size !== keys.length)
			{
				throw new PipeTypeError('Duplicate component key', { code: 'INVALID_INPUT', field: `${path}.keys`, value: keys });
			}
		}

		result.set(provider.method, Object.freeze({ method: provider.method, create: provider.create, ...(keys === undefined ? {} : { keys }) }) as T);
	});

	return result;
}

/**
 * Immutable, explicitly configured catalogue. No data tables or global registrations are loaded here.
 * Provider descriptors, keys and defaults are copied; factories must keep their own captured data stable.
 */
export class Catalogue
{
	readonly defaults: CatalogueDefaults;
	readonly pipeMethods: readonly string[];
	readonly componentMethods: readonly string[];
	readonly componentKeys: readonly string[];
	#pipes: ReadonlyMap<string, PipeCatalogueProvider>;
	#components: ReadonlyMap<string, ComponentCatalogueProvider>;
	#keys: ReadonlySet<string>;

	constructor(options: CatalogueOptions = {})
	{
		validateOptions(options, ['pipes', 'components', 'defaults']);
		this.#pipes = providers(options.pipes === undefined ? [] : options.pipes, 'pipes');
		this.#components = providers(options.components === undefined ? [] : options.components, 'components');
		const defaults = options.defaults === undefined ? {} : options.defaults;
		atField('defaults', () => validateOptions(defaults, ['pipeMethod', 'componentMethod']));

		for (const [field, registry] of [['pipeMethod', this.#pipes], ['componentMethod', this.#components]] as const)
		{
			const method = defaults[field];
			if (method !== undefined && !registry.has(method))
			{
				throw new PipeError('Default method has no provider', {
					code: 'INVALID_INPUT', field: `defaults.${field}`, value: method, allowedValues: [...registry.keys()],
				});
			}
		}

		this.defaults = Object.freeze({ ...defaults });
		this.pipeMethods = Object.freeze([...this.#pipes.keys()]);
		this.componentMethods = Object.freeze([...this.#components.keys()]);
		this.componentKeys = Object.freeze([...this.#components.values()].flatMap(provider => provider.keys.map(key => `${provider.method}/${key}`)));
		this.#keys = new Set(this.componentKeys);
		Object.freeze(this);
	}

	/** Resolve a pipe once; its completed definition is validated and frozen on adoption. */
	createPipe(size: string | Quantity, options: PipeCatalogueSelection = {}): DeepReadonly<PipeDefinition>
	{
		validateOptions(options, ['method', 'schedule', 'type', 'pressureRating', 'compound', 'gauge', 'parameters']);
		const { method = this.defaults.pipeMethod, ...selection } = options;
		const provider = method === undefined ? undefined : this.#pipes.get(method);

		if (!provider)
		{
			throw new PipeError('Select an installed pipe method', { code: 'INVALID_INPUT', field: 'method', value: method, allowedValues: this.pipeMethods });
		}

		return adoptPipeDefinition(provider.create(size, selection));
	}

	/** Resolve a namespaced key, or a short key with an explicit/configured method. No fallback is performed. */
	createComponent(key: string, options: ComponentCatalogueSelection): DeepReadonly<ComponentDefinition>
	{
		validateOptions(options, ['pipe', 'method', 'valveType', 'nominalDiameter', 'metadata', 'connection', 'nominalSize', 'parameters']);
		validateString(key, 'catalogueKey');
		const { method: explicit, ...selection } = options;
		const separator = key.indexOf('/');

		const method = separator < 0 ? explicit ?? this.defaults.componentMethod : key.slice(0, separator);
		if (separator >= 0 && explicit !== undefined && explicit !== method)
		{
			throw new PipeError('Method conflicts with the catalogue key prefix', { code: 'INVALID_INPUT', field: 'method', value: explicit });
		}

		if (method === undefined)
		{
			throw new PipeError('A short key requires a method or catalogue default', {
				code: 'INVALID_INPUT', field: 'catalogueKey', value: key, allowedValues: this.componentKeys.filter(candidate => candidate.endsWith('/' + key)),
			});
		}

		const provider = this.#components.get(method);

		if (!provider)
		{
			throw new PipeError('Select an installed component method', { code: 'INVALID_INPUT', field: 'method', value: method, allowedValues: this.componentMethods });
		}

		const shortKey = separator < 0 ? key : key.slice(separator + 1);

		if (!this.#keys.has(`${method}/${shortKey}`))
		{
			throw new PipeError('Unknown component catalogue key', {
				code: 'UNKNOWN_CATALOGUE_KEY', field: 'catalogueKey', value: key, allowedValues: provider.keys.map(key => `${method}/${key}`),
			});
		}

		const definition = provider.create(shortKey, selection);
		validateObject(definition, 'definition', 'INVALID_COMPONENT');

		// Keep validated class identity, while normalizing structural custom definitions.
		if (definition instanceof Component)
		{
			return freezeDefinition<ComponentDefinition>(definition, 'definition');
		}

		const { kind, ports, metadata, hydraulics, hydraulicModels, performance } = definition;
		const normalized = new Component({ kind, ports, metadata, ...equipmentOptions({ hydraulics, hydraulicModels, performance }) });

		return freezeDefinition<ComponentDefinition>({ ...definition, ...normalized }, 'definition');
	}
}
