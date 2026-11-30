"""Set a task's status everywhere it is recorded: spec, tracker, tasks.json, tasks.csv.

Usage: python3 tools/plan-site/set_status.py P0-04 "Under testing"

All four records are matched first; files are written only when all four match,
so a partial match never leaves the records out of step. Re-running is safe.
"""
import csv
import glob
import io
import json
import re
import sys

STATUSES = ('Pending', 'In progress', 'Under testing', 'Done')
ENC = {'encoding': 'utf-8'}


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    task, status = sys.argv[1], sys.argv[2]
    if status not in STATUSES:
        print(f'status must be one of {STATUSES}')
        return 2
    writes = {}
    found = []

    spec_re = re.compile(rf'(^#### {re.escape(task)} [^\n]*\n\n- \*\*Status:\*\*) [^\n]+', re.M)
    for f in sorted(glob.glob('docs/plan/tasks/phase-*.md')):
        s = open(f, **ENC).read()
        if spec_re.search(s):
            writes[f] = spec_re.sub(rf'\1 {status}', s, count=1)
            found.append('spec')

    f = 'docs/plan/tasks/tracker.md'
    s = open(f, **ENC).read()
    row_re = re.compile(rf'^(\| {re.escape(task)} \|.*\| )[^|]+( \|)$', re.M)
    if row_re.search(s):
        writes[f] = row_re.sub(rf'\g<1>{status}\2', s, count=1)
        found.append('tracker')

    f = 'docs/plan/tasks/tasks.json'
    tasks = json.load(open(f, **ENC))
    hits = [t for t in tasks if t['ID'] == task]
    if hits:
        for t in hits:
            t['Status'] = status
        writes[f] = json.dumps(tasks, indent=1, ensure_ascii=False)
        found.append('json')

    f = 'docs/plan/tasks/tasks.csv'
    rows = list(csv.DictReader(open(f, newline='', **ENC)))
    hits = [r for r in rows if r['ID'] == task]
    if hits:
        for r in hits:
            r['Status'] = status
        out = io.StringIO()
        w = csv.DictWriter(out, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
        writes[f] = out.getvalue()
        found.append('csv')

    if sorted(found) != ['csv', 'json', 'spec', 'tracker']:
        print(f'{task}: found in {found or "no records"}; nothing written (need all four)')
        return 1
    for f, content in writes.items():
        with open(f, 'w', newline='', **ENC) as fh:
            fh.write(content)
    print(f'{task}: {status} (4 of 4 records)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
