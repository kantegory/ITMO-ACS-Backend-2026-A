"""Проверки расчёта задержки масштабирования по событиям Kubernetes."""

import unittest

from scaling import steps


def event(second, desired, ready, kind="deployment"):
    return {"utc": f"2026-12-16T21:00:{second:02d}.000Z", "kind": kind,
            "desired": str(desired), "ready": str(ready)}


class ScalingTest(unittest.TestCase):
    def test_waits_for_ready_replicas(self):
        changes = steps([
            event(0, 1, 1), event(2, 2, "", kind="hpa"), event(3, 2, 1),
            event(4, 2, 1), event(9, 2, 2), event(30, 1, 2), event(31, 1, 1),
        ])
        self.assertEqual([(r["desired"], r["delay_s"]) for r in changes], [(2, 6), (1, 1)])

    def test_cancelled_scale_up_is_not_counted_as_ready(self):
        changes = steps([event(0, 1, 1), event(1, 2, 1), event(25, 1, 1)])
        self.assertEqual(changes[0]["outcome"], "superseded")
        self.assertEqual(changes[0]["delay_s"], "")
        self.assertEqual(changes[1]["delay_s"], 0)

    def test_requires_scale_up_and_return_to_minimum(self):
        for rows in ([event(0, 1, 1)], [event(0, 1, 1), event(5, 2, 2)]):
            with self.assertRaises(ValueError):
                steps(rows)


if __name__ == "__main__":
    unittest.main()
