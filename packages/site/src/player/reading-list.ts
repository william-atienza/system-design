// The lesson page's reading list and its first-frame button (P1-152; LSN-10, LSN-11, CARD-7). The
// list is static HTML and holds the whole lesson; this adds what needs a player:
//
// - each step's title becomes a button that seeks to that step;
// - the current step is marked, in the card's frame during play and never in the commit frame of
//   the scene (#188);
// - an outcome is ticked when the player says its step is complete (`sd-outcome`);
// - the bench says that the player is ready and that compare mode is on, for lesson.css;
// - "Play the lesson" sits over the scene until the first play, seek or compare mode.
//
// - the links of the cloud control get the step in view, a link with a step opens the page at that
//   step, and a click stores the selected cloud (ADR-017, P1-306).
//
// - "See the answer here" in the player opens the answer of its question and goes to it (LSN-15).
//
// No HTML sink and no style write. No timer and no animation-frame callback of its own.
import type { SdPlayerElement } from '@sda/player/element';

const clouds = document.querySelectorAll<HTMLAnchorElement>('a[data-cloud]');
for (const a of clouds) {
  a.addEventListener('click', () => {
    try {
      localStorage.setItem('sda-cloud', a.dataset['cloud'] ?? '');
    } catch {
      // Storage can be blocked. The link works without it.
    }
  });
}

// The address stays as it is: it can hold a run.
addEventListener('click', (e) => {
  const from = e.target as Element & { hash?: string };
  const to = document.getElementById(String(from.hash?.slice(1)));
  const box = to?.closest('details');
  if (!to || !box) return;
  e.preventDefault();
  box.open = true;
  const go = (): void => {
    to.focus();
  };
  // The transcript and the full screen view give the focus to their own button when they close.
  const dialog = from.closest('dialog');
  dialog?.addEventListener('close', go, { once: true });
  dialog?.close();
  if (document.fullscreenElement) {
    addEventListener('fullscreenchange', go, { once: true });
    void document.exitFullscreen();
  }
  go();
});

const root = document.querySelector<HTMLElement>('[data-player-mount][data-state="ready"]');
const el = root?.querySelector<SdPlayerElement>('sd-player');

if (root && el) {
  const p = el.player;
  const bench = root.closest('.bench');
  bench?.setAttribute('data-ready', '');
  el.addEventListener('sd-compare', () => {
    bench?.toggleAttribute('data-comparing', el.hasAttribute('data-compare'));
  });
  const items = [...document.querySelectorAll<HTMLElement>('[data-step-item]')];

  // The current step.
  let on: HTMLElement | undefined;
  const mark = (index: number): void => {
    const next = items.find((n) => n.dataset['stepItem'] === String(Math.max(index, 0)));
    if (next === on) return;
    on?.removeAttribute('aria-current');
    next?.setAttribute('aria-current', 'step');
    on = next;
    // `at-` and not the id alone: the browser must not go to the text of the step.
    if (next && p.position) for (const a of clouds) a.hash = `at-${next.id}`;
  };
  const inFrame = el.cardFrame();
  for (const type of ['step-start', 'seek', 'load'])
    el.addEventListener(`sd-${type}`, (e) => {
      // Only a step that starts has an index. After the other two, the player is at the position.
      const { index = p.position - 1 } = (e as CustomEvent<{ index?: number }>).detail;
      inFrame(() => {
        mark(index);
      });
    });
  mark(p.position - 1);

  // The titles.
  for (const item of items) {
    const title = item.querySelector('[data-step-title]');
    if (!title) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'step-seek';
    button.textContent = title.textContent;
    title.replaceChildren(button);
    button.addEventListener('click', () => {
      p.seek(Number(item.dataset['stepItem']) + 1);
      el.stage?.scrollIntoView({ block: 'nearest' });
    });
  }

  // The outcomes: a tick changes the accessible state too (CARD-7). The text is the name.
  const boxes = new Map<string | undefined, Element>();
  for (const box of document.querySelectorAll<HTMLElement>('[data-outcome]')) {
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', 'false');
    box.setAttribute('aria-readonly', 'true');
    boxes.set(box.dataset['outcome'], box);
  }
  el.addEventListener('sd-outcome', (e) => {
    const { id, done } = (e as CustomEvent<{ id: string; done: boolean }>).detail;
    boxes.get(id)?.setAttribute('aria-checked', String(done));
  });

  // The first frame.
  const first = root.querySelector<HTMLElement>('[data-first-play]');
  if (first && el.stage) {
    el.stage.prepend(first);
    first.hidden = false;
    // Focus on the button goes on to the deck's Play or Pause.
    const done = (): void => {
      const held = document.activeElement === first;
      first.remove();
      if (held) el.stage?.querySelector<HTMLElement>('[data-control="play"]')?.focus();
    };
    first.addEventListener('click', () => {
      p.play().catch(() => undefined);
    });
    for (const type of ['play', 'seek', 'compare'])
      el.addEventListener(`sd-${type}`, done, { once: true });
  }

  // The step in the link. An id that is not a step of this page is not found, and does nothing.
  const at = items.findIndex((n) => location.hash === `#at-${n.id}`);
  if (at >= 0) p.seek(at + 1);
}
