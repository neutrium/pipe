// Registered only after Component has normalized and locked its standard fields
// and verified that every port has stable data. Prototype identity and caller
// freezing are not evidence of validation. Weak keys do not retain definitions.
export const validatedComponents = new WeakSet<object>();
