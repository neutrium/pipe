import { diagramSymbol } from './diagram-symbols.js';
import { findFittings, getFitting } from '../src/catalogues/index.js';
import { isPipeError, PipeSegment } from '../src/index.js';
import type { PipeDefinition } from '../src/index.js';
import { buildNetwork } from './assembly.js';
import type { SegmentOptions } from './assembly.js';

const element = (id: string) => document.getElementById(id)!;
const control = (id: string) => element(id) as HTMLInputElement | HTMLSelectElement;
const value = (id: string) => control(id).value;
type PipeSelection = { pipe: PipeDefinition; expression: string; className: string; length: string };
type DemoSegment = SegmentOptions & { expression: string; className: string };
const segments: DemoSegment[] = [];
let activeId = '';
let activeEquipment: number | 'pump' | undefined;
let nextId = 1;
let current: PipeSelection | undefined;
let savedJSON: string | undefined;
const active = () => segments.find(segment => segment.id === activeId);

export function updateAssembly(selection: PipeSelection | undefined)
{
	current = selection;
	render();
}

function listChoices(prefix = '', preferred?: string)
{
	const method = value(`${prefix}loss-method`) as 'fixedK' | 'twoK' | 'threeK' | 'equivalentLength';
	const category = value(`${prefix}fitting-category`) as 'elbow' | 'valve';
	const choices = findFittings({ method, category })
		.filter(entry => !entry.geometry?.valveTypes || entry.geometry.valveTypes.length === 1);
	const select = element(`${prefix}fitting-choice`) as HTMLSelectElement;
	select.replaceChildren(...choices.map(entry => new Option(entry.name, entry.catalogueKey)));

	if (preferred)
	{
		select.value = preferred;
	}

	if (!prefix)
	{
		showChoice();
	}
}

function selectEquipment(segmentId: string, index: number)
{
	activeId = segmentId;
	activeEquipment = index;
	const key = active()?.fittings[index];

	if (!key) return;

	const entry = getFitting(key);
	control('edit-loss-method').value = entry.loss.kind;
	control('edit-fitting-category').value = entry.category;
	listChoices('edit-', key);
	element('equipment-edit-error').hidden = true;
	loadSegment();
	element('equipment-editor-title').focus();
}

function removeEquipment(segment: DemoSegment, index: number)
{
	segment.fittings = segment.fittings.filter((_, itemIndex) => itemIndex !== index);

	if (activeEquipment === index)
	{
		activeEquipment = undefined;
	}
	else if (typeof activeEquipment === 'number' && activeEquipment > index)
	{
		activeEquipment--;
	}

	render();
}

function renderEditor(segment: DemoSegment | undefined)
{
	const key = typeof activeEquipment === 'number' ? segment?.fittings[activeEquipment] : undefined;
	element('equipment-editor').hidden = !key;

	if (!key || typeof activeEquipment !== 'number') return;

	const number = segments.findIndex(item => item.id === activeId) + 1;
	element('equipment-editor-title').textContent = `Edit ${number}.${activeEquipment + 1} · ${getFitting(key).name}`;
	(element('save-fitting') as HTMLButtonElement).disabled = !value('edit-fitting-choice');
}

function showChoice()
{
	const key = value('fitting-choice');
	element('fitting-data').textContent = key ? JSON.stringify(getFitting(key), null, 2) : 'No matching catalogue entries.';
}

function loadSegment()
{
	const segment = active();

	if (segment)
	{
		control('segment-length').value = segment.length;
		control('roughness').value = segment.roughness;
		control('pump-enabled').value = segment.pump ? 'yes' : 'no';
		control('pump-head').value = segment.pumpHead;
	}

	render();
}

function renderEquipment(segment: DemoSegment | undefined)
{
	const keys = segment?.fittings ?? [];
	element('inline-components').replaceChildren(...keys.map((key, index) => {
		const item = document.createElement('li');
		const label = document.createElement('div');
		label.textContent = `${getFitting(key).name} · ${key}`;
		item.append(label);
		const edit = document.createElement('button');
		edit.type = 'button'; edit.className = 'copy-button'; edit.textContent = 'Edit';
		edit.setAttribute('aria-label', `Edit fitting ${index + 1}`);
		edit.addEventListener('click', () => { if (segment) selectEquipment(segment.id, index); });
		item.append(edit);

		for (const action of ['Move up', 'Move down', 'Remove'])
		{
			const button = document.createElement('button');
			button.type = 'button'; button.className = 'copy-button'; button.textContent = action;
			button.setAttribute('aria-label', `${action} fitting ${index + 1}`);
			button.disabled = action === 'Move up' && index === 0 || action === 'Move down' && index === keys.length - 1;
			button.addEventListener('click', () => {
				if (!segment) return;

				if (action === 'Remove')
				{
					removeEquipment(segment, index); return;
				}

				const edited = [...segment.fittings];
				const destination = index + (action === 'Move up' ? -1 : 1);
				edited.splice(index, 1);
				edited.splice(destination, 0, key);
				segment.fittings = edited;

				if (activeEquipment === index)
				{
					activeEquipment = destination;
				}
				else if (activeEquipment === destination)
				{
					activeEquipment = index;
				}

				render();
			});

			item.append(button);
		}

		return item;
	}));

	if (!keys.length) element('inline-components').textContent = segment ? 'No inline equipment on this segment. Add a fitting or valve above.' : 'Add and select a pipe segment first.';
}

function assemblyCode()
{
	const quote = JSON.stringify;
	const imports = [...new Set(segments.map(segment => segment.className)), 'PipeSegment', 'PipeNetwork', ...(segments.some(segment => segment.pump) ? ['Pump', 'Port'] : [])];
	const lines = [`import { ${imports.join(', ')} } from '@neutrium/pipe';`, '', 'const network = new PipeNetwork();', "let from = network.addNode({ name: 'Supply', elevation: '0m' });"];

	segments.forEach((segment, index) => {
		const n = index + 1;
		lines.push('', `const pipe${n} = ${segment.expression};`, `const run${n} = new PipeSegment({`, `  name: 'Segment ${n}', pipe: pipe${n},`, `  length: ${quote(segment.length)}, roughness: ${quote(segment.roughness)}`, '});');
		segment.fittings.forEach(key => lines.push(`run${n}.addCatalogue(${quote(key)});`));
		if (segment.pump)
		{
			lines.push(`const discharge${n} = network.addNode({ name: 'Pump ${n} discharge', elevation: '0m' });`, `const pump${n} = new Pump({ inlet: Port.fromPipe(pipe${n}),`, `  curve: [{ flow: '0L/s', head: ${quote(segment.pumpHead)} }, { flow: '10L/s', head: '0m' }] });`, `network.addComponent({ name: 'Pump ${n}', definition: pump${n},`, `  ports: { inlet: from, outlet: discharge${n} } });`, `from = discharge${n};`);
		}

		const last = n === segments.length;

		lines.push(`const to${n} = network.addNode({ name: '${last ? 'Delivery' : `Connection ${n}`}', elevation: ${quote(last ? value('elevation') : '0m')} });`, `network.addSegment({ segment: run${n}, from, to: to${n} });`, `from = to${n};`);
	});

	lines.push('', 'const json = JSON.stringify(network);', 'const restored = PipeNetwork.fromJSON(json);');

	return lines.join('\n');
}

function diagramArrow(direction: '→' | '↓')
{
	const arrow = document.createElement('span');
	arrow.className = 'diagram-arrow';
	arrow.setAttribute('aria-hidden', 'true');
	arrow.textContent = direction;

	return arrow;
}

function labelDiagramItem(item: HTMLElement, label: string, kind: string, details?: { valveType?: string; angle?: number })
{
	item.className = 'diagram-item';
	item.append(diagramSymbol(kind, details?.valveType, details?.angle));
	const caption = document.createElement('span');
	caption.className = 'diagram-label';
	caption.textContent = label;
	item.append(caption);
}

function diagramItem(label: string, kind: string)
{
	const item = document.createElement('div');
	labelDiagramItem(item, label, kind);

	return item;
}

function diagramButton(selected: boolean, controls: string, onSelect: () => void)
{
	const button = document.createElement('button');
	button.type = 'button';
	button.setAttribute('aria-controls', controls);
	button.setAttribute('aria-pressed', String(selected));
	button.addEventListener('click', onSelect);

	return button;
}

function diagramLink(item: HTMLElement)
{
	const link = document.createElement('div');
	link.className = 'diagram-link';
	link.append(diagramArrow('→'), item);

	return link;
}

function focusSegmentSymbol()
{
	const symbol = document.getElementById(`diagram-${activeId}`);
	(symbol && !element('diagram-results').hidden ? symbol : control('active-segment')).focus();
}

function renderDiagram(runs: readonly PipeSegment[])
{
	const diagram = element('network-diagram');
	const groups = runs.map((run, index) => {
		const spec = segments[index]!;
		const group = document.createElement('div');
		group.className = 'diagram-group';
		group.classList.toggle('is-active', spec.id === activeId);
		group.setAttribute('role', 'group');
		group.setAttribute('aria-label', `Segment ${index + 1} and its equipment`);

		const segmentButton = diagramButton(spec.id === activeId && activeEquipment === undefined, 'active-segment inline-components', () => {
			activeId = spec.id;
			activeEquipment = undefined;
			loadSegment();
			focusSegmentSymbol();
		});
		segmentButton.id = `diagram-${spec.id}`;
		labelDiagramItem(segmentButton, `Segment ${index + 1} · ${spec.length}`, 'pipe');

		if (spec.pump)
		{
			const pumpButton = diagramButton(spec.id === activeId && activeEquipment === 'pump', 'pump-head remove-pump', () => {
				activeId = spec.id;
				activeEquipment = 'pump';
				loadSegment();
				const head = element('pump-head') as HTMLInputElement;
				head.focus();
				head.select();
			});
			labelDiagramItem(pumpButton, 'Inlet pump', 'pump');
			pumpButton.setAttribute('aria-label', `Edit inlet pump on segment ${index + 1}`);
			group.append(pumpButton, diagramLink(segmentButton));
		}
		else
		{
			group.append(segmentButton);
		}

		run.components.forEach((component, equipmentIndex) => {
			const definition = component.definition;
			const label = `${index + 1}.${equipmentIndex + 1} · ${component.name}`;
			const button = diagramButton(spec.id === activeId && equipmentIndex === activeEquipment, 'equipment-editor', () => selectEquipment(spec.id, equipmentIndex));
			labelDiagramItem(button, label, definition.kind, {
				valveType: 'valveType' in definition && typeof definition.valveType === 'string' ? definition.valveType : undefined,
				angle: 'angle' in definition && typeof definition.angle === 'number' ? definition.angle : undefined,
			});
			button.setAttribute('aria-label', `Edit ${label}`);
			group.append(diagramLink(button));
		});
		const connection = index === runs.length - 1 ? `Delivery · ${value('elevation')}` : `Connection ${index + 1}`;

		return [diagramArrow('↓'), group, diagramArrow('↓'), diagramItem(connection, 'node')];
	});

	diagram.replaceChildren(diagramItem('Supply · 0 m', 'node'), ...groups.flat());
}

function render()
{
	savedJSON = undefined;
	const segment = active();
	const select = element('active-segment') as HTMLSelectElement;
	select.replaceChildren(...segments.map((item, index) => new Option(`Segment ${index + 1} · ${item.length} · ${item.fittings.length} inline equipment`, item.id)));

	if (!segments.length)
	{
		select.add(new Option('Add a pipe segment first', ''));
	}

	select.value = activeId;
	select.disabled = !segments.length;

	for (const id of ['segment-length', 'roughness', 'pump-enabled', 'pump-head', 'remove-segment'])
	{
		(element(id) as HTMLInputElement | HTMLButtonElement).disabled = !segment;
	}

	(element('add-segment') as HTMLButtonElement).disabled = !current;
	(element('apply-pipe') as HTMLButtonElement).disabled = !current || !segment;
	(element('add-fitting') as HTMLButtonElement).disabled = !segment || !value('fitting-choice');
	const activeIndex = segments.findIndex(item => item.id === activeId);
	(element('segment-up') as HTMLButtonElement).disabled = activeIndex <= 0;
	(element('segment-down') as HTMLButtonElement).disabled = activeIndex < 0 || activeIndex === segments.length - 1;
	(element('pump-head') as HTMLInputElement).disabled = !segment?.pump;
	element('remove-pump').hidden = !segment?.pump;
	element('segment-description').textContent = segment ? `Selected segment bore: ${segment.pipe.internalDiameter.to('mm').scalar.toSD(7)} mm. Changes to the pipe explorer are used for new segments; use “Apply pipe selection above” to replace this segment’s pipe.` : 'Choose a pipe in the explorer, then add a segment. Equipment is attached to the segment selected here.';
	renderEquipment(segment);
	renderEditor(segment);

	try
	{
		const result = buildNetwork(segments, value('elevation'));
		savedJSON = result.json;
		element('network-json').textContent = result.json;
		element('assembly-error').hidden = true; element('assembly-results').hidden = false; element('diagram-results').hidden = false;
		const fittingCount = result.runs.reduce((sum, run) => sum + run.components.length, 0);
		element('assembly-status').textContent = `${result.runs.length} pipe segment${result.runs.length === 1 ? '' : 's'} · ${fittingCount} inline fitting${fittingCount === 1 ? '' : 's'} · ${result.restored.nodes.length} connection nodes. Network JSON restored successfully.`;
		renderDiagram(result.runs);
		element('assembly-code').textContent = assemblyCode();
	}
	catch (error)
	{
		element('assembly-error').className = segments.length ? 'error-message' : 'field-help';
		element('assembly-error').setAttribute('role', segments.length ? 'alert' : 'status');
		element('assembly-error').textContent = isPipeError(error) ? `${error.code} · ${error.field}: ${error.message}` : error instanceof Error ? error.message : String(error);
		element('assembly-error').hidden = false; element('assembly-results').hidden = true; element('diagram-results').hidden = true;
		element('network-json').textContent = ''; element('assembly-code').textContent = '// Add valid, compatible segments to build this assembly.';
	}
}

element('assembly-form').addEventListener('submit', event => event.preventDefault());
element('assembly-form').addEventListener('input', event => {
	const id = (event.target as HTMLElement).id;

	if (id === 'active-segment')
	{
		activeId = value(id);
		activeEquipment = undefined;
		loadSegment();
		return;
	}

	if (id === 'loss-method' || id === 'fitting-category')
	{
		listChoices();
	}

	if (id === 'fitting-choice')
	{
		showChoice();
	}

	const segment = active();

	if (segment)
	{
		segment.length = value('segment-length'); segment.roughness = value('roughness');
		segment.pump = value('pump-enabled') === 'yes'; segment.pumpHead = value('pump-head');

		if (!segment.pump && activeEquipment === 'pump')
		{
			activeEquipment = undefined;
		}
	}
	render();
});

element('remove-pump').addEventListener('click', () => {
	const segment = active();

	if (!segment?.pump) return;

	segment.pump = false;
	activeEquipment = undefined;
	loadSegment();
	focusSegmentSymbol();
});

element('add-segment').addEventListener('click', () => {
	if (!current) return;

	const segment: DemoSegment = { ...current, id: `segment-${nextId++}`, roughness: '0.045mm', fittings: [], pump: false, pumpHead: '20m' };
	segments.push(segment); activeId = segment.id; activeEquipment = undefined; loadSegment();
});

element('apply-pipe').addEventListener('click', () => {
	const segment = active(); if (segment && current) { segment.pipe = current.pipe; segment.expression = current.expression; segment.className = current.className; render(); }
});

element('remove-segment').addEventListener('click', () => {
	const index = segments.findIndex(item => item.id === activeId); if (index < 0) return;
	segments.splice(index, 1); activeId = segments[Math.min(index, segments.length - 1)]?.id ?? ''; activeEquipment = undefined; loadSegment();
});

for (const [id, offset] of [['segment-up', -1], ['segment-down', 1]] as const)
{
	element(id).addEventListener('click', () => {
		const index = segments.findIndex(item => item.id === activeId), destination = index + offset;
		if (index < 0 || destination < 0 || destination >= segments.length) return;
		const [item] = segments.splice(index, 1); segments.splice(destination, 0, item!); render();
	});
}

element('add-fitting').addEventListener('click', () => {
	const segment = active(); if (segment && value('fitting-choice')) { segment.fittings = [...segment.fittings, value('fitting-choice')]; render(); }
});

element('equipment-editor').addEventListener('input', event => {
	const id = (event.target as HTMLElement).id;
	if (id === 'edit-loss-method' || id === 'edit-fitting-category') listChoices('edit-');
	element('equipment-edit-error').hidden = true;
	renderEditor(active());
});

element('equipment-editor').addEventListener('submit', event => {
	event.preventDefault();
	const segment = active();
	const key = value('edit-fitting-choice');

	if (!segment || typeof activeEquipment !== 'number' || !key) return;

	const errorMessage = element('equipment-edit-error');

	try
	{
		new PipeSegment({ pipe: segment.pipe, length: '0m' }).addCatalogue(key);
	}
	catch (error)
	{
		errorMessage.textContent = error instanceof Error ? error.message : String(error);
		errorMessage.hidden = false;
		return;
	}

	segment.fittings = segment.fittings.map((existing, index) => index === activeEquipment ? key : existing);
	errorMessage.hidden = true;
	render();
});

element('remove-fitting').addEventListener('click', () => {
	const segment = active();

	if (!segment || typeof activeEquipment !== 'number') return;

	removeEquipment(segment, activeEquipment);
	focusSegmentSymbol();
});

element('download-network').addEventListener('click', () => {
	if (!savedJSON) return;

	const url = URL.createObjectURL(new Blob([savedJSON], { type: 'application/json' }));
	const link = document.createElement('a'); link.href = url; link.download = 'neutrium-pipe-network.json'; link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
});

listChoices();
