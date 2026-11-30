"""Consistency checks for the plan: task IDs, dependencies, cycles, counts, statuses and HTML anchors."""
import json, re, sys, glob, html.parser
errors = []
tasks = json.load(open('docs/plan/tasks/tasks.json'))
ids = [t['ID'] for t in tasks]
if len(ids) != len(set(ids)): errors.append('duplicate task IDs')
idset = set(ids)
STATUSES = {'Pending', 'In progress', 'Under testing', 'Done'}
dep = {}
for t in tasks:
    if t['Status'] not in STATUSES: errors.append(f"{t['ID']}: bad status {t['Status']}")
    refs = set(re.findall(r'P\d-\d+', t['Depends on']))
    for a, b in re.findall(r'(P\d-\d+) to (P\d-\d+)', t['Depends on']):
        p = a.split('-')[0]
        for i in range(int(a.split('-')[1]), int(b.split('-')[1]) + 1):
            refs |= {c for c in (f'{p}-{i:02d}', f'{p}-{i}') if c in idset}
    for r in refs - idset: errors.append(f"{t['ID']}: unknown dependency {r}")
    dep[t['ID']] = refs & idset - {t['ID']}
state = {}
def visit(n, stack):
    if state.get(n) == 1: errors.append('cycle: ' + ' -> '.join(stack + [n])); return
    if state.get(n) == 2: return
    state[n] = 1
    for d in dep[n]: visit(d, stack + [n])
    state[n] = 2
sys.setrecursionlimit(10000)
for n in ids: visit(n, [])
specs = set()
for f in glob.glob('docs/plan/tasks/phase-*.md'):
    specs |= set(re.findall(r'^#### (P\d-\d+) ', open(f).read(), re.M))
if specs != idset: errors.append(f'specs vs registry differ: missing {sorted(idset - specs)[:10]}, extra {sorted(specs - idset)[:10]}')
tracker = set(re.findall(r'^\| (P\d-\d+) \|', open('docs/plan/tasks/tracker.md').read(), re.M))
if tracker != idset: errors.append(f'tracker vs registry differ: {sorted(idset ^ tracker)[:10]}')
plan = open('docs/plan/full-plan.md').read()
rows = set(re.findall(r'^\| (P\d-\d+) \|', plan, re.M))
if not idset <= rows: errors.append(f'plan tables miss {sorted(idset - rows)[:10]}')
if f'| Tasks | {len(ids)} |' not in plan: errors.append('task count in "The plan in numbers" is stale')
class P(html.parser.HTMLParser):
    def __init__(s): super().__init__(); s.ids = set(); s.links = []
    def handle_starttag(s, tag, a):
        a = dict(a)
        if 'id' in a: s.ids.add(a['id'])
        if tag == 'a' and a.get('href'): s.links.append(a['href'])
pages = {}
for f in glob.glob('docs/plan/site/*.html'):
    p = P(); p.feed(open(f).read()); pages[f.split('/')[-1]] = p
for name, p in pages.items():
    for h in p.links:
        if h.startswith(('http', 'mailto:')): continue
        page, _, frag = h.partition('#')
        target = pages.get(page or name)
        if target is None: errors.append(f'{name}: link to missing page {h}')
        elif frag and frag not in target.ids: errors.append(f'{name}: broken anchor {h}')
for e in errors: print('ERROR', e)
print(f'{len(ids)} tasks, {sum(len(v) for v in dep.values())} dependency links, {len(pages)} pages, {len(errors)} errors')
sys.exit(1 if errors else 0)
