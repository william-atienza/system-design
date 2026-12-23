// Reduced motion in continuous play, in real Chromium (A11Y-1, A11Y-2; PR #248 review). In
// continuous play the player prepares each next step during the hold before it, Web Animations
// effects included (#234), so the step is staged from its preparation, not on demand as after a
// seek. Under `prefers-reduced-motion` the reduced driver rewrites every animation to opacity only,
// at most 120 ms, linear (a11y/reduced-driver.ts); a prepared effect must not bypass it. The spec
// plays A1, B1 and A2 through from the first step in reduced motion and records every animation the
// page starts on an element, through `el.animate` or through `new Animation` on a prepared effect:
// each must animate opacity only and last at most 120 ms. It also checks that the prepared path
// ran (effects were built ahead), and, on the toy lesson in full motion, that prepared effects are
// played (the commit-frame gain of #234 is kept) and that the recorder sees full-motion animations.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixtures.ts';

/** A11Y-2 (a11y/reduced-driver.ts, REDUCED_MAX_MS). */
const REDUCED_MAX_MS = 120;

const LESSONS = {
  a1: '/en/lessons/a1-anatomy-of-a-payment-request/',
  b1: '/en/lessons/b1-idempotency-keys/',
  a2: '/en/lessons/a2-timeouts-retries-unknown-outcome/',
} as const;
const TOY = '/en/lessons/toy-request-response/';

/** One animation the page started on an element. */
interface Started {
  /** The scene's `<svg>`, which the scene camera moves. */
  readonly scene: boolean;
  readonly via: 'animate' | 'prepared';
  readonly properties: string[];
  readonly duration: number;
  readonly easing: string;
  readonly animation: Animation;
}

interface Recorder {
  started: Started[];
  /** Effects built with no target and some keyframes: the player's prepared effects (#234). */
  built: number;
}

declare global {
  interface Window {
    __sdaAnimations?: Recorder;
  }
}

/**
 * Record every animation started on an element. Runs before the page's scripts: `el.animate` is
 * wrapped, and `KeyframeEffect` and `Animation` are replaced by subclasses that count prepared
 * effects and record the ones played. The driver's clock (no target, no keyframes) is left out.
 */
function recordAnimations(): void {
  const recorder: Recorder = { started: [], built: 0 };
  window.__sdaAnimations = recorder;
  const note = (via: Started['via'], animation: Animation): void => {
    const effect = animation.effect as KeyframeEffect | null;
    if (effect === null || effect.target === null) return;
    const properties = new Set<string>();
    for (const k of effect.getKeyframes()) {
      for (const key of Object.keys(k)) {
        if (!['offset', 'computedOffset', 'easing', 'composite'].includes(key)) properties.add(key);
      }
    }
    const timing = effect.getTiming();
    recorder.started.push({
      scene: effect.target.matches('.ls-scene'),
      via,
      properties: [...properties].sort(),
      duration: typeof timing.duration === 'number' ? timing.duration : Number.NaN,
      easing: timing.easing ?? 'linear',
      animation,
    });
  };
  const animate = Reflect.get(Element.prototype, 'animate');
  Element.prototype.animate = function (
    this: Element,
    ...args: Parameters<Element['animate']>
  ): Animation {
    const animation = animate.apply(this, args);
    note('animate', animation);
    return animation;
  };
  const BaseEffect = window.KeyframeEffect;
  window.KeyframeEffect = class extends BaseEffect {
    constructor(...args: ConstructorParameters<typeof KeyframeEffect>) {
      super(...args);
      if (this.target === null && this.getKeyframes().length > 0) recorder.built += 1;
    }
  } as typeof KeyframeEffect;
  const BaseAnimation = window.Animation;
  window.Animation = class extends BaseAnimation {
    constructor(effect?: AnimationEffect | null, timeline?: AnimationTimeline | null) {
      super(effect, timeline);
      note('prepared', this);
    }
  };
}

/** What the page started, each with its real-time duration (its duration over its playback rate). */
interface Seen {
  readonly scene: boolean;
  readonly via: Started['via'];
  readonly properties: string[];
  readonly real: number;
  readonly easing: string;
}

/** Open `path` in `motion`, play it through from the first step, and return what was started. */
async function playThrough(
  page: Page,
  path: string,
  motion: 'reduce' | 'no-preference',
): Promise<{ seen: Seen[]; built: number }> {
  await page.emulateMedia({ reducedMotion: motion });
  await page.addInitScript(recordAnimations);
  await page.goto(path);
  await expect(page.locator('[data-player-mount]')).toHaveAttribute('data-state', 'ready');
  return page.evaluate(
    async (want) => {
      const el = document.querySelector('sd-player') as unknown as {
        player: {
          motion: string;
          position: number;
          stepCount: number;
          setSpeed(speed: number): void;
          seek(position: number): void;
          status: string;
          play(): Promise<void>;
        };
      };
      if (el.player.motion !== want) throw new Error(`motion is ${el.player.motion}, not ${want}`);
      el.player.setSpeed(1);
      el.player.seek(0);
      await el.player.play();
      // A lesson with predict questions holds play at each one (PRD-10); the run skips them, which
      // lets play go on as it was (PRD-13), until the last step.
      const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
      const open = (): HTMLButtonElement | null =>
        document.querySelector<HTMLButtonElement>(
          '[data-predict-card][data-state="asked"]:not([hidden]) [data-skip]',
        );
      for (let held = 0; held < 20 && el.player.position < el.player.stepCount; held++) {
        // The card shows in the frame after the step completes.
        for (let t = 0; t < 40 && !open(); t++) await wait(50);
        const skip = open();
        if (!skip)
          throw new Error(
            'the lesson did not finish at ' +
              String(el.player.position) +
              ' ' +
              (document
                .querySelector('[data-predict-card]:not([hidden])')
                ?.getAttribute('data-state') ?? 'nocard'),
          );
        skip.click();
        await wait(300);
        // Skip lets play go on as it was; where it did not, Play is pressed.
        if (el.player.status === 'paused') void el.player.play();
        for (let t = 0; t < 1600; t++) {
          await wait(50);
          if (el.player.position >= el.player.stepCount || open()) break;
        }
      }
      if (el.player.position !== el.player.stepCount)
        throw new Error(
          'the lesson did not finish at ' +
            String(el.player.position) +
            ' ' +
            (document
              .querySelector('[data-predict-card]:not([hidden])')
              ?.getAttribute('data-state') ?? 'nocard'),
        );
      const recorder = window.__sdaAnimations as Recorder;
      return {
        built: recorder.built,
        seen: recorder.started.map((s) => ({
          scene: s.scene,
          via: s.via,
          properties: s.properties,
          real: s.duration / (s.animation.playbackRate || 1),
          easing: s.easing,
        })),
      };
    },
    motion === 'reduce' ? 'reduce' : 'full',
  );
}

for (const [name, path] of Object.entries(LESSONS)) {
  test(`${name}: continuous play in reduced motion animates only opacity, 120 ms at most`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const { seen, built } = await playThrough(page, path, 'reduce');
    // The steps were prepared ahead, effects included: the prepared path ran.
    expect(built, 'effects built ahead in continuous play').toBeGreaterThan(0);
    expect(seen.length, 'some step animates in reduced motion').toBeGreaterThan(0);
    // The one exception is a cut of the scene camera: a transform of the scene, with no duration,
    // below 864 px or on Fit view (CAM-10).
    const cut = (s: Seen): boolean =>
      s.scene && s.real === 0 && s.properties.join() === 'transform';
    const moving = seen.filter((s) => !cut(s) && s.properties.some((p) => p !== 'opacity'));
    expect(moving, 'A11Y-1: only opacity animates').toEqual([]);
    const long = seen.filter((s) => !(s.real <= REDUCED_MAX_MS));
    expect(long, 'A11Y-2: no animation lasts over 120 ms').toEqual([]);
    expect(seen.filter((s) => s.easing !== 'linear')).toEqual([]);
  });
}

test('toy: continuous play in full motion plays the effects prepared ahead', async ({ page }) => {
  test.setTimeout(120_000);
  const { seen, built } = await playThrough(page, TOY, 'no-preference');
  expect(built).toBeGreaterThan(0);
  expect(seen.filter((s) => s.via === 'prepared').length).toBeGreaterThan(0);
  // The recorder sees full motion: some animation moves something or runs past 120 ms.
  expect(seen.some((s) => s.properties.includes('transform') || s.real > REDUCED_MAX_MS)).toBe(
    true,
  );
});
