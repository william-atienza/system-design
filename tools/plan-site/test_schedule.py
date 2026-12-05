"""Run with: python3 -m unittest discover -s tools/plan-site -p 'test_*.py'"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import schedule as sch  # noqa: E402

S, F = sch.START, sch.FINISH


def task(i, dep, s, f, m='M0'):
    return {'ID': i, 'Depends on': dep, 'Milestone': m, S: s, F: f}


class ScheduleTest(unittest.TestCase):
    def test_pushes_only_when_dependency_finishes_later(self):
        ts = [task('P0-01', 'None', 0.0, 3.0), task('P0-02', 'P0-01', 1.0, 1.5),
              task('P0-03', 'P0-02', 2.0, 2.4), task('P0-04', 'P0-01', 3.5, 4.0)]
        r = sch.recompute(ts)
        self.assertEqual(r['P0-02'], (3.0, 3.5))  # pushed, duration 0.5 kept
        self.assertEqual(r['P0-03'], (3.5, 3.9))  # follower pushed
        self.assertEqual(r['P0-04'], (3.5, 4.0))  # committed start kept

    def test_ranges_and_owner_decisions(self):
        ts = [task('P1-01', 'None', 0.0, 2.0), task('P1-02', 'None', 0.0, 3.0),
              task('P1-03', 'P1-01 to P1-02, owner decision 2', 1.0, 1.2)]
        self.assertEqual(sch.recompute(ts)['P1-03'], (3.0, 3.2))

    def test_check_finds_violation_and_clean_after_recompute(self):
        ts = [task('P0-01', 'None', 0.0, 3.0), task('P0-02', 'P0-01', 1.0, 1.5)]
        self.assertEqual(len(sch.violations(ts)), 1)
        for t in ts:
            t[S], t[F] = sch.recompute(ts)[t['ID']]
        self.assertEqual(sch.violations(ts), [])

    def test_milestone_days(self):
        ts = [task('P0-01', 'None', 0.0, 3.0), task('P0-02', 'None', 1.0, 5.0)]
        self.assertEqual(sch.milestone_days(ts)['M0'], (0.0, 5.0))


if __name__ == '__main__':
    unittest.main()
