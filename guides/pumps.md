# Pumps

A `Pump` connects a suction port (`inlet`) to a discharge port (`outlet`). Its curve gives the head the pump adds at a given volumetric flow and reference speed. To model a pump from a manufacturer's chart, start with the flow and head values you can read from the chart.

## Create a pump from a chart

`inlet` and `curve` are required. If the discharge connection matches the suction connection, omit `outlet`. If the two differ, supply a second `Port` for `outlet`.

```ts
import { Port, Pump } from '@neutrium/pipe';

const inlet = new Port({ internalDiameter: '100mm' });
const pump = new Pump({
    inlet,
    curve: [
        { flow: '0m3/h',  head: '40m' },
        { flow: '20m3/h', head: '32m' },
        { flow: '40m3/h', head: '20m' },
        { flow: '60m3/h', head: '4m' },
    ],
    efficiency: 0.8,
    metadata: { referenceSpeed: '1450 rpm' },
});
```

With this form, the curve passes through each point and follows a straight line between adjacent points. At 30 m³/h, halfway between the second and third points, it gives 26 m of head. Evaluating outside the measured range raises an error.

Supply at least two points. Flow and head must be finite and nonnegative. Each value can be a unit string or a `Quantity`. You can mix compatible units and list points in any order, but each flow must be distinct after conversion. A zero-flow measurement is optional.

The optional `efficiency` is a constant fraction greater than zero and at most one. Use `0.8` for 80%. Use `metadata` to record reference conditions such as test speed and fluid.

## Install the pump

Pass the pump to `addComponent` as the component definition. Map its inlet to the suction node and its outlet to the discharge node.

```ts
import { PipeNetwork } from '@neutrium/pipe';

const network = new PipeNetwork();
const suction = network.addNode({ name: 'Suction', elevation: '0m' });
const discharge = network.addNode({ name: 'Discharge', elevation: '0m' });
const placement = network.addComponent({
    name: 'Transfer pump',
    definition: pump,
    ports: { inlet: suction, outlet: discharge },
});
```

You can reuse the pump definition at several locations. Use each placement's `id` for its operating speed and other scenario settings. A hydraulic solver uses the pump and system characteristics to find the operating flow.

## Choose how to specify the curve

| What you have | What to pass as `curve` |
| --- | --- |
| Chart or datasheet points to join with straight lines | An array of [flow and head values with units](#create-a-pump-from-a-chart) |
| A table the curve should pass through, with control over interpolation or extrapolation | A scaled [interpolation definition](#interpolate-a-table) |
| Known polynomial or power-law coefficients | A scaled [equation definition](#use-a-known-equation) |
| Different equations or tables for different flow ranges | A scaled [piecewise definition](#combine-flow-ranges) |
| Measurements to approximate with a best-fit equation | A scaled [fit request](#fit-an-equation-to-measurements) |

For each scaled form, pass `{ definition, flowScale, headScale }`. The scales say what one unit on each numerical axis means. With the scales below, `[2, 32]` represents **20 m³/h of flow and 32 m of head**, and a flow domain of `[0, 6]` covers 0–60 m³/h. Both scales must be finite and positive. Choose them to match the units and coefficients of your source data.

```ts
const scales = { flowScale: '10m3/h', headScale: '1m' };
```

The following alternatives reuse these scales and the inlet port from the first example.

### Interpolate a table

Use `pchip` for a smooth curve that passes through the points and preserves the shape of each monotone interval. Choose `linear` for straight lines between points. The `extrapolation` setting controls what happens outside the domain. Choose `error` to reject the flow, `clamp` to hold the nearest endpoint head, or `linear` to extend the endpoint slope.

```ts
const tablePump = new Pump({
    inlet,
    curve: {
        ...scales,
        definition: {
            kind: 'interpolation',
            method: 'pchip',
            points: [[0, 40], [2, 32], [4, 20], [6, 4]],
            extrapolation: 'error',
        },
    },
});
```

### Use a known equation

For the equation `y = 40 − 3x − 0.5x²`, supply polynomial coefficients in ascending order, starting with the constant term. At 20 m³/h, `x = 2` and the equation gives 32 m of head.

```ts
const equationPump = new Pump({
    inlet,
    curve: {
        ...scales,
        definition: {
            kind: 'polynomial',
            coefficients: [40, -3, -0.5],
            domain: [0, 6],
        },
    },
});
```

For a power law such as `y = 40 − x²`, use the same wrapper with `definition: { kind: 'powerLaw', offset: 40, coefficient: -1, exponent: 2, domain: [0, 6] }`. If you already have a curve from `@neutrium/math`, pass `curve.toDefinition()` as the definition to retain its coefficients and any numerical scaling.

### Combine flow ranges

Use `piecewise` when the data source gives a different rule for each flow range. Put the segments in order with touching domains. Both segments below give 32 m at 20 m³/h. At a shared boundary the evaluator uses the segment on the right.

```ts
const piecewisePump = new Pump({
    inlet,
    curve: {
        ...scales,
        definition: {
            kind: 'piecewise',
            segments: [
                { kind: 'polynomial', coefficients: [40, -4], domain: [0, 2] },
                { kind: 'interpolation', method: 'linear', points: [[2, 32], [4, 20], [6, 4]] },
            ],
        },
    },
});
```

### Fit an equation to measurements

Use `fit` when measurements have scatter and you want an equation that approximates them. For a polynomial, specify the degree and provide at least `degree + 1` distinct flow values. Repeat measurements at the same flow can be included in a fit.

```ts
const measuredPump = new Pump({
    inlet,
    curve: {
        ...scales,
        definition: {
            kind: 'fit',
            model: 'polynomial',
            degree: 2,
            points: [[0, 40], [2, 32.1], [4, 19.9], [6, 4]],
        },
    },
});
```

For a power-law fit, choose `model: 'powerLaw'` and omit `degree`. The pump stores the observations and fitting options. Compiling the definition runs the regression. Inspect the returned diagnostics, such as the root mean square error (`diagnostics.rmse`), before using the fitted curve.

## Read the head at a given flow

Use `headAt()` with a unit-bearing string or Quantity to read the reference head:

```ts
const head = pump.headAt('30m3/h');
console.log(head.to('m').scalar.toNumber()); // 26
```

Flow must be finite and nonnegative with volumetric-flow units. The method compiles the curve lazily using the decimal backend and reuses it for subsequent calls. Pending fits run on first evaluation; fitting errors and the curve's domain/extrapolation policy apply. The result is a Quantity in the stored head scale's units.

To find the flow for a head, use `flowAt()`:

```ts
const flow = pump.flowAt('26m');
console.log(flow.to('m3/h').scalar.toNumber()); // 30
```

Head must be a finite, nonnegative length. Inversion searches only the curve's defined flow domain, even when forward extrapolation is enabled. It returns a Quantity in the stored flow scale's units and throws if there is no solution or multiple flows share that head (including a flat interval). Polynomial turning points and interpolation knots are checked so nonmonotonic curves do not silently select a branch. Inversion is numerical; fitted curves compile on first use, sharing the cache with `headAt()`.

For direct control over the math backend, you can also evaluate manually. Every input form exposes the same three fields on `pump.performance.curve`. Compile the definition once, divide the physical flow by the stored flow scale to get the numerical input, then multiply the result by the head scale. Here's how to look up 30 m³/h on the chart from the first example.

```ts
import { Curve } from '@neutrium/math';
import { Quantity } from '@neutrium/quantity';

const { definition, flowScale, headScale } = pump.performance.curve;
const { curve } = Curve.compile(definition);
const flow = new Quantity('30m3/h');
const x = flow.div(flowScale).scalar.toNumber();
const head = headScale.mul(curve.evaluate(x));

console.log(head.to('m').scalar.toNumber()); // 26
```

For unit-bearing sample arrays, Pipe sorts the points and stores a linear definition with scales of 1 m³/s and 1 m. Reading the stored scales lets the same calculation work with any input form. [Assembly snapshots and JSON](snapshots-and-json.md#preserved-data-and-restrictions) preserve the definition and scales, including pending fits. To save fixed coefficients from a fit, use the compiled curve's `toDefinition()` with the same scales.

For custom port names, supply pump performance on a `Component` and set `performance.flowPath` to the suction and discharge port names in that order. See [custom components](custom-components.md). For changes to older saved curves and TypeScript types, see the [v4 migration guide](migrating-v4.md).
