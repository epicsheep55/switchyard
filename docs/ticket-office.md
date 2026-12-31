# From a counterexample to a database regression test

[Open the last-seat example](https://epicsheep55.github.io/switchyard/#tickets/2/1) · [Blood model](../tickets.blood) · [SQLite adapter](../examples/ticket_office.py) · [Integration tests](../tests/test_ticket_office.py)

Two buyers open checkout for the final seat. A normal sequential test reads and updates for buyer A before buyer B arrives. That test passes on the broken implementation. Switchyard finds a different, legal ordering and feeds the identical operations to both implementations.

[![The same four actions issue two tickets with the stale check and one ticket with the conditional write](tickets.png)](https://epicsheep55.github.io/switchyard/#tickets/2/1)

| Step | Connection | Action | Unconditional write | Conditional write |
| ---: | --- | --- | ---: | ---: |
| 1 | A | Read balance | 1 left | 1 left |
| 2 | B | Read balance | 1 left | 1 left |
| 3 | A | Reserve | 0 left · 1 issued | 0 left · 1 issued |
| 4 | B | Reserve using the earlier observation | −1 left · 2 issued | 0 left · 1 issued |

The fix used by the example is one conditional statement.

```sql
UPDATE stock
SET remaining = remaining - 1
WHERE id = 1 AND remaining > 0;
```

Only a write that changes one row proceeds to insert the ticket. Both changes commit together. A failed insert rolls back the decrement. Each buyer has an independent SQLite connection, and another connection checks the committed balance and counts tickets after every operation. There are no timing sleeps. A temporary database is created and cleaned up on each run.

## Run without a build

Download the source and open a terminal in the extracted directory. Python 3.11+ with its standard SQLite module is sufficient. The `--saved` option reads Blood output from [results.json](results.json). The verification suite compares those records against fresh Wasm and native results.

```sh
python examples/ticket_office.py --saved 2 1 --gate atomic
python examples/ticket_office.py --saved --all --gate atomic
python -m unittest discover -s tests -p test_last_seat.py
```

The last command tests **all six** two-buyer orders with one seat, using a fresh database per order and implementation. In the two serial orders the later buyer already sees zero, so both implementations decline before attempting an update. In the other four orders both buyers read first. The original query then oversells. The conditional update changes zero rows for the second reservation. The fixed implementation issues exactly one ticket in all six orders.

| Buyer order | Original tickets | Fixed tickets | Last reservation in the fixed version |
| --- | ---: | ---: | --- |
| `AABB`, `BBAA` | 1 | 1 | Declined on a zero reading |
| `ABAB`, `ABBA`, `BAAB`, `BABA` | 2 | 1 | Declined on a zero row count |

The first occurrence of a letter is a read. The second is a booking attempt. See the [six-order executable test](../tests/test_last_seat.py).

## Bring a trace from the browser

Open [the five buyers, four seats example](https://epicsheep55.github.io/switchyard/#tickets/5/4). Choose **Save trace** and put the downloaded JSON in the repository root.

```sh
python examples/ticket_office.py --trace ticket-office-5-4.json --gate atomic
```

The adapter checks the export against the corresponding local Blood record, including the operation order, verdicts and every expected balance. A mismatch exits with code 1 before opening storage. Only the locally stored schedule drives the SQLite adapter. Exports from the railway simulator have a different format.

## Recompute with Blood

First run `npm run build` from the repository root, as described in the [development guide](development.md). Omit `--saved` to compute the witness with the native executable each time.

```sh
# Human-readable proof and ordered operations
./build/switchyard --tickets 2 1

# Machine-readable report for the model, with an optional failing gate
./build/switchyard --json --tickets 2 1 --gate atomic

# Reproduce the witness against both SQLite implementations
python examples/ticket_office.py 2 1

# Intentionally demonstrate a failure (exit 3)
python examples/ticket_office.py 2 1 --gate naive

# Check the intended implementation across the supported input range
python examples/ticket_office.py --all --gate atomic
python -m unittest discover -s tests
```

On Windows use `.\build\switchyard.exe`. Substitute `python3` for `python` as appropriate. The native gate checks the **model**. The Python gate checks observed database behavior on one selected trace per configuration. Without a gate, finding a counterexample is a successful demonstration.

| Exit | Meaning |
| ---: | --- |
| 0 | Analysis succeeded and the requested gate, if any, passed. |
| 1 | Inconclusive analysis, replay mismatch or runtime error. |
| 2 | Invalid arguments. |
| 3 | The selected implementation or model oversold a seat. |

The model treats a booking transaction as one indivisible operation. It asks what happens when independent requests can interleave **between** the initial read and that transaction. This is distinct from a load test, lock-contention benchmark, crash test or proof of SQLite’s internals.

## Reuse the schedule in an application test

The replay API accepts a context manager over any isolated test fixture implementing [`Inventory`](../examples/ticket_office.py). This example first uses the adapter shipped in the repository.

```python
from examples.ticket_office import load_report, replay, sqlite_inventory


def my_fixture(buyers, seats):
    return sqlite_inventory(buyers, seats, atomic=True)


report = load_report(2, 1)
steps = replay(report, "atomic", factory=my_fixture)
assert (steps[-1].remaining, steps[-1].sold) == (0, 1)
```

To exercise another reservation layer, replace `my_fixture` with a fresh local fixture that owns its own test data and implements three operations.

| Method | Contract |
| --- | --- |
| `read(buyer)` | Return the committed remaining stock without holding a reservation. |
| `reserve(buyer, observed)` | Attempt one booking from that earlier observation and return a boolean success flag. |
| `balances()` | Independently return `(remaining, tickets_issued)` after commit. |

The runner fails at the **first mismatching operation**, even when a later operation could hide the inconsistency. It never connects to an external system on its own. Use synthetic test fixtures only. The next useful model extension for a real payment flow would be to represent retries, unique idempotency keys and transaction failures as explicit actions.
