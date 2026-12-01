// The null driver: every batch has already finished. Node (the P0-21 prerender and the tests)
// uses it, and so does a host without the Web Animations API. The player then jumps from each
// step's start frame to its end frame with no motion, which is also a correct reduced-motion
// rendering: nothing moves (A11Y-2).
import type { AnimationBatch, AnimationDriver, BatchOutcome } from './driver.ts';

function doneBatch(): AnimationBatch {
  let paused = false;
  const finished: Promise<BatchOutcome> = Promise.resolve('finished');
  return {
    finished,
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    cancel() {
      paused = false;
    },
    setRate() {
      /* nothing runs */
    },
    get currentTime() {
      return 0;
    },
    get paused() {
      return paused;
    },
  };
}

export const nullDriver: AnimationDriver = {
  play: () => doneBatch(),
  hold: () => doneBatch(),
};
