# Model, evidence and limits

Switchyard studies two concurrency bugs on the same railway. A train holds a block temporarily. A ticket purchase consumes inventory permanently. Both models explore orders of atomic operations. Neither uses a clock.

## The bridge

Two to four trains queue on opposite sides. B1 and Y3 leave the west, R2 and V4 the east. The later train in each direction cannot finish its check before its predecessor clears. A state is the vector of phases, encoded as a base-seven integer with the first train in the least significant position. All trains start at phase zero.

| From | Transition | Condition |
| --- | --- | --- |
| 0 · queued | Request | Free unless split locks are enabled. In that case the predecessor must have cleared and the entrance lock must be free. |
| 1 · requested | Check | Predecessor clear and both locks available to this train. |
| 2 · checked | Grant | Both locks still available, unless the controller trusts the old check. |
| 3 · authorized | Enter block | Always allowed by the base controller. |
| 4 · occupying | Nose exits | Always allowed by the base controller. |
| 5 · nose out | Tail clears | Always allowed by the base controller. |
| 6 · clear | None | This train has finished. |

An action advances exactly one train by one phase. Lock availability ignores that train’s own locks. A train holds both ends in phases 3, 4 and 5, except under early release. Occupancy includes phases 4 and 5 regardless of lock ownership. The distinction is intentional. Two overlapping grants are observable even in a run where actual entry is prevented by a supervisor.

### Fault masks

Add the active bits. The three switches in the app express the positive safeguards, so an enabled safeguard clears its fault bit.

| Bit | Fault | Effect |
| ---: | --- | --- |
| 1 | Stale check | Grant uses the earlier reading without rechecking. |
| 2 | Split locks | Request reserves the origin end during phases 1 and 2. |
| 4 | Early release | The reservation ends as soon as the nose exits. |

Faults interact. With split locks, two requests can deadlock before either train reaches its check. With masks 6 and 7 there are both deadlocks and shared-block conflicts. The default replay prioritizes a shortest **conflict**. A shorter deadlock can still be selected through Schedules.

### What the checker decides

[The model](../yard.blood) implements `verify.Model` and `verify.Temporal`. [Analysis](../report.blood) runs the following passes.

1. Check the invariant `popcount(aboard) ≤ 1` using exact breadth-first exploration. On violation, retain Blood’s shortest action trace. `checked` counts states **discovered** when this pass stopped, including states waiting in the queue.
2. Explore again without stopping the whole search at a broken invariant. Each individual path still stops at its first conflict, a deadlock, or completion. This gives the full outcome graph used for counting and the interface.
3. If safety passed, check `Eventually(Arrived)` on the exhausted space without a fairness assumption. In this model every move strictly increases the sum of phases. An unfinished sink is therefore enough to disprove progress. A temporal witness need not choose the nearest sink. The UI uses the first matching breadth-first sink for a shortest replay.
4. Refuse to export a proof on unknown, bounded, sampled, inconsistent or incomplete results. After a safety failure the separate progress result is `skipped`, even when the census has found deadlocks.

All 24 instances are checked at their full finite size. The largest reachable graph has 352 states, while four trains give 2,401 possible phase tuples. The maximum execution length is 24 moves. Changing these bounds requires revisiting arithmetic widths and the UI.

## Synthesizing the guard

Let `C(s)` be the number of complete suffixes from state `s`. Assign one to the all-clear terminal and zero to other terminals. At an open state, sum `C(t)` over its outgoing edges. Compute the analogous counts for conflicts and deadlocks. Equal successor states share a suffix count, but every distinct prefix contributes separately.

Since every edge increases the phase sum by one, reverse breadth-first order is a valid evaluation order. The count pass takes **O(V + E)** time at the fixed train bound. For four trains even the unrestricted ordering count `24! / (6!)⁴` fits in an unsigned 64-bit integer.

The supervisor keeps an edge `s → t` exactly when `C(t) > 0`.

- Every originally successful schedule survives. At each step its own remaining suffix is a witness that the next state is viable.
- From a viable nonterminal there is a successor with a positive count. The guard therefore cannot create a deadlock at a reachable viable state.
- All maximal guarded paths terminate because the phase sum is bounded. The only viable terminal is completion.
- Re-enabling a rejected edge at a reachable state would allow entry into a region with no successful suffix. This maximality is relative to this specific finite model, with all actions controllable and the entire state observable.

The implementation builds a table of allowed train bits and runs the invariant **and** temporal checks again. `cut` counts rejected choices from viable states. It is different from subtracting the two total edge counts when entire nonviable regions disappear.

### A schedule by number

[Schedule selection](../schedule.blood) sorts sibling moves by train ID. Each successor contributes a contiguous interval of ordinals whose length is its suffix count for the requested outcome. Subtract whole intervals until the ordinal falls inside one. The selector never materializes the preceding schedules. Building its index costs O(V) after exploration at the fixed bound. A walk then examines at most four candidates per step.

The schedule picker numbers its choices from one. The CLI `--rank` argument and Wasm ordinals start at zero. Human-facing train and buyer labels start at one in both the CLI and the browser. JSON traces, replay tokens and ABI actor IDs start at zero. The [last conflict in the largest case](https://epicsheep55.github.io/switchyard/#v1/4/5/0/3211111133330000/16) has CLI ordinal `1143911`.

## Ticket office

In the [booking model](../tickets.blood) each buyer performs two atomic operations in order. First, a read observes the current committed balance. Later, a reservation either succeeds or fails. Pending requests remember only whether their read was positive. No other decision depends on the exact value. The count of successful buyers determines the current balance.

The naive write relies on that observation. The guarded write also requires a positive balance **at the instant of the decrement**. A sale and its ledger insert commit as a single operation. Duplicate requests, cancellations, rollback failures and changes to capacity during a run are outside this model.

With one seat, the shortest counterexample has the action order `[0,1,0,1]`. The two buyers read one seat before either writes. The stale controller can issue both tickets. The conditional write refuses the second reservation. The [SQLite adapter](../examples/ticket_office.py) reproduces the schedule against an actual temporary database, with one connection per buyer and a separate observer.

A census stops each unsafe schedule at the first oversell. In larger examples the witness can end before every buyer acts. The atomic replay shown uses the **same prefix**. Its safety verdict covers all orders, including those beyond that prefix. For five buyers, an implementation that never oversells has `10! / 2⁵ = 113,400` complete interleavings.

[Run the implementation check or supply an adapter](ticket-office.md).

## Boundaries

A proof here is evidence about a finite transition system, under its assumptions. Playback interpolates positions between committed states, and the protected block extends beyond the deck to the striped posts. Mesh clearance tests sample visual frames. They do not establish continuous physical safety. The SQLite adapter tests chosen executions of one implementation. It does not establish correctness of every service, isolation level, retry policy or interleaving of a production system.
