# Construction and catalogue benchmarks

Run `pnpm run benchmark` from the repository checkout. It builds the package and runs `construction.mjs` with exposed garbage collection. The defaults are 1,000 attachments per sample, 20 searches per sample, and five samples. Override these with `BENCH_ITERATIONS` and `BENCH_SAMPLES`; searches use one-fiftieth of the attachment count, with a minimum of five. After building, the script can also be run directly with `node --expose-gc benchmarks/construction.mjs`.

Each case warms up before measurement. These are repeated-use measurements, appropriate for many installed items sharing a physical definition. The custom port contains 100 nested data records to exercise recursive adoption. Results remain live through the sample's memory measurement.

Each JSON output row contains median time per operation, heap growth before explicit collection, and retained heap growth after collection. Heap growth is not total allocated bytes: automatic collection can occur during a sample, and runtime caches and measurement overhead affect the readings. Use the timings for comparisons and the heap values as diagnostics, not fixed memory budgets.

## Recorded comparison

Measured locally on Node.js v26.12.0 using the default workload and five-sample medians, before and after the shared-definition/search optimizations. A search operation returns the entire matching result array; an attachment operation constructs one component.

| Operation | Before (ms/op) | After (ms/op) | Speedup |
|:----------|---------------:|--------------:|--------:|
| Elbow using a shared built-in port | 0.01752 | 0.00219 | 8.0× |
| Tee using a shared custom port | 0.03027 | 0.00173 | 17.4× |
| Adapter using a shared pipe | 0.01658 | 0.00819 | 2.0× |
| Steel search, all results | 15.286 | 14.638 | 1.04× |
| Steel search, minimum bore 800mm | 15.240 | 6.038 | 2.5× |
| PE search, minimum bore 1500mm | 7.193 | 1.701 | 4.2× |

The changes avoid temporary validation ports on repeated attachment, repeated traversal of adopted data, and full pipe geometry for rejected search candidates. They do not promise a smaller final network representation: callers still receive fresh component instances and fresh search results. Weak caches do not keep definitions alive, and cached custom ports reuse the original definition rather than retaining a normalized copy. Results vary with hardware, runtime, catalogue filters and custom data; benchmark representative application inputs as well.

Correctness checks compare searches against full-construction filtering at exact and sub-double-precision thresholds, and verify that accessor-backed definitions, invalid frozen inputs and failed construction cannot bypass validation.

## Hydraulic resolution and assembly

`pnpm run benchmark` also runs `hydraulic-assembly.mjs`. To run these cases alone
after building, use `node --expose-gc benchmarks/hydraulic-assembly.mjs` with the
same `BENCH_ITERATIONS` and `BENCH_SAMPLES` controls. `BENCH_SIZES` is a comma-separated
list of placement counts, defaulting to `100,1000,10000`. Resolution and cached
reads use the configured iteration count; other cases use
`max(1, floor(BENCH_ITERATIONS / size))` operations per sample. For example:

```sh
BENCH_ITERATIONS=1000 BENCH_SAMPLES=5 BENCH_SIZES=100,1000,10000 node --expose-gc benchmarks/hydraulic-assembly.mjs
```

Cases measure construction with shared valve/segment definitions, first and cached snapshots, cached collection reads, a node replacement, batches replacing nodes or standalone components, and JSON encoding/decoding. `BENCH_BATCH_SIZE` sets the number of replacements (default 10, capped at the
placement count); increase it to measure large design updates. Fixtures for edits and first snapshots are constructed before timing and memory baselines; each operation gets a fresh fixture. Construction includes the network builder and indexes but excludes shared equipment definitions. Encoding starts from a cached network snapshot; decoding includes parsing, validation and builder reconstruction.

Shared valves are fully frozen. Each case warms up before measurement; mutable characteristics exercise the uncached resolver. Inputs and results remain live through measurement, and retained bytes are heap deltas after GC. For edit cases these are *incremental* deltas above the input network, not the total size of the network. Negative small deltas can reflect collection/runtime noise. Without `--expose-gc`, retained bytes are reported as `null`. Large JSON cases can dominate runtime and memory; reduce sample counts or sizes for quick checks.

The historical comparison below used the former fixed 200-placement workload; its figures should not be directly compared with the expanded cases.

Local comparison on Node.js v26.12.0, 1,000 iterations and three-sample medians, before and after trusted normalization/snapshot reuse:

| Operation | Before (ms/op) | After (ms/op) |
| --- | ---: | ---: |
| Resolve a trusted valve | 0.01196 | 0.000217 |
| Resolve mutable characteristics | 0.01208 | 0.01309 |
| Network with 200 shared valves | 30.63 | 1.98 |
| Network with 200 segment snapshots | 2.06 | 1.07 |

Retained heap growth for the shared-valve network case fell from about 677 KB to 122 KB per network in this workload. These are diagnostic heap deltas, not total allocations or guaranteed application memory usage. Mutable inputs intentionally remain uncached. Small timing differences, especially on that path, should be remeasured on the target runtime and workload.


## Incremental batch index comparison

Local Node.js v26.13.0 measurements, three-sample medians, 100 iterations, `BENCH_SIZES=1000,10000`, and the default ten node replacements per batch:

| Assembly | Previous full draft index rebuilds (ms/batch) | Incremental draft indexing (ms/batch) |
| --- | ---: | ---: |
| 1,000 placements | 2.726 | 1.108 |
| 10,000 placements | 35.868 | 16.986 |

These timings include initial draft indexing and full final connection validation; fixture construction is excluded. Identity/position updates within replacement batches no longer rebuild the complete index per command. Array-order changes such as removal and refinement may still scan collections. Heap deltas remain GC-sensitive diagnostics; reduced indexing work does not imply lower measured heap growth in every sample. The suite also checks large replacement batches by counting index visits, avoiding a machine-specific timing threshold in tests.


## Performance normalization and catalogue adoption

The construction suite also measures ASME catalogue creation and pump/valve construction from shared, mutable 100-point interpolation inputs. Each operation returns a fresh definition; curve normalization remains inside the timed work.

Local Node.js v26.13.0 comparison using 300 operations per sample and five-sample medians, before and after removing the second performance snapshot and the throwaway pipe component:

| Operation | Before (ms/op) | After (ms/op) |
| --- | ---: | ---: |
| Catalogue pipe / ASME | 0.06351 | 0.05809 |
| Pump / 100-point curve | 0.41133 | 0.34998 |
| Valve / 100-point curve | 0.37595 | 0.30822 |

Run with `BENCH_ITERATIONS=300 BENCH_SAMPLES=5 BENCH_SIZES=100 pnpm run benchmark`. The catalogue path retains dimension, nominal-size and recursive adoption checks. Public performance normalizers still copy caller-owned inputs; component construction now validates its existing snapshot directly. These changes remove temporary objects rather than changing the stored network representation. Retained heap stayed broadly similar in this run, and transient heap readings varied with garbage collection; no fixed memory reduction is claimed.


## Reusing validated attachments and segment replacements

The hydraulic assembly suite includes attachment of a shared valve with a 100-point interpolation curve and metadata containing 100 records. Segment replacement cases use a saved segment containing 100 placements of that valve. Definitions and network fixtures are built before timing. Each operation receives a fresh fixture, and the same-ID case replaces the installed segment with its already-normalized snapshot.

Local Node.js v26.13.0 comparison, five-sample medians with 300 attachments and three replacements per sample:

| Operation | Before (ms/op) | After (ms/op) |
| --- | ---: | ---: |
| Attach shared 100-point valve | 0.34475 | 0.00177 |
| Replace same-ID 100-valve snapshot | 85.03381 | 0.02867 |
| Replace one of 100 inline valves | 163.20632 | 83.67197 |

Reproduce after building with:

```sh
BENCH_ITERATIONS=300 BENCH_SAMPLES=5 BENCH_SIZES=100 node --expose-gc benchmarks/hydraulic-assembly.mjs
```

Attachment now skips repeated normalization of constructor-validated standard fields, while still checking connections, placement options and custom data. Only components with stable validated ports enter the weak cache; structural, prototype-forged and accessor-backed definitions retain full validation. Same-ID replacements reuse their normalized segment rather than traversing its contents again. Changed IDs still require normalization and collision checks.

The large same-ID improvement measures reuse of an existing populated snapshot, not replacement from arbitrary raw input. Inline replacement still normalizes the changed segment once, and retains broadly the same resulting data size. Heap deltas for the same-ID case fell sharply because a second segment graph is no longer retained; small or negative post-GC readings remain measurement noise. These workload-specific timings do not predict hydraulic solver performance.
