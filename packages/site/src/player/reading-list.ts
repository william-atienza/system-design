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
// No HTML sink and no style write. No timer and no animation-frame callback of its own.
import type { SdPlayerElement } from '@sda/player/element';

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
  let frame: { cancel(): void } | null = null;
  const mark = (index: number): void => {
    const next = items.find((n) => n.dataset['stepItem'] === String(Math.max(index, 0)));
    if (next === on) return;
    on?.removeAttribute('aria-current');
    next?.setAttribute('aria-current', 'step');
    on = next;
  };
  const go = (index: number): void => {
    frame?.cancel();
    frame = null;
    if (p.status === 'playing' && typeof Animation === 'function') {
      const a = new Animation(new KeyframeEffect(null, [], { duration: 1 }), document.timeline);
      a.finished.then(
        () => {
          mark(index);
        },
        () => undefined,
      );
      a.play();
      frame = a;
    } else mark(index);
  };
  const hear = (type: string, fn: (d: { index: number; position: number }) => void): void => {
    el.addEventListener(`sd-${type}`, (e) => {
      fn((e as CustomEvent<{ index: number; position: number }>).detail);
    });
  };
  hear('step-start', (d) => {
    go(d.index);
  });
  hear('seek', (d) => {
    go(d.position - 1);
  });
  hear('load', () => {
    go(p.position - 1);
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

  // The outcomes: a tick changes the accessible state too (CARD-7).
  const boxes = new Map<string, Element>();
  for (const item of document.querySelectorAll<HTMLElement>('[data-outcome]')) {
    const box = document.createElement('div');
    box.className = item.className;
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', 'false');
    box.setAttribute('aria-readonly', 'true');
    const text = item.querySelector('[data-outcome-text]');
    if (text) {
      text.id = `outcome-${item.dataset['outcome'] ?? ''}`;
      box.setAttribute('aria-labelledby', text.id);
    }
    box.append(...item.childNodes);
    item.className = '';
    item.append(box);
    boxes.set(item.dataset['outcome'] ?? '', box);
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
}
