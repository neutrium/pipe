import type { PortDefinition } from '../connections/Port.js';
import { verifiedPorts } from '../internal/portCache.js';

type Ports = Readonly<Record<string, PortDefinition>>;
type Binding = readonly (readonly [string, PortDefinition])[];

/** Only library-validated outputs enter this cache; caller-frozen input is not trusted. */
export class NormalizedCache<T extends object>
{
	#bindings = new WeakMap<T, Binding>();

	remember(value: T, ports: Ports): T {
		const binding: [string, PortDefinition][] = [];

		for (const name of Object.keys(ports))
		{
			const descriptor = Object.getOwnPropertyDescriptor(ports, name);
			const verified = descriptor && 'value' in descriptor ? verifiedPorts.get(descriptor.value) : undefined;

			if (!verified)
			{
				return value;
			}

			binding.push([name, verified]);
		}

		this.#bindings.set(value, binding);
		return value;
	}

	matches(value: T, ports: Ports): boolean {
		const binding = this.#bindings.get(value);

		if (!binding || Object.keys(ports).length !== binding.length)
		{
			return false;
		}

		for (const [name, previous] of binding)
		{
			const descriptor = Object.getOwnPropertyDescriptor(ports, name);
			const current = descriptor && 'value' in descriptor ? verifiedPorts.get(descriptor.value) : undefined;

			if (!current)
			{
				return false;
			}

			if (current === previous)
			{
				continue;
			}

			// Adoption may replace a normalized Port with an equivalent, frozen structural port.
			if (
				!current.internalDiameter.eq(previous.internalDiameter) ||
				current.connection !== previous.connection ||
				current.nominalSize?.system !== previous.nominalSize?.system ||
				current.nominalSize?.value !== previous.nominalSize?.value ||
				(current.outerDiameter === undefined ? previous.outerDiameter !== undefined : previous.outerDiameter === undefined || !current.outerDiameter.eq(previous.outerDiameter))
			) {
				return false;
			}
		}
		return true;
	}
}
