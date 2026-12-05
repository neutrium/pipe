# Development and releases

Use Node.js 24 or newer and pnpm 11.5.0 (pinned in `package.json`). Install dependencies with `pnpm install --frozen-lockfile`, then run `pnpm test` for the complete test suite. It builds once, checks consumer declarations, runs all Vitest tests, and tests the actual npm archive in an isolated temporary consumer. Use `pnpm run build` to compile only.

The isolated consumer installs the archive and its dependencies, checks every public JavaScript entry point, compiles the consumer type tests with its own TypeScript installation, and runs all 41 tree-shaking and bundled initialization checks. The compiler uses a standalone configuration without repository path aliases or source-file fallbacks. Temporary files are removed on success or failure. Installation uses pnpm's store when available and may need registry access for missing dependencies. Package lifecycle scripts are disabled during packing and installation to avoid rebuilding or recursively running the test suite.

CI uses `pnpm test --archive-output /absolute/path/package.tgz` to save the exact tested archive after all checks pass. The destination directory must already exist.

## Test organisation

`pnpm test` is the complete release check and builds once. For focused work:

| Command | Scope |
| --- | --- |
| `pnpm run test:unit` | Vitest behavior and regression tests against the existing build; append a spec path to narrow the run. |
| `pnpm run test:types` | Compile the consumer declaration fixtures against the existing build. |
| `pnpm run test:package` | Build, pack, and verify an isolated consumer, including exports, declarations, and browser bundles. |
| `pnpm run test:built` | All checks using the existing build. |

Run `pnpm run build` after source changes before using the commands that reuse
compiled output. The complete `pnpm test --archive-output <path>` command remains
the CI entry point for retaining the verified package.

Catalogue examples live in `spec/catalogue-dimensions.spec.js`; independent reference tables and exhaustive integrity checks remain in `spec/catalogue-audit.spec.js`. Runtime exports, blocked deep imports, and packed file checks belong to `spec/package-consumer/runtime.mjs`. Compile-time export contracts remain in `spec/public-surfaces.test.ts`. Keep regressions with the feature they protect, and use `spec/helpers/error-from.js` when checking several properties of a single thrown error.

Test ownership follows features rather than the change that introduced a case:

| Area | Specs |
| --- | --- |
| Segment construction and conveniences | `segments.spec.js` |
| Segment normalization, roughness and JSON encoding | `segment-definitions.spec.js` |
| Segment edits and connection compatibility | `segment-editing.spec.js` |
| Network construction, edits/batches and refinement | `network.spec.js`, `network-editing.spec.js`, `network-refinement.spec.js` |
| Hydraulic model selection and physical reference data | `losses.spec.js` |
| Shared pump/valve normalization, error paths and source exclusivity | `equipment-performance.spec.js` |
| Pump curves, valve characteristics and their persistence | `pumps.spec.js`, `valve-performance.spec.js` |
| Trusted-definition reuse and cache validation boundaries | `shared-definition-cache.spec.js` |
| Catalogue factories, provider configuration and per-row parity | `catalogue-components.spec.js`, `catalogue-pipes.spec.js`, `catalogue-providers.spec.js` |

Shared performance contracts run against both public normalizers and the generic component constructor. Keep physical rules in the pump/valve suites. Validation fixtures should otherwise be valid and assert the expected code and field, so an earlier failure cannot accidentally satisfy the test. Adoption contract tests use explicit expected errors for both catalogue and adapter paths, rather than using one implementation as the oracle for the other. Cache regressions check reuse and validation work with scoped spies; timing comparisons belong in benchmarks.

The provider parity suite checks every fitting row against its source data and compares the focused and built-in construction paths in the same case. Keep the independent dimensional reference fixtures and validation matrices exhaustive; these cover different inputs rather than repeating one assertion. Use `spec/helpers/unchanged-assembly.js` to verify failed edits preserve snapshots, JSON, cached views and lookup identities. Keep fixtures local when they describe a particular scenario instead of adding a shared fixture with many switches.

Run `pnpm run benchmark` from a repository checkout to measure shared-definition construction and catalogue searches. `BENCH_ITERATIONS` and `BENCH_SAMPLES` control the workload. See [benchmark guide](../benchmarks/README.md) for measurement details and the recorded before/after comparison.


## Publishing a release

Run `pnpm install --frozen-lockfile` to install dependencies and `pnpm test` to build the library and run the type checks and test suite. Generated `dist/` output is ignored by Git and included in npm packages. `pnpm pack` builds it automatically.

GitHub Actions runs CI for pull requests and pushes to `main` or `master` on Node.js 24.0.0, 24.x, and 26.x. Each matrix job also installs its packed archive into an isolated consumer and checks runtime imports and TypeScript declarations.

The Node.js 24.x archive is retained only after those checks pass; the release workflow publishes that exact archive with `pnpm publish` and npm trusted publishing, without rebuilding it.

To release, update `package.json` and `pnpm-lock.yaml`, then push a matching `v<version>` tag. The release workflow runs CI, publishes the verified package to npm, and creates a GitHub release. Prerelease versions use the npm `next` tag; stable versions use `latest`.

## Building documentation

Run `pnpm run docs:install` once to install the isolated TypeDoc tools, then `pnpm run docs` to generate the API reference in `docs/`. Run `pnpm run docs:check` to validate documentation without generating HTML. The documentation tools use TypeScript 6 independently of the library compiler.

Run `pnpm run docs:demo` after `pnpm run docs` to include the interactive demo in `docs/demo/`. The Documentation workflow publishes this site from the default branch. Set the repository's Pages publishing source to **GitHub Actions**.

### Demo coverage

Run `pnpm run demo` for the Pipe Explorer. It uses the current source to demonstrate all five dimensional catalogues, custom geometry, unit conversion, areas, volumes, surface areas and material mass. The assembly section discovers elbow and valve correlations across fixed-K, 2K, 3K and equivalent-length datasets, retains their source data, and connects a run and optional sample pump through `PipeNetwork`. Add pipe segments from the explorer, then select a segment to edit its length, roughness, fittings, valves and optional inlet pump. Segments and their inline equipment can be reordered or removed independently. Existing segments retain their pipe definitions when the explorer selection changes; use the explicit apply action to replace a selected segment’s pipe. Connected bores must match. Every downloadable network JSON snapshot is restored with `PipeNetwork.fromJSON()` before it is offered for export. The demo stores physical and reference data; it does not solve flow or pressure.

`spec/demo-assembly.spec.js` checks catalogue choices, assembly persistence and invalid-input rejection. Build the demo with `pnpm run docs:demo` to check its TypeScript and produce the static GitHub Pages assets.
