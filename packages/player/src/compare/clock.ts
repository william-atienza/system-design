// One clock for both sides of compare mode (P1-24, CMP-3). Side A is the player the transport
// drives; side B follows it. A seek, a pause and a speed change reach B at once. In play, the two
// step clocks are held to each other at every step (the #234 prototype, lead ruling of
// 2026-12-12): B's step i begins LAG frames after A's commit of step i, and A's step i + 1 waits
// until B has finished step i, plus a frame. So the two sides never commit in the same frame, the
// lag is the same on every step and does not drift, and neither side's step is cut short. A side with no events in a step (its trace lacks the step's marker) plays an empty step:
// it holds still. The waits are frames of the FrameQueue and the players' gates: no timer.
import type { Player } from '../player/player.ts';
import { FrameQueue } from '../player/frames.ts';

/**
 * Frames from A's commit of a step to B's. One frame is not enough: A's commit can run mid-frame,
 * and the next frame's task can then start within the same 1/60 s window, which is the frame the
 * budget counts (docs/budgets.md); the first hosted 4x run had 2 of 18 steps so. Two frames put B's
 * commit in the frame that draws A's bar and the timeline (STEP_FRAMES). A bar with one more line
 * moves all that is under it, and that alone fills a frame. So B commits in the frame after.
 */
export const LAG = 3;

/** Link `b` to `a`; returns the unlink. */
export function linkClock(a: Player, b: Player, hold: FrameQueue = new FrameQueue()): () => void {
  /** The last step of A whose commit frame has passed: B may begin it. */
  let released = a.position - 1;
  /** A inside a step: between its step-start and its step-complete. */
  let mid = false;
  /** Bumped by a seek: a release queued before it is dropped. */
  let era = 0;
  let wakeB: (() => void) | null = null;
  let wakeA: (() => void) | null = null;

  b.gate = (index) => {
    if (index <= released) return undefined;
    // A stopped at a step boundary: B stops at the same one.
    if (a.status !== 'playing') {
      void Promise.resolve().then(() => {
        b.pause();
      });
    }
    return new Promise((resolve) => {
      wakeB = resolve;
    });
  };
  a.gate = (index) =>
    b.position >= index || b.status !== 'playing'
      ? undefined
      : new Promise((resolve) => {
          wakeA = resolve;
        });

  const off = [
    a.on('step-start', ({ index }) => {
      mid = true;
      const mine = era;
      hold.later(LAG, () => {
        if (mine !== era) return;
        released = Math.max(released, index);
        wakeB?.();
        wakeB = null;
      });
    }),
    a.on('step-complete', () => {
      mid = false;
    }),
    a.on('play', () => {
      if (b.status === 'paused') void b.play();
    }),
    a.on('pause', () => {
      // Paused inside a step: B pauses where it is. Paused at a boundary (a single step ended): B
      // finishes its step and stops at its gate.
      if (mid || wakeB) b.pause();
      wakeB = null;
    }),
    a.on('seek', ({ position }) => {
      era += 1;
      mid = false;
      released = position - 1;
      wakeA = wakeB = null;
      b.seek(position);
    }),
    a.on('speed', ({ speed }) => {
      b.setSpeed(speed);
    }),
    b.on('step-complete', () => {
      const w = wakeA;
      const mine = era;
      if (w && b.position >= a.position) {
        wakeA = null;
        hold.later(1, () => {
          if (mine === era) w();
        });
      }
    }),
  ];
  return () => {
    for (const f of off) f();
    a.gate = b.gate = null;
    era += 1;
    hold.flush();
  };
}
