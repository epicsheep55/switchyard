# Build, run and verify

## Toolchain

- [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) with its matching standard store and the [Blood skill](https://github.com/anomalyco/blood/blob/v0.0.28/skills/blood/SKILL.md). The package lock pins the official [verify](https://github.com/anomalyco/blood/tree/v0.0.28/pkg/verify) package to the same tag.
- Clang and LLD, including the `wasm-ld` executable. The tested Windows environment used LLVM 22.1.8, MSVC build tools and a Windows SDK. Blood’s Windows target is experimental. See the [Windows bootstrap notes](https://github.com/anomalyco/blood/blob/v0.0.28/docs/windows-bootstrap.md).
- Git for the first dependency fetch. The model and CLI have no npm or Python dependency.
- Node.js 22+ with npm for web packaging and cross-target tests. The reference run used Node.js 24.22.
- Optional Google Chrome for browser acceptance and Python 3.11+ with built-in SQLite for the database adapter.

Open a new shell after changing PATH. Check the tools before building.

```sh
blood --version
clang --version
wasm-ld --version
node --version
```

## Three useful starting points

To try the database regression independently, [replay a saved trace](ticket-office.md#run-without-a-build) with Python 3.11+ and its standard SQLite module. The following paths also compile the model itself.

**Read and run the model.** From the repository root, these commands use the Blood toolchain alone. The first dependency sync may need network access.

```sh
blood check
blood lint
blood test --engine vm
blood test --engine native
blood run switchyard.main -- --tickets 2 1
```

**Build the complete app.** The Node build explicitly targets the native entry point and the exported freestanding path separately. Browsers have no ambient terminal, filesystem or environment effects.

```sh
npm ci --ignore-scripts
npm run build
```

| File | Use |
| --- | --- |
| `build/switchyard` or `build/switchyard.exe` | Native CLI, human and JSON output. |
| `build/switchyard.wasm` | Standalone model with no host imports. |
| `dist/index.html` | Self-contained demo. Double-click the file. No local web server needed. |

Use `npm run web` to rebuild only the browser assets after a JS or CSS edit. It reuses the existing Wasm module. After a Blood change, run the full build. The static site is published separately to keep generated code out of the source tree.

**Reproduce the evidence.**

```sh
npm run verify
npm run test:browser
python -B -m unittest discover -s tests
```

`npm run verify` checks Blood, runs its VM and native tests, builds both targets, compares them against the independent oracle, validates the supervised graph, walks every history and compares the checked-in evidence. `npm test` alone uses existing build artifacts. It is a fast development check and can skip CLI parity when the native binary is absent.

`npm run verify:all` runs the complete suite, including SQLite and Chrome. Set `SWITCHYARD_PYTHON` to your Python executable or `CHROME_BIN` to an installed Chrome executable when discovery is unsuitable. Browser tests use a fresh offline profile and software WebGL, followed by a second launch with WebGL disabled. They leave the regular browser profile untouched.

`npm run format:check` checks JS and CSS formatting. After an intentional model change, inspect the oracle and outcome differences before running `npm run results` to regenerate [results.json](results.json).

## Controls

| Action | Control |
| --- | --- |
| Play or pause | Space, or the yellow button |
| Previous / next / restart | Left arrow / right arrow / R |
| Choose a move or visit a state | D for Dispatch, G for the graph |
| Follow a train | Click its colored label |
| Orbit / pan / zoom | Drag / Shift-drag / wheel or pinch |
| Recenter or expand | 0 / F |
| Night / sound / help | N / M / ? |
| Import or export a replay | Schedules |
| See the booking race | Ticket office |

A shared trace is encoded in the URL fragment. Only the version, train count, fault mask, supervisor flag, action list and cursor are accepted. The local engine rejects out-of-range IDs, impossible transitions and unfinished or overlong traces. No state or proof is trusted from a replay. Ticket links use `#tickets/BUYERS/SEATS`.

## Boundary between Blood and the browser

The three exported operations each return the number of output bytes required. A short buffer is left untouched. A zero return means invalid input or inconclusive analysis.

| Operation | Inputs before the output buffer | Output |
| --- | --- | --- |
| `yard_run` | trains, fault mask | UTF-8 JSON, all reachable states and guard bits |
| `yard_pick` | trains, mask, outcome, ordinal | Raw zero-based train bytes, one per move |
| `yard_tickets` | buyers, seats | UTF-8 JSON, both policies and a shared witness |

In JavaScript the trailing ABI arguments are `ptr, capacity`. Allocate with `blood_alloc(size, 16)`, rebuild the memory view after each call because Wasm memory can grow, and release with `blood_free(ptr, size)`. The app discards a trapped instance. See [engine.js](../web/engine.js) and the [buffer guard tests](../tests/oracle.test.mjs).

The client derives a filtered graph from the permit bits, verifies its dimensions against the returned supervisor proof and uses only exported edges for navigation. A motion can be paused without committing a fractional state. The diagram and 3D signals use the same entry test. If WebGL is unavailable the SVG schematic remains interactive.

## Troubleshooting

- **Unknown language constructs or exports.** Check `blood --version` and PATH before upgrading. Blood is pre-release software. The app was tested with the pinned version.
- **Missing linker.** Check that both the native linker and `wasm-ld` are on PATH. Installing only a C compiler may leave the Wasm linker out.
- **Dependency access.** A checkout of the official Git repository containing the pinned tag can be supplied through `BLOOD_PKG_OFFICIAL_REPO`. The package lock is still validated.
- **Browser blocks Wasm.** Use a current browser that permits local WebAssembly, or run the CLI. No browser security settings need to change.
