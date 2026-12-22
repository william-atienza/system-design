// The latency and "lost" badges (NEP-34): the time a hop took, stamped beside its rail. They are
// part of the scene's tree, so a seek, a resize and reduced motion draw them as they draw the rest.
import type { Accents, BadgeLabel } from '../anim/accents.ts';
import { formatMs } from '../format-ms.ts';
import { GLYPH_SIZE, TAG_GAP, TAG_HEIGHT } from '../render/svg/constants.ts';
import { spriteAt } from '../render/svg/context.ts';
import { badgeId } from '../render/svg/edge.ts';
import { dataText, dataWidth, useGlyph } from '../render/svg/glyphs.ts';
import { h } from '../render/svg/vtree.ts';
import { LATENCY_BADGE_OFFSET, LATENCY_BADGE_RAIL_MIN } from './constants.ts';

/** From a badge's side to its text, in px. */
const PAD = 6;

export const labels: NonNullable<Accents['labels']> = (ctx) => {
  const out = new Map<string, BadgeLabel>();
  // The last message of the step on a rail gives the rail its badge.
  for (const { edge, msg, ghost, took, role } of ctx.state.messages.values()) {
    const r = ctx.routes.get(edge);
    const badge = ctx.state.edges.get(edge)?.badge;
    const lost = badge === 'cross';
    if (
      !r ||
      r.length < LATENCY_BADGE_RAIL_MIN ||
      ghost ||
      !ctx.state.lit.has(`packet:${msg}`) ||
      // An hourglass keeps its own badge.
      badge === 'hourglass' ||
      (!lost && took === undefined)
    )
      continue;
    const k = ctx.sprite;
    const glyph = lost ? 'cross' : role === 'compensating' && 'back';
    const text = lost ? 'lost' : formatMs(took as number);
    const x = PAD + (glyph ? GLYPH_SIZE + TAG_GAP : 0);
    const w = x + dataWidth(text) + PAD;
    // On the left of or above a request, on the right of or below a reply: the outer side of the
    // rail of a pair, whatever the message is.
    const side = ctx.spec.edges.find((e) => e.id === edge)?.shift === 1 ? k : -k;
    out.set(edge, {
      width: w * k,
      height: TAG_HEIGHT * k,
      across:
        r.axis === 'vertical'
          ? { x: side * (LATENCY_BADGE_OFFSET + w / 2), y: 0 }
          : { x: 0, y: side * (LATENCY_BADGE_OFFSET + TAG_HEIGHT / 2) },
      draw: (centre) =>
        h(
          'g',
          {
            class: `ls-edge__badge ls-role--${lost ? 'failed' : role}`,
            'data-id': badgeId(edge),
            transform: spriteAt(ctx, centre.x, centre.y),
          },
          h('rect', {
            class: 'ls-latency__box',
            x: -w / 2,
            y: -TAG_HEIGHT / 2,
            width: w,
            height: TAG_HEIGHT,
          }),
          glyph && useGlyph(ctx, glyph, PAD - w / 2, -GLYPH_SIZE / 2, GLYPH_SIZE, 'ls-glyph'),
          dataText({ class: 'ls-latency__text', x: x - w / 2, y: 4 }, text),
        ),
    });
  }
  return out;
};
