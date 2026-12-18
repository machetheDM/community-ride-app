#!/usr/bin/env python3
"""Train the order-habit model that may one day replace the reminder rule (backlog R5).

Refuses to train below its data threshold, like train_eta_model.py: about 200
customers, each with orders in 8 or more different weeks. Below that a model
of "when does this person order?" fits a handful of people's noise, and the
rule it would replace (packages/db/src/habits.ts, habit-rule-v1) is already
easy to read and to switch off. The plan, the metric and the model card outline
are in docs/ai/customer-intelligence-plan.md.

Input is a CSV export with one row per order, two columns and nothing else:
    customer,ordered_at
    c1,2026-11-20T11:02:00+02:00
`customer` is a pseudonym, never a phone number or a name (POPIA s14; the
analytics package already pseudonymises). The export command is in the plan.

What it does above the threshold:
  1. Builds one row per (customer, day) for the last `--test-weeks` weeks.
     Target: did the customer order that day?
  2. Scores the rule on those days: "ordered on at least 3 of the last 4 same
     weekdays".
  3. Fits a logistic regression on earlier weeks with features known the
     night before, and scores it on the same held-out days.
  4. Saves nothing unless the model's F1 beats the rule's (exit 2 otherwise).

Usage:
    python scripts/train_habit_model.py --csv orders.csv
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

# Customers who each ordered in at least MIN_WEEKS different weeks.
MIN_CUSTOMERS = 200
MIN_WEEKS = 8

# The most recent weeks are held out for evaluation: split by time, never at random.
TEST_WEEKS = 2

SA = timezone(timedelta(hours=2))

EXIT_REFUSED = 1
EXIT_NO_BETTER = 2


def load_orders(path: Path) -> dict[str, list[datetime]]:
    """customer -> order times, in South African time. Rejects any other column."""
    orders: dict[str, list[datetime]] = defaultdict(list)
    with path.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != ["customer", "ordered_at"]:
            raise ValueError(f"expected the columns customer,ordered_at; got {reader.fieldnames}")
        for row in reader:
            orders[row["customer"]].append(datetime.fromisoformat(row["ordered_at"]).astimezone(SA))
    return orders


def qualifying_customers(orders: dict[str, list[datetime]], min_weeks: int = MIN_WEEKS) -> list[str]:
    """Customers with orders in at least `min_weeks` different ISO weeks."""
    out = []
    for customer, times in orders.items():
        weeks = {t.isocalendar()[:2] for t in times}
        if len(weeks) >= min_weeks:
            out.append(customer)
    return sorted(out)


def threshold_refusal(orders: dict[str, list[datetime]], min_customers: int = MIN_CUSTOMERS, min_weeks: int = MIN_WEEKS) -> str | None:
    """The refusal message, or None when there is enough history to train."""
    n = len(qualifying_customers(orders, min_weeks))
    if n >= min_customers:
        return None
    return (
        f"REFUSING TO TRAIN: {n} customers have orders in {min_weeks} or more weeks; "
        f"the threshold is {min_customers}.\n"
        "\n"
        "This is deliberate, not a failure. The reminder stays the rule habit-rule-v1\n"
        "(packages/db/src/habits.ts), which anyone can read and check.\n"
        f"{min_customers - n} more customers with that much history are needed."
    )


def days_by_customer(orders: dict[str, list[datetime]]) -> dict[str, set[date]]:
    return {c: {t.date() for t in times} for c, times in orders.items()}


def rule_predicts(days: set[date], day: date) -> bool:
    """habit-rule-v1, reduced to the day: an order on at least 3 of the last 4 same weekdays."""
    return sum((day - timedelta(weeks=k)) in days for k in range(1, 5)) >= 3


def features(days: set[date], day: date) -> list[float]:
    """Only what is known the night before `day`."""
    same_weekday_4 = sum((day - timedelta(weeks=k)) in days for k in range(1, 5))
    same_weekday_8 = sum((day - timedelta(weeks=k)) in days for k in range(1, 9))
    last_28 = sum((day - timedelta(days=k)) in days for k in range(1, 29))
    before = [d for d in days if d < day]
    since_last = (day - max(before)).days if before else 99
    weekday = [1.0 if day.weekday() == w else 0.0 for w in range(7)]
    return [same_weekday_4, same_weekday_8, last_28, min(since_last, 99), *weekday]


def f1(predicted: list[bool], actual: list[bool]) -> dict[str, float]:
    tp = sum(p and a for p, a in zip(predicted, actual))
    fp = sum(p and not a for p, a in zip(predicted, actual))
    fn = sum(a and not p for p, a in zip(predicted, actual))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    score = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"precision": precision, "recall": recall, "f1": score}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", required=True, type=Path, help="customer,ordered_at export")
    parser.add_argument("--output", default=Path("artifacts/habit-model"), type=Path)
    parser.add_argument("--min-customers", type=int, default=MIN_CUSTOMERS)
    parser.add_argument("--min-weeks", type=int, default=MIN_WEEKS)
    parser.add_argument("--test-weeks", type=int, default=TEST_WEEKS)
    args = parser.parse_args(argv)

    orders = load_orders(args.csv)
    print(f"{sum(len(t) for t in orders.values())} orders from {len(orders)} customers")

    # ── The refusal ──────────────────────────────────────────
    refusal = threshold_refusal(orders, args.min_customers, args.min_weeks)
    if refusal:
        print("\n" + refusal, file=sys.stderr)
        return EXIT_REFUSED

    # Imported only above the threshold, so the refusal needs nothing installed.
    from sklearn.linear_model import LogisticRegression  # noqa: PLC0415

    customers = qualifying_customers(orders, args.min_weeks)
    days = days_by_customer(orders)
    last_day = max(max(d) for d in days.values())
    test_from = last_day - timedelta(weeks=args.test_weeks) + timedelta(days=1)
    first_day = min(min(d) for d in days.values()) + timedelta(weeks=8)

    x_train, y_train, x_test, y_test, rule_test = [], [], [], [], []
    day = first_day
    while day <= last_day:
        for c in customers:
            row, target = features(days[c], day), day in days[c]
            if day >= test_from:
                x_test.append(row)
                y_test.append(target)
                rule_test.append(rule_predicts(days[c], day))
            else:
                x_train.append(row)
                y_train.append(target)
        day += timedelta(days=1)

    model = LogisticRegression(max_iter=1000, class_weight="balanced")
    model.fit(x_train, y_train)
    model_test = [bool(p) for p in model.predict(x_test)]

    rule_score = f1(rule_test, y_test)
    model_score = f1(model_test, y_test)
    print(f"\nHeld out: the last {args.test_weeks} weeks, {len(y_test)} customer-days")
    print(f"  rule  habit-rule-v1 : F1 {rule_score['f1']:.3f} (precision {rule_score['precision']:.3f}, recall {rule_score['recall']:.3f})")
    print(f"  model logistic      : F1 {model_score['f1']:.3f} (precision {model_score['precision']:.3f}, recall {model_score['recall']:.3f})")

    # ── The ship criterion ───────────────────────────────────
    if model_score["f1"] <= rule_score["f1"]:
        print("\nTHE MODEL DOES NOT BEAT THE RULE. Not saving. The rule stays.", file=sys.stderr)
        return EXIT_NO_BETTER

    args.output.mkdir(parents=True, exist_ok=True)
    (args.output / "metrics.json").write_text(
        json.dumps(
            {
                "trained_at": datetime.now(timezone.utc).isoformat(),
                "customers": len(customers),
                "test_weeks": args.test_weeks,
                "rule": rule_score,
                "model": model_score,
                "coefficients": [float(c) for c in model.coef_[0]],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"\nSaved metrics to {args.output}. A person reviews them and the model card before anything changes.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
