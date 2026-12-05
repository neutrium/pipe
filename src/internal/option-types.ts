/** Zero or one supplied value; all competing keys must be absent or undefined. */
export type ExclusiveOptions<T> = {
	[K in keyof T]: { readonly [P in K]?: T[P] } & { readonly [P in Exclude<keyof T, K>]?: never }
}[keyof T];

/** Preserve exclusive alternatives when deriving convenience option shapes. */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
