import subprocess,html
pages=[('index.html','docs/plan/full-plan.md','System-Design Animator: Full Plan','Full plan','Consolidated plan after the Fable 5.2 review: 467 tasks, 103 lessons, phases 0 to 5.',3),
('tracker.html','docs/plan/tasks/tracker.md','Task tracker','Tracker','Every task and its status. All 467 start as Pending.',3),
('phase-0.html','docs/plan/tasks/phase-0.md','Phase 0 task specs','Phase 0','Agent-ready specs for the foundation: repo, design language, engine, player, knowledge pipeline, quality and security harness.',3),
('phase-1.html','docs/plan/tasks/phase-1.md','Phase 1 task specs','Phase 1','Agent-ready specs for the curriculum: Release 1, failure catalogue, security, transfer flows, banking products and extensions.',3),
('phase-2-3.html','docs/plan/tasks/phase-2-3.md','Phases 2 and 3 task specs','Phases 2 and 3','Agent-ready specs for the technology fit lenses and the decision toolkit.',3),
('phase-4-5.html','docs/plan/tasks/phase-4-5.md','Phases 4 and 5 task specs','Phases 4 and 5','Agent-ready specs for the code labs and the Design Lab.',3),
('open-questions.html','docs/plan/tasks/open-questions.md','Open questions','Open questions','Defaults the spec writers chose where the plan was silent. Leads confirm these before work starts.',2),
('review.html','docs/plan/fable-review.md','Fable 5.2 review','Review','The independent review of the merged plan, and how each finding was handled.',2)]
for f,src,title,tab,lead,depth in pages:
    nav=' '.join(f'<a href="{p[0]}"{" class=\"on\"" if p[0]==f else ""}>{p[3]}</a>' for p in pages)
    srcs=[src]+(['docs/plan/review-changelog.md'] if f=='review.html' else [])
    subprocess.run(['pandoc',*srcs,'-f','gfm','-t','html5','-s','--toc',f'--toc-depth={depth}','--template','tools/plan-site/template.html',
      '-M',f'pagetitle={title}','-V',f'tab={tab}','-V',f'lead={html.escape(lead)}','-V',f'nav={nav}','-o',f'docs/plan/site/{f}'],check=True)
print('ok')
