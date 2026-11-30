"""Set a task's status everywhere it is recorded: spec, tracker, tasks.json, tasks.csv.

Usage: python3 tools/plan-site/set_status.py P0-04 "Under testing"
"""
import csv, glob, json, re, sys

STATUSES = ('Pending', 'In progress', 'Under testing', 'Done')
task, status = sys.argv[1], sys.argv[2]
if status not in STATUSES:
    sys.exit(f'status must be one of {STATUSES}')
hits = 0
for f in glob.glob('docs/plan/tasks/phase-*.md'):
    s = open(f).read()
    s2 = re.sub(rf'(^#### {re.escape(task)} [^\n]*\n\n- \*\*Status:\*\*) [^\n]+', rf'\1 {status}', s, count=1, flags=re.M)
    if s2 != s:
        open(f, 'w').write(s2); hits += 1
f = 'docs/plan/tasks/tracker.md'; s = open(f).read()
s2 = re.sub(rf'^(\| {re.escape(task)} \|.*\| )[^|]+( \|)$', rf'\g<1>{status}\2', s, count=1, flags=re.M)
if s2 != s: open(f, 'w').write(s2); hits += 1
f = 'docs/plan/tasks/tasks.json'; j = json.load(open(f))
for x in j:
    if x['ID'] == task: x['Status'] = status; hits += 1
json.dump(j, open(f, 'w'), indent=1, ensure_ascii=False)
f = 'docs/plan/tasks/tasks.csv'; rows = list(csv.DictReader(open(f))); fields = list(rows[0])
for r in rows:
    if r['ID'] == task: r['Status'] = status; hits += 1
w = csv.DictWriter(open(f, 'w', newline=''), fieldnames=fields); w.writeheader(); w.writerows(rows)
print(f'{task}: {status} ({hits} of 4 places updated)')
sys.exit(0 if hits == 4 else 1)
