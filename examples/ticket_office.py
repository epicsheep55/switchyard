"""Replay a Blood schedule against two real SQLite booking implementations.

To check another local inventory layer, provide an isolated context manager
factory(buyers, seats) yielding the Inventory protocol below. For example:

    replay(load_report(2, 1), "atomic", factory=my_fixture)

The scheduler serializes *operations*, allowing several independent reads
before any write. It neither sleeps nor relies on timing a pair of threads.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
import subprocess
import sys
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, ExitStack, closing, contextmanager
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Protocol


_BUILD = Path(__file__).resolve().parents[1] / "build"
_BINARY = _BUILD / ("switchyard.exe" if sys.platform == "win32" else "switchyard")
_EVIDENCE = _BUILD.parent / "docs" / "results.json"
POLICIES = ("naive", "atomic")


class ReplayError(RuntimeError):
    """The engine or the implementation failed a replay check."""


class Inventory(Protocol):
    def read(self, buyer: int) -> int: ...
    def reserve(self, buyer: int, observed: int) -> bool: ...
    def balances(self) -> tuple[int, int]:
        """Return committed inventory and the number of tickets actually issued."""
        ...


Factory = Callable[[int, int], AbstractContextManager[Inventory]]


@dataclass(frozen=True)
class Step:
    buyer: int
    operation: str
    remaining: int
    sold: int


@dataclass
class _SQLiteInventory:
    observer: sqlite3.Connection
    clients: list[sqlite3.Connection]
    atomic: bool

    def read(self, buyer: int) -> int:
        # SELECT runs in autocommit mode. The buyer retains the observed value
        # after the query finishes, not a transaction or a SQLite read lock.
        return self.clients[buyer].execute("SELECT remaining FROM stock WHERE id = 1").fetchone()[0]

    def reserve(self, buyer: int, observed: int) -> bool:
        if observed < 1:
            return False
        sql = "UPDATE stock SET remaining = remaining - 1 WHERE id = 1"
        if self.atomic:
            sql += " AND remaining > 0"
        # The first write begins a transaction. Decrement and ticket issuance
        # commit together, or both roll back if issuance fails.
        with self.clients[buyer] as db:
            if db.execute(sql).rowcount != 1:
                return False
            db.execute("INSERT INTO issued (buyer) VALUES (?)", (buyer,))
        return True

    def balances(self) -> tuple[int, int]:
        return self.observer.execute(
            "SELECT remaining, (SELECT COUNT(*) FROM issued) FROM stock WHERE id = 1"
        ).fetchone()


@contextmanager
def sqlite_inventory(buyers: int, seats: int, *, atomic: bool) -> Iterator[Inventory]:
    with TemporaryDirectory(prefix="switchyard-") as folder, ExitStack() as stack:
        path = Path(folder) / "tickets.db"

        def connect() -> sqlite3.Connection:
            # Pin the implicit-BEGIN behavior across Python 3.11 and 3.12+.
            opts = {}
            if sys.version_info >= (3, 12):
                opts["autocommit"] = sqlite3.LEGACY_TRANSACTION_CONTROL
            db = sqlite3.connect(path, isolation_level="IMMEDIATE", **opts)
            return stack.enter_context(closing(db))

        observer = connect()
        with observer:
            observer.execute("CREATE TABLE stock (id INTEGER PRIMARY KEY, remaining INTEGER NOT NULL)")
            observer.execute("CREATE TABLE issued (buyer INTEGER PRIMARY KEY)")
            observer.execute("INSERT INTO stock VALUES (1, ?)", (seats,))
        yield _SQLiteInventory(observer, [connect() for _ in range(buyers)], atomic)


def _valid(buyers: int, seats: int) -> bool:
    return type(buyers) is int and type(seats) is int and 2 <= buyers <= 5 and 1 <= seats <= buyers


def load_report(buyers: int = 2, seats: int = 1) -> dict:
    """Ask the local Blood executable for the exact moves and their expected effects."""
    if not _valid(buyers, seats):
        raise ReplayError("Expected 2 to 5 buyers and 1 to BUYERS seats.")
    if not _BINARY.is_file():
        raise ReplayError("Build the native CLI first with npm run build.")
    result = subprocess.run(
        [str(_BINARY), "--json", "--tickets", str(buyers), str(seats)],
        capture_output=True, stdin=subprocess.DEVNULL, timeout=30,
    )
    if result.returncode:
        raise ReplayError(f"Blood did not produce a ticket report (exit {result.returncode}).")
    report = json.loads(result.stdout)
    if not isinstance(report, dict) or (report.get("buyers"), report.get("seats")) != (buyers, seats):
        raise ReplayError("The report does not match the requested configuration.")
    return report


def saved_report(buyers: int, seats: int) -> dict:
    """Use the checked-in Blood output, regenerated and compared during verification."""
    if not _valid(buyers, seats):
        raise ReplayError("Invalid saved configuration.")
    data = json.loads(_EVIDENCE.read_text(encoding="utf-8"))
    for entry in data["ticketOffice"]:
        if (entry["buyers"], entry["seats"]) == (buyers, seats):
            return entry
    raise ReplayError("No saved witness for this configuration.")


def import_trace(path: Path) -> dict:
    """Select a known example from a browser export. Only local records drive SQL."""
    with path.open("rb") as src:
        raw = src.read(32_769)
    if len(raw) > 32_768:
        raise ReplayError("The file exceeds the 32 KiB ticket trace limit.")
    try:
        supplied = json.loads(raw)
        if not isinstance(supplied, dict):
            raise ReplayError("Expected a Ticket office JSON document.")
        expected = saved_report(supplied.get("buyers"), supplied.get("seats"))
        # JSON comparison distinguishes an integer 1 from a Boolean true.
        if json.dumps(supplied, sort_keys=True, allow_nan=False) != json.dumps(expected, sort_keys=True):
            raise ReplayError("Trace differs from this version of the Blood model.")
    except (ValueError, RecursionError) as exc:
        raise ReplayError("Invalid ticket trace JSON.") from exc
    return expected


def replay(report: dict, policy: str, *, factory: Factory | None = None) -> list[Step]:
    """Run the shared trace against fresh storage. Fail on the first disagreement."""
    version = report.get("version") if isinstance(report, dict) else None
    if policy not in POLICIES or type(version) is not int or version != 1:
        raise ReplayError("Unknown policy or report version.")
    n, seats = report.get("buyers"), report.get("seats")
    trace, model = report.get("trace"), report.get(policy)
    if not _valid(n, seats) or not isinstance(trace, list) or not 1 <= len(trace) <= 2 * n:
        raise ReplayError("Invalid configuration or trace size.")
    if any(type(i) is not int or not 0 <= i < n or trace.count(i) > 2 for i in trace):
        raise ReplayError("Each buyer can read once and attempt one reservation.")
    expected = model.get("replay") if isinstance(model, dict) else None
    if not isinstance(expected, list) or len(expected) != len(trace):
        raise ReplayError("Missing expected steps.")

    if model.get("safety") not in ("proved", "violated"):
        raise ReplayError("The ticket model did not reach a conclusive verdict.")
    if factory is None:
        storage = sqlite_inventory(n, seats, atomic=policy == "atomic")
    else:
        storage = factory(n, seats)
    observed: dict[int, int] = {}
    steps: list[Step] = []
    with storage as store:
        if store.balances() != (seats, 0):
            raise ReplayError("The inventory fixture must start fresh.")
        for index, (buyer, prediction) in enumerate(zip(trace, expected, strict=True), 1):
            where = f"{policy} step {index}, buyer {buyer}"
            if buyer not in observed:
                observed[buyer] = store.read(buyer)
                previous = steps[-1].remaining if steps else seats
                if type(observed[buyer]) is not int or observed[buyer] != previous:
                    raise ReplayError(f"{where} read the wrong inventory.")
                operation = "read"
            else:
                issued = store.reserve(buyer, observed[buyer])
                if type(issued) is not bool:
                    raise ReplayError(f"{where} reserve() must return a boolean.")
                operation = "book" if issued else "reject"
            step = Step(buyer, operation, *store.balances())
            if not isinstance(prediction, dict) or any(
                k not in prediction or prediction[k] != v or type(prediction[k]) is not type(v)
                for k, v in vars(step).items()
            ):
                raise ReplayError(
                    f"{where} disagrees with Blood. Expected {prediction}, observed {step}."
                )
            if step.remaining + step.sold != seats:
                raise ReplayError(f"{where} stock and ticket ledger do not balance.")
            steps.append(step)
    violated = any(s.sold > seats for s in steps)
    if model.get("safety") != ("violated" if violated else "proved"):
        raise ReplayError(f"{policy} safety verdict disagrees with the replay.")
    return steps


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Replay the same Blood schedule in two temporary SQLite databases.",
        epilog="Run without arguments to reproduce a race for the last seat.",
        allow_abbrev=False,
    )
    parser.add_argument("buyers", type=int, nargs="?", help="buyer count, 2 to 5")
    parser.add_argument("seats", type=int, nargs="?", help="initial stock, 1 to the buyer count")
    parser.add_argument("--all", action="store_true", help="exercise all 14 inventory configurations")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--saved", action="store_true", help="use checked-in Blood reports without a build")
    source.add_argument("--trace", type=Path, help="check and replay a Ticket office JSON export")
    parser.add_argument("--gate", choices=POLICIES, help="exit 3 if the selected policy oversells")
    args = parser.parse_args(argv)
    if args.trace is not None and (args.all or args.buyers is not None):
        parser.error("--trace supplies both buyer count and seat count")
    if args.all and args.buyers is not None:
        parser.error("--all cannot be combined with a buyer count")
    if args.buyers is not None and not _valid(args.buyers, args.seats):
        parser.error("supply both BUYERS (2..5) and SEATS (1..BUYERS)")
    cases = [(args.buyers or 2, args.seats or 1)]
    if args.all:
        cases = [(n, s) for n in range(2, 6) for s in range(1, n + 1)]
    failed = False
    try:
        imported = import_trace(args.trace) if args.trace is not None else None
        if imported is not None:
            cases = [(imported["buyers"], imported["seats"])]
        if imported is not None or args.saved:
            print("Replaying saved Blood evidence against fresh SQLite databases.")
        for n, seats in cases:
            report = imported or (saved_report(n, seats) if args.saved else load_report(n, seats))
            runs = {p: replay(report, p) for p in POLICIES}
            if not args.all:
                print("Step  Buyer     Naive   Left  Sold       Atomic   Left  Sold")
                pairs = zip(runs["naive"], runs["atomic"], strict=True)
                for i, (a, b) in enumerate(pairs, 1):
                    print(
                        f"{i:4}  {a.buyer + 1:5}    {a.operation:6} {a.remaining:5} {a.sold:5}"
                        f"       {b.operation:6} {b.remaining:5} {b.sold:5}"
                    )
            oversold = {p for p, steps in runs.items() if any(s.sold > seats for s in steps)}
            failed |= args.gate in oversold
            summary = "   ".join(
                f"{p} sold {steps[-1].sold}" + (" (oversold)" if p in oversold else "")
                for p, steps in runs.items()
            )
            print(f"{n} buyers / {seats} {'seat' if seats == 1 else 'seats'}   {summary}")
    except (ReplayError, sqlite3.Error, OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        print(f"Replay failed. {exc}", file=sys.stderr)
        return 1
    if args.gate:
        print(f"Gate {args.gate} {'FAILED' if failed else 'passed'}")
    return 3 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
