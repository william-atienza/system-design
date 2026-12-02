// The track as a virtual SVG tree (the same `h` and `build` as the scene), laid out once per
// trace. Elements carry a `data-id`; the controller changes only attributes afterwards. No style
// attribute is used: position is x and y, and the band and the playhead move by `transform`.
import { h, t, type VNode } from '../render/svg/vtree.ts';
import {
  AXIS_HEIGHT,
  BAR_HEIGHT,
  GUTTER,
  LANE_HEIGHT,
  type Mark,
  type Outcome,
  type TimelineModel,
} from './layout.ts';

const GLYPH_BY_OUTCOME: Readonly<Record<Outcome, string>> = {
  'in-flight': 'chevron',
  committed: 'tick',
  failed: 'cross',
  waiting: 'hourglass',
  ghost: 'tick',
  compensating: 'back',
};

const GLYPH = 12;

function use(prefix: string, name: string, x: number, y: number): VNode {
  return h('use', {
    class: 'ls-tl-glyph',
    href: `#${prefix}glyph-${name}`,
    x,
    y,
    width: GLYPH,
    height: GLYPH,
    'aria-hidden': 'true',
  });
}

/** A mark's pointer target: a lane high and at least 24 wide, never over another's (TL-11). */
function hit(m: Mark): VNode {
  return h('rect', {
    class: 'ls-tl-hit',
    x: m.hit.x,
    y: m.hit.y,
    width: m.hit.width,
    height: LANE_HEIGHT,
  });
}

function markNode(m: Mark, prefix: string, height: number): VNode {
  const base = {
    'data-id': m.id,
    'data-seq': String(m.seq),
    'data-step': String(m.step),
    'data-phase': 'future',
    role: 'button',
    tabindex: '-1',
    'aria-label': m.name,
  };
  if (m.kind === 'bar') {
    const outcome = m.outcome ?? 'in-flight';
    const inside = m.width >= 16;
    const gx = inside ? m.x + m.width - GLYPH - 2 : m.x + m.width + 4;
    return h(
      'g',
      { ...base, class: `ls-tl-mark ls-tl-bar ls-tl-bar-${outcome}`, 'data-outcome': outcome },
      h('rect', {
        class: 'ls-tl-shape',
        x: m.x,
        y: m.y,
        width: m.width,
        height: BAR_HEIGHT,
        rx: 2,
      }),
      use(prefix, GLYPH_BY_OUTCOME[outcome], gx, m.y),
      hit(m),
    );
  }
  if (m.kind === 'diamond') {
    const r = GLYPH / 2;
    return h(
      'g',
      { ...base, class: 'ls-tl-mark ls-tl-diamond' },
      h('path', {
        class: 'ls-tl-shape',
        d: `M${String(m.x)} ${String(m.y - r)}L${String(m.x + r)} ${String(m.y)}L${String(m.x)} ${String(m.y + r)}L${String(m.x - r)} ${String(m.y)}Z`,
      }),
      hit(m),
    );
  }
  return h(
    'g',
    { ...base, class: 'ls-tl-mark ls-tl-flag' },
    h('line', { class: 'ls-tl-shape', x1: m.x, y1: m.y, x2: m.x, y2: height }),
    h('path', {
      class: 'ls-tl-pennant',
      d: `M${String(m.x)} ${String(m.y)}h${String(GLYPH)}l-3 6l3 6h-${String(GLYPH)}Z`,
    }),
    use(prefix, 'cross', m.x + 1, m.y),
    hit(m),
  );
}

/** The whole track: lanes, axis, band, brackets, marks and the playhead. */
export function trackTree(model: TimelineModel, prefix: string): VNode {
  const lanes = model.lanes.flatMap((lane, i) => {
    const y = AXIS_HEIGHT + i * LANE_HEIGHT;
    return [
      h('rect', { class: 'ls-tl-lane-bg', x: 0, y, width: model.width, height: LANE_HEIGHT }),
      h('use', {
        class: 'ls-icon',
        href: `#${prefix}actor-${lane.icon}`,
        x: 4,
        y: y + 4,
        width: 16,
        height: 16,
        'aria-hidden': 'true',
      }),
      t('text', { class: 'ls-tl-lane-name', x: 26, y: y + 16 }, lane.name),
    ];
  });
  const axis = model.ticks.flatMap((tick) => [
    h('line', { x1: tick.x, y1: AXIS_HEIGHT - 4, x2: tick.x, y2: model.height }),
    t(
      'text',
      {
        x: tick.anchor === 'end' ? tick.x - 3 : tick.x + 3,
        y: 12,
        'text-anchor': tick.anchor,
      },
      `${String(tick.t)} ms`,
    ),
  ]);
  const brackets = model.brackets.flatMap((b) => [
    h('path', {
      'data-id': b.id,
      d: `M${String(b.x + 4)} ${String(b.y0)}H${String(b.x)}V${String(b.y1)}H${String(b.x + 4)}`,
    }),
    t('text', { x: b.labelX, y: 26 }, 'concurrent'),
  ]);
  return h(
    'svg',
    {
      class: 'ls-tl-svg',
      width: model.width,
      height: model.height,
      viewBox: `0 0 ${String(model.width)} ${String(model.height)}`,
      role: 'toolbar',
      'aria-orientation': 'horizontal',
      'aria-label': 'Timeline of the run',
      'data-id': 'timeline',
    },
    h('g', { class: 'ls-tl-lanes', 'aria-hidden': 'true' }, ...lanes),
    h('g', { class: 'ls-tl-axis', 'aria-hidden': 'true' }, ...axis),
    h('rect', {
      class: 'ls-tl-band',
      'data-id': 'band',
      x: 0,
      y: AXIS_HEIGHT,
      width: 1,
      height: Math.max(0, model.height - AXIS_HEIGHT),
      transform: `translate(${String(GUTTER)} 0)`,
      'aria-hidden': 'true',
    }),
    h('g', { class: 'ls-tl-brackets', 'aria-hidden': 'true' }, ...brackets),
    h('g', { class: 'ls-tl-marks' }, ...model.marks.map((m) => markNode(m, prefix, model.height))),
    h(
      'g',
      {
        class: 'ls-tl-playhead',
        'data-id': 'playhead',
        transform: `translate(${String(GUTTER)} 0)`,
        'aria-hidden': 'true',
      },
      h('line', { x1: 0, y1: AXIS_HEIGHT, x2: 0, y2: model.height }),
      h('rect', { class: 'ls-tl-handle', x: -22, y: 0, width: 44, height: AXIS_HEIGHT }),
    ),
  );
}
