import { expect } from 'vitest';

/** A failed edit must preserve public state, cached views, and lookup indexes. */
export function expectUnchangedAssembly(assembly, operation, error) {
	const snapshot = assembly.toDefinition();
	const json = JSON.stringify(assembly);
	const views = { nodes: assembly.nodes, placements: assembly.placements, components: assembly.components };
	const lookups = [];

	for (const node of views.nodes ?? [])
	{
		lookups.push(() => expect(assembly.getNode(node.id)).toBe(node));
	}

	for (const placement of views.placements ?? [])
	{
		lookups.push(() => expect(assembly.getPlacement(placement.id)).toBe(placement));

		if (placement.kind === 'segment')
		{
			for (const component of placement.segment.components)
			{
				lookups.push(() => expect(assembly.getComponent(component.id)).toBe(component));
			}
		}
	}

	for (const component of views.components ?? [])
	{
		lookups.push(() => expect(assembly.getComponent(component.id)).toBe(component));
	}

	expect(operation).toThrow(error);
	expect(assembly.toDefinition()).toBe(snapshot);
	expect(JSON.stringify(assembly)).toBe(json);

	for (const [key, view] of Object.entries(views))
	{
		expect(assembly[key]).toBe(view);
	}

	for (const check of lookups)
	{
		check();
	}
}
