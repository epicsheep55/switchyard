"""SQL regression tests. Run with python -m unittest discover -s tests."""

import io
import json
import sqlite3
import sys
import unittest
from contextlib import nullcontext, redirect_stderr, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from examples import ticket_office as office


def last_seat():
    def step(buyer, operation, sold):
        return dict(buyer=buyer, operation=operation, remaining=1 - sold, sold=sold)

    shared = [step(0, "read", 0), step(1, "read", 0), step(0, "book", 1)]
    return {
        "version": 1, "buyers": 2, "seats": 1, "trace": [0, 1, 0, 1],
        "naive": {"safety": "violated", "replay": shared + [step(1, "book", 2)]},
        "atomic": {"safety": "proved", "replay": shared + [step(1, "reject", 1)]},
    }


class TicketOfficeTests(unittest.TestCase):
    def test_saved_evidence_works_in_a_clean_checkout(self):
        with patch.object(office, "load_report", side_effect=AssertionError("unexpected build dependency")):
            with redirect_stdout(io.StringIO()) as output:
                self.assertEqual(office.main(["--saved", "--all", "--gate", "atomic"]), 0)
                self.assertEqual(office.main(["--saved", "2", "1", "--gate", "naive"]), 3)
            self.assertEqual(output.getvalue().count(" buyers / "), 15)

    def test_browser_export_selects_only_a_matching_record(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "ticket-office-5-4.json"
            report = office.saved_report(5, 4)
            path.write_text(json.dumps(report, indent=2, sort_keys=True), encoding="utf-8")
            with redirect_stdout(io.StringIO()) as output:
                self.assertEqual(office.main(["--trace", str(path), "--gate", "atomic"]), 0)
            self.assertIn("5 buyers / 4 seats", output.getvalue())
            changed = json.loads(path.read_bytes())
            changed["atomic"]["replay"][-1]["sold"] += 1
            for value in (changed, {**report, "version": True}, {**report, "buyers": 99}, {}):
                path.write_text(json.dumps(value), encoding="utf-8")
                with self.assertRaises(office.ReplayError):
                    office.import_trace(path)
            for invalid in (b"broken", b"[" * 2000, b" " * 32769):
                path.write_bytes(invalid)
                with patch.object(office, "sqlite_inventory") as database, redirect_stderr(io.StringIO()):
                    self.assertEqual(office.main(["--trace", str(path)]), 1)
                    database.assert_not_called()

    def test_same_schedule_different_committed_balances(self):
        report = last_seat()
        naive = office.replay(report, "naive")
        atomic = office.replay(report, "atomic")
        self.assertEqual(naive[:-1], atomic[:-1])
        self.assertEqual(naive[-1], office.Step(1, "book", -1, 2))
        self.assertEqual(atomic[-1], office.Step(1, "reject", 0, 1))

    def test_independent_connections_and_rollback_on_failed_ticket_insert(self):
        with office.sqlite_inventory(2, 2, atomic=True) as store:
            self.assertIsNot(store.clients[0], store.clients[1])
            path = Path(store.observer.execute("PRAGMA database_list").fetchone()[2])
            self.assertTrue(path.is_file())
            self.assertEqual(store.read(0), 2)
            self.assertFalse(store.clients[0].in_transaction)
            self.assertTrue(store.reserve(0, 2))
            with self.assertRaises(sqlite3.IntegrityError):
                store.reserve(0, 1)  # The ledger forbids duplicate buyers.
            self.assertEqual(store.balances(), (1, 1))
            self.assertEqual(store.read(1), 1)
        self.assertFalse(path.exists())

    def test_zero_inventory_at_read_rejects_in_both_implementations(self):
        for atomic in (False, True):
            with office.sqlite_inventory(2, 1, atomic=atomic) as store:
                self.assertTrue(store.reserve(0, store.read(0)))
                self.assertFalse(store.reserve(1, store.read(1)))
                self.assertEqual(store.balances(), (0, 1))

    def test_injected_faulty_repository_is_detected_at_the_right_move(self):
        def fixture(buyers, seats):
            return office.sqlite_inventory(buyers, seats, atomic=False)

        with self.assertRaisesRegex(office.ReplayError, "atomic step 4, buyer 1"):
            office.replay(last_seat(), "atomic", factory=fixture)

    def test_read_must_match_preceding_committed_balance(self):
        store = Mock()
        store.balances.return_value = (1, 0)
        store.read.return_value = 0
        with self.assertRaisesRegex(office.ReplayError, "wrong inventory"):
            office.replay(last_seat(), "atomic", factory=lambda n, s: nullcontext(store))
        store.reserve.assert_not_called()

    def test_invalid_trace_never_opens_storage(self):
        for trace in ([], [False, 1, 0, 1], [0, 1, 0, 0], [0, 1, 0, 2], [0, 1]):
            with self.subTest(trace=trace):
                factory = Mock()
                with self.assertRaises(office.ReplayError):
                    office.replay({**last_seat(), "trace": trace}, "atomic", factory=factory)
                factory.assert_not_called()

    def test_report_and_gate_failures_are_distinct(self):
        report = last_seat()
        with patch.object(office, "load_report", return_value=report), redirect_stdout(io.StringIO()):
            self.assertEqual(office.main([]), 0)
            self.assertEqual(office.main(["--gate", "atomic"]), 0)
            self.assertEqual(office.main(["--gate", "naive"]), 3)
            report["atomic"]["replay"][-1]["remaining"] = -1
            with redirect_stderr(io.StringIO()):
                self.assertEqual(office.main(["--gate", "atomic"]), 1)

    @unittest.skipUnless(office._BINARY.is_file(), "build the Blood CLI for integration coverage")
    def test_all_native_witnesses_against_fresh_sqlite_files(self):
        for buyers in range(2, 6):
            for seats in range(1, buyers + 1):
                with self.subTest(buyers=buyers, seats=seats):
                    report = office.load_report(buyers, seats)
                    self.assertEqual(report, office.saved_report(buyers, seats))
                    naive = office.replay(report, "naive")
                    atomic = office.replay(report, "atomic")
                    self.assertEqual(naive[-1].sold, min(buyers, seats + 1))
                    self.assertEqual(atomic[-1].sold, seats)
                    self.assertEqual([s.buyer for s in atomic], [s.buyer for s in naive])


if __name__ == "__main__":
    unittest.main()
