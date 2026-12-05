"""Recompute planned days after a dependency change, and check them.

Usage:
  python3 tools/plan-site/schedule.py           recompute and write the records
  python3 tools/plan-site/schedule.py --check   fail if a task starts before a dependency finishes

Method: keep every committed start; push a task only when a dependency now
finishes later. Durations (finish minus start) are unchanged. Days carry one
decimal. Written consistently to:
  docs/plan/tasks/tasks.csv    (CRLF, byte-stable; see .gitattributes)
  docs/plan/tasks/tasks.json   (start and finish)
  docs/plan/tasks/phase-*.md   (header "planned finish day N"; no start is stored)
  docs/plan/tasks/tracker.md   ("Finish by (day)" column)
  docs/plan/full-plan.md       (milestone table, "days A to B")
Owner decisions are not tasks and never delay a task. Re-running is safe.
"""
import csv
import glob
import io
import json
import re
import sys

ENC = {'encoding': 'utf-8'}
D = 'docs/plan/tasks/'
START, FINISH = 'Planned start (day, 8 agents)', 'Planned finish (day, 8 agents)'
EPS = 1e-9


def deps_of(text, idset):
    """Task IDs named in a "Depends on" value; ranges include every existing ID."""
    refs = set(re.findall(r'P\d-\d+', text))
    for a, b in re.findall(r'(P\d-\d+) to (P\d-\d+)', text):
        p = a.split('-')[0]
        for i in range(int(a.split('-')[1]), int(b.split('-')[1]) + 1):
            refs |= {c for c in (f'{p}-{i:02d}', f'{p}-{i}') if c in idset}
    return refs & idset


def graph(tasks):
    idset = {t['ID'] for t in tasks}
    return {t['ID']: deps_of(t['Depends on'], idset) - {t['ID']} for t in tasks}


def recompute(tasks):
    """Return {id: (start, finish)} after pushing tasks whose dependencies finish later."""
    dep = graph(tasks)
    by = {t['ID']: t for t in tasks}
    out = {}
    sys.setrecursionlimit(10000)

    def visit(n):
        if n in out:
            return out[n]
        s, f = float(by[n][START]), float(by[n][FINISH])
        dur = round(f - s, 1)
        out[n] = (s, f)  # cycle guard; check.py reports cycles
        for d in dep[n]:
            s = max(s, visit(d)[1])
        s = round(s, 1)
        out[n] = (s, round(s + dur, 1))
        return out[n]

    for n in by:
        visit(n)
    return out


def violations(tasks):
    dep = graph(tasks)
    by = {t['ID']: t for t in tasks}
    return [(n, d, float(by[n][START]), float(by[d][FINISH]))
            for n in by for d in sorted(dep[n]) if float(by[n][START]) < float(by[d][FINISH]) - EPS]


def milestone_days(tasks):
    """Milestone -> (earliest start, latest finish), for single-milestone tags."""
    m = {}
    for t in tasks:
        s, f = float(t[START]), float(t[FINISH])
        a, b = m.get(t['Milestone'], (s, f))
        m[t['Milestone']] = (min(a, s), max(b, f))
    return m


def fmt(x):
    return f'{x:.1f}'.rstrip('0').rstrip('.') if x else '0'


def main() -> int:
    check = '--check' in sys.argv[1:]
    tasks = json.load(open(D + 'tasks.json', **ENC))
    if check:
        bad = violations(tasks)
        for n, d, s, f in bad:
            print(f'{n} starts day {s} before dependency {d} finishes day {f}')
        print(f'{len(bad)} violation(s)')
        return 1 if bad else 0

    new = recompute(tasks)
    old_ms = milestone_days(tasks)
    moved = []
    for t in tasks:
        s, f = new[t['ID']]
        if (s, f) != (float(t[START]), float(t[FINISH])):
            moved.append((t['ID'], float(t[START]), float(t[FINISH]), s, f))
        t[START], t[FINISH] = s, f
    new_ms = milestone_days(tasks)
    writes = {}

    writes[D + 'tasks.json'] = json.dumps(tasks, indent=1, ensure_ascii=False)

    rows = list(csv.DictReader(open(D + 'tasks.csv', newline='', **ENC)))
    by = {t['ID']: t for t in tasks}
    for r in rows:
        r[START], r[FINISH] = str(by[r['ID']][START]), str(by[r['ID']][FINISH])
    out = io.StringIO()
    w = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator='\r\n')
    w.writeheader()
    w.writerows(rows)
    writes[D + 'tasks.csv'] = out.getvalue()

    for f in sorted(glob.glob(D + 'phase-*.md')):
        s = open(f, **ENC).read()

        def spec(m):
            t = by.get(m.group(2))
            return m.group(1) + fmt(t[FINISH]) if t else m.group(0)
        s2 = re.sub(r'(^#### (P\d-\d+) [^\n]*\n\n- \*\*Status:\*\*[^\n]*\n- \*\*Milestone:\*\*[^\n]*planned finish day )[\d.]+',
                    spec, s, flags=re.M)
        if s2 != s:
            writes[f] = s2

    s = open(D + 'tracker.md', **ENC).read()
    s2 = re.sub(r'^(\| (P\d-\d+) \|(?:[^|]*\|){6} )[\d.]+( \|[^|]*\|)$',
                lambda m: m.group(1) + fmt(by[m.group(2)][FINISH]) + m.group(3) if m.group(2) in by else m.group(0),
                s, flags=re.M)
    if s2 != s:
        writes[D + 'tracker.md'] = s2

    f = 'docs/plan/full-plan.md'
    s = open(f, **ENC).read()
    for m, (a, b) in new_ms.items():
        s = re.sub(rf'^(\| {re.escape(m)} [^|\n]*\|(?:[^|\n]*\|){{3}}[^|\n]*; days )[\d.]+ to [\d.]+( \|)$',
                   lambda x: f'{x.group(1)}{fmt(a)} to {fmt(b)}{x.group(2)}', s, flags=re.M)
    writes[f] = s

    for path, text in writes.items():
        with open(path, 'w', newline='', **ENC) as fh:
            fh.write(text)
    print(f'{len(moved)} task(s) moved')
    for n, s0, f0, s1, f1 in moved:
        print(f'  {n}: {s0}-{f0} -> {s1}-{f1}')
    for m in new_ms:
        if new_ms[m] != old_ms[m]:
            print(f'  {m}: days {old_ms[m][0]} to {old_ms[m][1]} -> {new_ms[m][0]} to {new_ms[m][1]}')
    print('overall finish day:', max(b for _, b in new_ms.values()))
    return 0


if __name__ == '__main__':
    sys.exit(main())
