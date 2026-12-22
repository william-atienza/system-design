// The predict card (P1-143; design: docs/design/lesson-companions.md, PRD-1 to PRD-26). Every card
// is already in the page, hidden (Predict.astro); this shows the one whose question is in view,
// in the state the question is in, and holds the player at the end of a predict step through the
// player's one hold hook (`player.hold`). Nothing is stored, sent or written to the URL (PRD-4).
//
// - States: asked, answered, revealed, skipped (PRD-5). One attribute, `data-state`, picks what a
//   card shows (predict.css). Strings come from the page's own text with textContent.
// - A change to the page is made in the card's frame during play, never in the commit frame of
//   the scene (COM-7). No timer and no animation-frame callback of its own.
// - A card that holds focus is never hidden or emptied; it stays until focus leaves (PRD-26).
import type { SdPlayerElement } from '@sda/player/element';

type State = '' | 'asked' | 'answered' | 'revealed' | 'skipped';
interface Q {
  c: HTMLElement;
  from: number;
  to: number;
  scn: string;
  st: State;
  pick: HTMLInputElement | null;
  msg: string;
  nag: boolean;
}

const el = document.querySelector<SdPlayerElement>(
  '[data-player-mount][data-state="ready"] sd-player',
);
const status = document.querySelector('[data-predict-status]');
const qs: Q[] = [...document.querySelectorAll<HTMLElement>('[data-predict-card]')].map((c) => ({
  c,
  from: Number(c.dataset['step']),
  to: Number(c.dataset['reveal']),
  scn: c.dataset['scenario'] ?? '',
  st: '',
  pick: null,
  msg: '',
  nag: false,
}));

if (el && status && qs.length > 0) {
  const p = el.player;
  const doc = document;
  let at = p.position - 1;
  let held: Q | null = null;
  let resume = false;
  let frame: { cancel(): void } | null = null;
  const part = (q: Q, name: string): HTMLElement | null => q.c.querySelector(`[data-${name}]`);
  const compare = (): boolean => el.hasAttribute('data-compare');
  const said = (q: Q): string =>
    [q.c.querySelector('[data-verdict]:not([hidden])'), part(q, 'what')]
      .map((n) => n?.textContent)
      .join(' ');

  const paint = (q: Q): void => {
    const c = q.c;
    const active = doc.activeElement;
    c.dataset['state'] = q.st;
    const pick = part(q, 'pick');
    if (pick && q.pick) pick.textContent = q.pick.labels?.[0]?.lastElementChild?.textContent ?? '';
    const match = q.pick?.value === c.dataset['answer'];
    for (const v of c.querySelectorAll<HTMLElement>('[data-verdict]'))
      v.hidden = (v.dataset['verdict'] === 'match') !== match;
    // A focused control that this state no longer shows hands focus to the result line (PRD-20).
    const where = active && c.contains(active) ? active.closest<HTMLElement>('[data-s]') : null;
    if (where && !where.dataset['s']?.split(' ').includes(q.st))
      part(q, q.st === 'asked' ? 'head' : q.st === 'skipped' ? 'skipped' : 'res')?.focus();
  };

  const render = (): void => {
    frame = null;
    const view = compare()
      ? undefined
      : qs.find((q) => q.st && p.scenario === q.scn && at >= q.from && at <= q.to);
    for (const q of qs) {
      const focused = q.c.contains(doc.activeElement);
      if (q === view) {
        const shown = !q.c.hidden;
        q.c.hidden = false;
        paint(q);
        if (
          !shown &&
          q.st === 'asked' &&
          qs.some((o) => o !== q && o.c.contains(doc.activeElement))
        )
          part(q, 'head')?.focus();
        if (q.msg !== '') {
          status.textContent = q.msg;
          q.msg = '';
        }
      } else if (!focused) q.c.hidden = true;
    }
  };

  // A request made during play waits for the next frame of the document timeline, the card's
  // frame, as the pane's script does; any other change shows at once. The latest request wins.
  const go = (step: number, now = false): void => {
    at = step;
    frame?.cancel();
    frame = null;
    if (!now && p.status === 'playing' && typeof Animation === 'function') {
      const a = new Animation(new KeyframeEffect(null, [], { duration: 1 }), doc.timeline);
      a.finished.then(render, () => undefined);
      a.play();
      frame = a;
    } else render();
  };

  // A question asked again starts clean: no radio checked, no hint showing.
  const reset = (q: Q): void => {
    for (const i of q.c.querySelectorAll<HTMLInputElement>('input')) i.checked = false;
    const hint = part(q, 'hint');
    if (hint) hint.hidden = true;
  };
  const free = (): Q | null => {
    const q = held;
    held = null;
    return q;
  };
  const run = (call: () => Promise<void>): void => {
    try {
      call().catch(() => undefined);
    } catch {
      // The player refuses a call it cannot take; the learner is left where they are.
    }
  };

  // The hold (PRD-10, PRD-11): a request to advance moves focus to the question, once says why.
  p.hold = ({ request }) => {
    if (!held || compare()) return false;
    if (request && !held.c.hidden) {
      (
        held.c.querySelector<HTMLInputElement>('input:checked') ?? held.c.querySelector('input')
      )?.focus();
      if (!held.nag) {
        held.nag = true;
        status.textContent = held.c.dataset['hold'] ?? '';
      }
    }
    return true;
  };

  const on = (type: string, fn: (d: { index: number; position: number }) => void): void => {
    el.addEventListener(`sd-${type}`, (e) => {
      fn((e as CustomEvent<{ index: number; position: number }>).detail);
    });
  };
  on('step-start', (d) => {
    go(d.index);
  });
  on('step-complete', (d) => {
    const ask = qs.find((q) => q.from === d.index && !q.st);
    if (ask && !compare()) {
      reset(ask);
      ask.st = 'asked';
      ask.msg = ask.c.dataset['waits'] ?? '';
      held = ask;
      resume = p.continuous;
    }
    const done = qs.find((q) => q.to === d.index && q.st === 'answered');
    if (done) {
      done.st = 'revealed';
      paint(done);
      done.msg = said(done);
    }
    go(d.index);
  });
  on('seek', (d) => {
    // Any other way out of a held step counts as a skip (PRD-12).
    const q = free();
    if (q) q.st = 'skipped';
    for (const r of qs) if (r.st === 'answered' && d.position - 1 >= r.to) r.st = 'revealed';
    go(d.position - 1, true);
  });
  // A re-run ends every question (PRD-4); a card that holds focus is left as it is (PRD-26), and
  // a question asked again is cleared then. Compare mode loads the player too, and says so with
  // `sd-compare` in the same task, so a load that no `sd-compare` follows is a re-run.
  let fresh = false;
  on('load', () => {
    fresh = true;
    queueMicrotask(() => {
      if (!fresh) return;
      fresh = false;
      held = null;
      for (const q of qs) {
        q.st = '';
        q.pick = null;
        q.nag = false;
        q.msg = '';
      }
      go(p.position - 1, true);
    });
  });
  el.addEventListener('sd-compare', () => {
    fresh = false;
    // Turning on: Asked becomes Skipped, Answered becomes Revealed, and no card shows (PRD-14).
    if (compare()) {
      free();
      for (const q of qs)
        q.st = q.st === 'asked' ? 'skipped' : q.st === 'answered' ? 'revealed' : q.st;
    }
    go(at, true);
  });

  const cardOf = (n: Element): Q | undefined => qs.find((q) => q.c.contains(n));
  doc.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    const q = b && cardOf(b);
    if (!b || !q) return;
    if (b.hasAttribute('data-replay')) {
      run(async () => {
        p.seek(q.to);
        await p.step();
      });
    } else if (held === q) {
      const choice = q.c.querySelector<HTMLInputElement>('input:checked');
      if (b.hasAttribute('data-skip')) q.st = 'skipped';
      else if (choice) {
        q.pick = choice;
        q.st = 'answered';
      } else {
        const hint = part(q, 'hint');
        if (hint) hint.hidden = false;
        q.c.querySelector('input')?.focus();
        return;
      }
      free();
      paint(q);
      part(q, q.st === 'skipped' ? 'skipped' : 'res')?.focus();
      // Skip changes nothing else; Check lets play go on as it was (PRD-13).
      if (q.st === 'answered') run(() => (resume ? p.play() : p.step()));
      else if (resume) run(() => p.play());
    }
  });
  doc.addEventListener('change', (e) => {
    const q = cardOf(e.target as Element);
    const hint = q && part(q, 'hint');
    if (hint) hint.hidden = true;
  });
  for (const q of qs)
    q.c.addEventListener('focusout', (e) => {
      if (!q.c.contains(e.relatedTarget as Node | null)) render();
    });

  for (const t of doc.querySelectorAll<HTMLElement>('[data-predict-text]')) t.hidden = true;
}
