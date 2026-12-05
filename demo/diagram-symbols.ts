/** Small schematic glyphs; labels carry the equipment designation and sequence. */
export function diagramSymbol(kind: string, valveType?: string, angle?: number): SVGSVGElement {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 80 56');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('focusable', 'false');
	const line = (d: string) => `<path d="${d}"/>`;
	let drawing: string;

	if (kind === 'pump')
	{
		drawing = line('M4 28H23M57 28H76') + '<circle cx="40" cy="28" r="17"/><path d="M31 17L53 28L31 39Z" class="symbol-fill"/>';
	}
	else if (kind === 'elbow')
	{
		if (angle === 180)
		{
			drawing = line('M8 16H48C70 16 70 42 48 42H8');
		}
		else if (angle === 45)
		{
			drawing = line('M6 42H30Q38 42 44 36L68 12');
		}
		else
		{
			drawing = line('M8 44H33Q53 44 53 24V6');
		}
	}
	else if (kind === 'valve')
	{
		const ends = line('M4 32H23M57 32H76');

		if (valveType?.includes('check'))
		{
			drawing = ends + line('M23 19L53 32L23 45ZM57 19V45');
		}
		else if (valveType === 'butterfly')
		{
			drawing = ends + '<circle cx="40" cy="32" r="16"/>' + line('M29 43L51 21M40 16V6M31 6H49');
		}
		else
		{
			drawing = ends + line('M23 19L57 45V19L23 45ZM40 32V6M30 6H50');

			if (valveType === 'ball')
			{
				drawing += '<circle cx="40" cy="32" r="9" class="symbol-paper"/>' + line('M31 32H49');
			}
			else if (valveType?.includes('globe'))
			{
				drawing += '<circle cx="40" cy="32" r="5" class="symbol-fill"/>';
			}
		}
	}
	else if (kind === 'pipe')
	{
		drawing = line('M5 23H75M5 33H75M12 18V38M68 18V38');
	}
	else
	{
		drawing = line('M4 28H30M50 28H76') + '<circle cx="40" cy="28" r="9" class="symbol-fill"/>';
	}

	// All markup above is fixed application data; labels are inserted with textContent.
	svg.innerHTML = drawing;

	return svg;
}
