import type { PipeNetwork } from './PipeNetwork.js';
import type { PipeNetworkEdit } from './types.js';
import { validateOptions } from '../internal/options.js';
import { PipeTypeError } from '../errors.js';

/** Validate command fields before dispatch; the caller supplies an isolated draft. */
export function applyEdit(draft: PipeNetwork, edit: PipeNetworkEdit): void {
	validateOptions(edit, ['type', 'id', 'options', 'segment', 'segmentId', 'componentId']);

	switch (edit.type)
	{
		case 'addNode': validateOptions(edit, ['type', 'options']); draft.addNode(edit.options); break;
		case 'addSegment': validateOptions(edit, ['type', 'options']); draft.addSegment(edit.options); break;
		case 'addComponent': validateOptions(edit, ['type', 'options']); draft.addComponent(edit.options); break;
		case 'replaceNode': validateOptions(edit, ['type', 'id', 'options']); draft.replaceNode(edit.id, edit.options); break;
		case 'replaceSegment': validateOptions(edit, ['type', 'id', 'segment']); draft.replaceSegment(edit.id, edit.segment); break;
		case 'replaceComponent': validateOptions(edit, ['type', 'id', 'options']); draft.replaceComponent(edit.id, edit.options); break;
		case 'reconnectSegment': validateOptions(edit, ['type', 'id', 'options']); draft.reconnectSegment(edit.id, edit.options); break;
		case 'reconnectComponent': validateOptions(edit, ['type', 'id', 'options']); draft.reconnectComponent(edit.id, edit.options); break;
		case 'removeNode': validateOptions(edit, ['type', 'id', 'options']); draft.removeNode(edit.id, edit.options); break;
		case 'removeSegment': validateOptions(edit, ['type', 'id']); draft.removeSegment(edit.id); break;
		case 'removeComponent': validateOptions(edit, ['type', 'id']); draft.removeComponent(edit.id); break;
		case 'splitSegment': validateOptions(edit, ['type', 'id', 'options']); draft.splitSegment(edit.id, edit.options); break;
		case 'exposeComponent': validateOptions(edit, ['type', 'segmentId', 'componentId', 'options']); draft.exposeComponent(edit.segmentId, edit.componentId, edit.options); break;
		default: throw new PipeTypeError('Unknown network edit type', { code: 'INVALID_INPUT', field: 'type', value: (edit as { type: unknown }).type });
	}
}
