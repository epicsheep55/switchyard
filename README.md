# Switchyard

**Find a race condition, replay it, then test the fix.** Two trains can both receive clearance for one bridge. Two buyers can both get the last seat. Switchyard explores every allowed ordering in each finite model, finds a shortest failure and turns it into a repeatable test. The [Blood](https://blood-lang.org/) engine runs as a native CLI and a freestanding WebAssembly module.

**[Launch the interactive lab](https://epicsheep55.github.io/switchyard/)** · **[Reproduce a checkout race](https://epicsheep55.github.io/switchyard/#tickets/2/1)** · [Watch the 38-second demo](https://epicsheep55.github.io/switchyard/walkthrough.mp4)

[![Switchyard showing a miniature railway, the occupied bridge and its shortest counterexample](docs/conflict.png)](https://epicsheep55.github.io/switchyard/#v1/2/1/0/00110011/8)

## Can two buyers get the last seat?

Yes, if both requests read the same balance and the write trusts that earlier reading. In [Ticket office](https://epicsheep55.github.io/switchyard/#tickets/2/1), **4 of 6** possible schedules sell the same seat twice. Put the stock check inside the write and **0 of 6** oversell.

The [SQLite example](examples/ticket_office.py) runs the same buyer order through two real database implementations. Each buyer has its own connection. A separate observer checks the committed stock and ticket count after every step. A failed check can block a build. No sleeps or lucky timing are involved.

**Try it with Python 3.11+ alone.** [Download the source](https://github.com/epicsheep55/switchyard/archive/refs/heads/main.zip), extract it and run these commands from the project root. The first command replays a saved Blood result. The second runs all six action orders against each implementation in twelve fresh SQLite databases.

```sh
python examples/ticket_office.py --saved 2 1 --gate atomic
python -m unittest discover -s tests -p test_last_seat.py
```

Change `atomic` to `naive` to see a failing gate with exit code 3. Use **Save trace** in the online demo to [replay another case locally](docs/ticket-office.md#bring-a-trace-from-the-browser).

[Run the regression test or plug in a test fixture](docs/ticket-office.md) · [Inspect the model](tickets.blood) · [See the integration tests](tests/test_ticket_office.py)

## Try the railway in a minute

1. Start **Stale clearance** and press **Play trace**. Both trains see the bridge free. B1 enters. R2 uses its old reading to get a second grant. [Jump to the conflict](https://epicsheep55.github.io/switchyard/#v1/2/1/0/00110011/8).
2. At the conflict, choose **Apply verified guard**. The simulator rewinds to the last shared state. Press **Continue** to see the guard hold R2 while B1 clears. [Replay the repair](https://epicsheep55.github.io/switchyard/#v1/2/1/1/001100100111/7).
3. Open **State graph**, select a node and **Visit state**. Use **Dispatch** to branch from that state. A replay link stores only the input moves and cursor. Blood recomputes the graph on the recipient’s device.

[Try a two-move deadlock](https://epicsheep55.github.io/switchyard/#v1/2/2/0/01/2) to see why mutual exclusion alone is insufficient. In **Compare policies**, choose **Double fault** with four trains. **Schedules** can jump directly to any of 2,225,214 terminal sequences.

## A result worth investigating

With two trains and a stale check, **84** schedules end in a shared block and **74** finish. A simple policy repair is to recheck the locks on grant. That makes **26** schedules possible, all successful.

A different repair keeps the original policy and supervises its moves. The synthesizer disables **four transitions** from states that can still finish into states that cannot. All **74** successful schedules survive. The reduced graph is then checked again for exclusive occupancy and eventual arrival. These are counts of event orders, not probabilities or throughput.

| Controller with two trains | States | Edges | Clear | Conflict | Stuck |
| --- | ---: | ---: | ---: | ---: | ---: |
| Stale clearance | 48 | 70 | 74 | 84 | 0 |
| Stale clearance + guard | 45 | 66 | 74 | 0 | 0 |
| Recheck with both other safeguards | 40 | 54 | 26 | 0 | 0 |
| Split locks | 27 | 28 | 2 | 0 | 4 |

[Generated results for 24 railway and 14 booking configurations](docs/results.json) · [Why the supervisor works](docs/model.md#synthesizing-the-guard)

## Where the engineering lives

| Source | Responsibility |
| --- | --- |
| [yard.blood](yard.blood) | One pure state transition system for 2–4 trains, lock ownership, physical occupancy, the invariant and the temporal property. |
| [report.blood](report.blood) | Exhaustive graph exploration with Blood’s `verify` package, exact path counts, guard synthesis and fresh checks of the guarded model. |
| [schedule.blood](schedule.blood) | Direct access to a schedule by outcome and ordinal, skipping entire subtrees using suffix counts. |
| [tickets.blood](tickets.blood) | A second transition system with request-local observations, a stock invariant and a shared before/after replay. |
| [main.blood](main.blood) · [terminal.blood](terminal.blood) | A bounded output ABI and a native CLI with explicit environment and I/O effects. |
| [web/engine.js](web/engine.js) · [web/session.js](web/session.js) | Host boundary, validation, supervised graph projection and deterministic trace playback. |
| [web/world.js](web/world.js) · [web/atlas.js](web/atlas.js) | Original procedural Three.js scenery, articulated trains, SVG track plan and an interactive graph of reachable states. |

[![State graph with the shortest failing schedule highlighted in ivory](docs/atlas.png)](https://epicsheep55.github.io/switchyard/)

## Run it

The [live app](https://epicsheep55.github.io/switchyard/) works in a current browser with WebAssembly. A track schematic is available without WebGL. The build produces a single offline HTML file with embedded code, fonts and Wasm. No service, credentials, analytics or runtime downloads are required.

For development, use [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang and LLD with `wasm-ld`, and Node.js 22 or newer. The compiler version and [locked verification package](package.lock) matter. Blood is evolving quickly. See [build and test notes](docs/development.md) for Windows and troubleshooting.

```sh
git clone https://github.com/epicsheep55/switchyard.git
cd switchyard
npm ci --ignore-scripts
npm run verify
```

Open `dist/index.html` directly, or run the engine without the web dependencies.

```sh
blood build switchyard.main -o switchyard
./switchyard 2 1
./switchyard --matrix 4
./switchyard --json 3 6
./switchyard 4 5 --pick conflict --rank 1143911
./switchyard --tickets 2 1 --gate atomic
```

Use `.\switchyard.exe` on Windows. CLI ranks start at zero. The browser numbers schedules from one.

## Verification

With Python 3.11+ and Chrome installed, run `npm run verify:all` for the complete suite. See the [development guide](docs/development.md) for prerequisites and overrides.

| Check | Reference run on Windows x64 |
| --- | --- |
| Blood 0.0.28 | Zero lint findings. The same 20 tests passed on the VM and native targets. |
| Node.js | 58 tests passed with native parity enabled. |
| Python and SQLite | 11 tests passed, including all six last-seat orders against both implementations. |
| Chrome | Desktop walkthrough, ten viewport sizes, mobile ticket replay, export validation and fallback without WebGL passed. |

- Blood tests run on the VM and native backends. They include a deliberately shallow search, a known faulty controller and an inverse check of schedule ranks.
- An [independent oracle](tests/oracle.test.mjs) enumerates even unreachable phase tuples. It checks the Wasm report against a separate implementation and compares all 24 native reports with Wasm.
- A [full history walk](tests/histories.test.mjs) visits 16,769,313 prefixes, including 3,935,177 terminal histories. It verifies that a path survives the guard exactly when it completes.
- [Playback and replay validation](tests/navigation.test.mjs) covers every reachable state before and after supervision. [Sampled geometry checks](tests/clearance.test.mjs) cover the visual turnout clearances.
- A [separate booking oracle](tests/tickets.test.mjs) enumerates the buyer histories. The [database suite](tests/test_ticket_office.py) replays one selected history per configuration against both SQLite implementations, including rollback checks.
- `npm run test:browser` exercises the built app in isolated, offline Chrome sessions, including mobile layouts, the no-WebGL fallback and replay import/export.

## Scope and provenance

The railway model assumes discrete atomic actions on a single protected block and excludes continuous time, real braking, communication loss and arbitrary waiting. The booking model separates a read from one indivisible reservation transaction. Neither proof extends beyond the [stated assumptions](docs/model.md). Replaying a counterexample in SQLite tests that specific history. **Do not use the simulator to control real equipment.**

Created as an AI-assisted portfolio project. The repository includes the executable specifications, independent reference checks, test cases and [design trade-offs](docs/model.md) needed to inspect the work. See [third-party acknowledgements](notices/README.md).
