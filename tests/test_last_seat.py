"""Exhaust the six two-buyer schedules in SQLite, even without a Blood build."""

import sys
import unittest
from itertools import permutations
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from examples import ticket_office as office


class LastSeatTests(unittest.TestCase):
    def test_every_order_against_both_implementations(self):
        # A buyer's first appearance reads stock. Its second attempts a booking.
        orders = sorted(set(permutations((0, 0, 1, 1))))
        totals = {}
        for policy in ("naive", "atomic"):
            failures = 0
            for order in orders:
                serial = order[0] == order[1]
                stale_sale = not serial and policy == "naive"
                with self.subTest(policy=policy, order=order), office.sqlite_inventory(
                    2, 1, atomic=policy == "atomic"
                ) as db:
                    observed = {}
                    sold = 0
                    self.assertEqual(db.balances(), (1, 0))
                    for buyer in order:
                        if buyer not in observed:
                            observed[buyer] = db.read(buyer)
                            self.assertEqual(observed[buyer], 1 - sold)
                        else:
                            accepted = db.reserve(buyer, observed[buyer])
                            self.assertIs(accepted, sold == 0 or stale_sale)
                            sold += accepted
                        self.assertEqual(db.balances(), (1 - sold, sold))
                    self.assertEqual(sold, 2 if stale_sale else 1)
                    failures += sold > 1
            totals[policy] = (len(orders) - failures, failures)

        self.assertEqual(totals, {"naive": (2, 4), "atomic": (6, 0)})
        if office._BINARY.is_file():
            report = office.load_report(2, 1)
            for policy, counts in totals.items():
                self.assertEqual(counts, (report[policy]["success"], report[policy]["failure"]))
