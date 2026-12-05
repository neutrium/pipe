import type { ComponentDefinition, ComponentMetadata } from '../components/Component.js';
import type { PortDefinition } from '../connections/Port.js';
import type { HydraulicCharacteristics, HydraulicModelSet, HydraulicModelSetInput, HydraulicSelection } from './types.js';
import { prepareHydraulics, invalid } from './prepare.js';
import { snapshotMetadata } from '../internal/readonly.js';
import { validateObject, validateString } from '../internal/validation.js';
import { NormalizedCache } from './cache.js';
import { normalizeJunctionModel } from './junction.js';
import { normalizeHydraulicSelection } from './selection.js';

const normalizedModels = new NormalizedCache<HydraulicModelSetInput>();
const reversedModels = new WeakMap<HydraulicCharacteristics, HydraulicCharacteristics>();

/**
 * Validate and copy a set of alternative correlations or coupled-junction parameters against named ports.
 * Returns read-only data. Path model IDs must be unique and `defaultModel`, when supplied, must name a model.
 * Component constructors perform this normalization automatically.
 */
export function normalizeHydraulicModels(input: HydraulicModelSetInput, ports: Readonly<Record<string, PortDefinition>>): HydraulicModelSet
{
	validateObject(input, 'hydraulicModels', 'INVALID_LOSS');
	validateObject(ports, 'ports', 'INVALID_PORT');

	if (normalizedModels.matches(input, ports))
	{
		return input as HydraulicModelSet;
	}

	const data = snapshotMetadata(input as unknown as ComponentMetadata, 'hydraulicModels') as unknown as HydraulicModelSetInput;
	const allowed = data.kind === 'paths' ? ['kind', 'models', 'defaultModel'] : ['kind', 'model', 'version', 'ports', 'parameters'];

	for (const key of Reflect.ownKeys(data))
	{
		if (typeof key !== 'string' || !allowed.includes(key))
		{
			invalid('hydraulicModels', key, 'Unknown field');
		}
	}

	if (data.kind === 'junction')
	{
		const result = normalizeJunctionModel(data, ports);
		normalizedModels.remember(result, ports);

		return result;
	}

	if (data.kind !== 'paths')
	{
		invalid('hydraulicModels.kind', data, 'Expected paths or junction');
	}

	if (!Array.isArray(data.models) || !data.models.length)
	{
		invalid('hydraulicModels.models', data.models, 'Expected at least one model');
	}

	const ids = new Set<string>();
	const models = Array.from(data.models).map(model => {
		validateObject(model, 'hydraulicModels.models', 'INVALID_LOSS');
		const { id, ...characteristics } = model;
		validateString(id, 'hydraulicModels.models.id', 'INVALID_LOSS');

		if (ids.has(id))
		{
			invalid('hydraulicModels.models.id', id, 'Duplicate model ID');
		}

		ids.add(id);

		return Object.freeze({ id, ...prepareHydraulics(characteristics, ports) });
	});

	if (data.defaultModel !== undefined && !ids.has(data.defaultModel))
	{
		invalid('hydraulicModels.defaultModel', data.defaultModel, 'Unknown default model');
	}

	const result = Object.freeze({ ...data, models: Object.freeze(models) });
	normalizedModels.remember(result, ports);

	return result;
}

/**
 * Select one correlation by model ID, flow direction, or the set's default model.
 * Returns its characteristics for use by a hydraulic evaluator; alternatives are never summed.
 * @param component Component with either single characteristics or a set of models.
 * @param selection Optional model ID and ordered pair of component port names.
 * @throws If the choice is ambiguous, the direction is unsupported, no data is available, or the model is a coupled junction.
 */
export function resolveComponentHydraulics(component: Pick<ComponentDefinition, 'ports' | 'hydraulics' | 'hydraulicModels'>, selection: HydraulicSelection = {}): HydraulicCharacteristics
{
	validateObject(component, 'component', 'INVALID_COMPONENT');
	selection = normalizeHydraulicSelection(selection, component.ports);

	const requested = selection.flowPath;
	const matches = (model: HydraulicCharacteristics) => {
		if (!requested)
		{
			return true;
		}

		const [a, b] = model.flowPath;

		return requested[0] === a && requested[1] === b ||
			(model.direction ?? (isFitting(model) ? 'both' : 'forward')) === 'both' && requested[0] === b && requested[1] === a;
	};

	if (component.hydraulics !== undefined && component.hydraulicModels !== undefined)
	{
		invalid('component', component, 'Provide hydraulics or hydraulicModels, not both');
	}

	let chosen: HydraulicCharacteristics;

	if (component.hydraulicModels !== undefined)
	{
		const set = normalizeHydraulicModels(component.hydraulicModels, component.ports);

		if (set.kind === 'junction')
		{
			invalid('hydraulicModels', set, 'Coupled junction model requires a junction solver');
		}

		let candidates = set.models.filter(matches);

		if (selection.model !== undefined)
		{
			candidates = candidates.filter(model => model.id === selection.model);
		}
		else if (set.defaultModel && candidates.some(model => model.id === set.defaultModel))
		{
			candidates = candidates.filter(model => model.id === set.defaultModel);
		}

		if (candidates.length !== 1)
		{
			invalid('selection', selection, candidates.length ? 'Select a model: multiple alternative correlations match' : 'No model supports the selected path/method');
		}

		chosen = candidates[0]!;
	}
	else
	{
		if (selection.model !== undefined)
		{
			invalid('selection.model', selection.model, 'Single characteristics have no model ID');
		}

		if (component.hydraulics === undefined)
		{
			invalid('component.hydraulics', undefined, 'Component has no hydraulic characteristics');
		}

		chosen = prepareHydraulics(component.hydraulics, component.ports);

		if (!matches(chosen))
		{
			invalid('selection.flowPath', requested, 'Correlation does not support this flow direction');
		}
	}

	if (requested && (requested[0] !== chosen.flowPath[0] || requested[1] !== chosen.flowPath[1]))
	{
		let reversed = reversedModels.get(chosen);

		if (!reversed)
		{
			reversed = Object.freeze({ ...chosen, flowPath: Object.freeze([...requested]) as readonly [string, string] });
			reversedModels.set(chosen, reversed);
		}

		return reversed;
	}

	return chosen;
}

function isFitting(model: HydraulicCharacteristics): boolean
{
	return ['fixedK', 'twoK', 'threeK', 'equivalentLength'].includes(model.loss.kind);
}
