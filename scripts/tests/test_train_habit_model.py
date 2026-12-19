"""The habit model's training script refuses below its threshold (backlog R5).

Standard library only, so it runs anywhere Python does:
    python -m unittest discover -s scripts/tests
"""

from __future__ import annotations

import contextlib
import io
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import train_habit_model as t  # noqa: E402

SA = timezone(timedelta(hours=2))
START = datetime(2026, 9, 7, 11, 0, tzinfo=SA)  # a Monday


def write_csv(rows: list[tuple[str, datetime]]) -> Path:
    f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, newline="", encoding="utf-8")
    f.write("customer,ordered_at\n")
    for customer, at in rows:
        f.write(f"{customer},{at.isoformat()}\n")
    f.close()
    return Path(f.name)


def customers(n: int, weeks: int) -> list[tuple[str, datetime]]:
    """`n` customers, each ordering every Monday for `weeks` weeks."""
    return [(f"c{i}", START + timedelta(weeks=w)) for i in range(n) for w in range(weeks)]


class Threshold(unittest.TestCase):
    def test_counts_only_customers_with_eight_weeks(self):
        orders = t.load_orders(write_csv(customers(3, 8) + [("short", START + timedelta(weeks=w)) for w in range(7)]))
        self.assertEqual(t.qualifying_customers(orders), ["c0", "c1", "c2"])

    def test_many_orders_in_one_week_are_one_week(self):
        orders = t.load_orders(write_csv([("busy", START + timedelta(hours=h)) for h in range(20)]))
        self.assertEqual(t.qualifying_customers(orders), [])

    def test_refuses_at_199_customers(self):
        orders = t.load_orders(write_csv(customers(199, 8)))
        self.assertIn("REFUSING TO TRAIN: 199 customers", t.threshold_refusal(orders))

    def test_passes_the_threshold_at_200(self):
        orders = t.load_orders(write_csv(customers(200, 8)))
        self.assertIsNone(t.threshold_refusal(orders))

    def test_main_refuses_with_exit_1_and_saves_nothing(self):
        out = Path(tempfile.mkdtemp()) / "model"
        err = io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
            code = t.main(["--csv", str(write_csv(customers(10, 12))), "--output", str(out)])
        self.assertEqual(code, t.EXIT_REFUSED)
        self.assertIn("REFUSING TO TRAIN", err.getvalue())
        self.assertFalse(out.exists())

    def test_rejects_an_export_with_more_than_two_columns(self):
        f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8")
        f.write("customer,ordered_at,phone\n")
        f.close()
        with self.assertRaises(ValueError):
            t.load_orders(Path(f.name))


class Rule(unittest.TestCase):
    def test_the_rule_needs_three_of_the_last_four_same_weekdays(self):
        monday = START.date() + timedelta(weeks=4)
        days = {monday - timedelta(weeks=k) for k in (1, 2, 4)}
        self.assertTrue(t.rule_predicts(days, monday))
        self.assertFalse(t.rule_predicts(days - {monday - timedelta(weeks=4)}, monday))

    def test_f1(self):
        self.assertEqual(t.f1([True, True, False], [True, False, True]), {"precision": 0.5, "recall": 0.5, "f1": 0.5})


if __name__ == "__main__":
    unittest.main()
