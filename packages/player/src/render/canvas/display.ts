// CANVAS TRIAL, not live (task P1-32, issue #250; ADR-009 is not changed).
// The virtual tree of a frame (render/svg/scene.ts) as a list of drawings for one 2D canvas. The
// tree holds the places, the sizes and the class names. The look of each class is here: a copy of
// player.css and accents.css, because a canvas reads no style sheet.
import { attr, type VNode } from '../svg/vtree.ts';

/** A box: left, top, right, bottom. */
export type Bounds = [number, number, number, number];
/** What the rail motion adds to a lit line: how far it is filled, and its flow dashes. */
export interface Fill {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  /** The filled length, in scene px from the start of the route. */
  to: number;
  /** The colour of the message, or null for a ghost. */
  readonly stroke: string | null;
  /** The shift of the flow dashes in px, or -1 when none show. */
  dash: number;
  /** The least length of a segment that shows dashes. */
  readonly least: number;
}

export interface Item {
  readonly kind: 'group' | 'rect' | 'path' | 'line' | 'text' | 'icon' | 'swatch';
  readonly id: string | undefined;
  readonly children: readonly Item[];
  /** x scale, y scale, x, y. */
  readonly at: readonly [number, number, number, number] | null;
  /** The box it covers in the space of its parent, strokes included. */
  readonly box: Bounds;
  readonly path: Path2D | null;
  readonly fill: string | null;
  readonly stroke: string | null;
  readonly width: number;
  readonly dash: readonly number[];
  readonly round: boolean;
  /** `vector-effect: non-scaling-stroke`. */
  readonly fixed: boolean;
  readonly text: string;
  readonly font: string;
  readonly spacing: string;
  readonly x: number;
  readonly y: number;
  /** `textLength` with `spacingAndGlyphs`: the factor on the width of the text. */
  readonly squeeze: number;
  readonly baseAlpha: number;
  // What the motion changes.
  alpha: number;
  move: readonly [number, number, number] | null;
  fills: Fill[] | null;
  hidden: boolean;
  /** An arrowhead, and its colour while its line fills. */
  readonly arrow: boolean;
  muted: string | null;
  /** Its box in scene px, set for the items with an id. */
  world: Bounds;
}

/** What an element takes from the elements around it. */
interface Env {
  readonly role: string | null;
  readonly roleName: string;
  readonly dim: boolean;
  readonly parent: string;
  /** The row has the mark of a touched row (NEP-15a). */
  readonly mark: boolean;
}

export interface Theme {
  readonly colour: ReadonlyMap<string, string>;
  readonly sans: string;
  readonly mono: string;
}

const COLOURS =
  'canvas card band ink muted in-flight committed failed compensating waiting ghost dim on-state logo-tile zone-rule rule mark';
const DIMMED = new Set('ink muted in-flight committed failed compensating waiting'.split(' '));
const BROKEN = [12, 4];
const DOTTED = [0, 4];
const UNKNOWN = [8, 3, 2, 3];
const NONE: readonly number[] = [];

/** Read the tokens once. A change of the theme reads them again. */
export function readTheme(el: Element): Theme {
  const css = getComputedStyle(el);
  const get = (name: string): string => css.getPropertyValue(`--ls-${name}`).trim();
  return {
    colour: new Map(COLOURS.split(' ').map((c) => [c, get(`color-${c}`)])),
    sans: get('font-sans'),
    mono: get('font-mono'),
  };
}

interface Look {
  fill?: string | null;
  stroke?: string | null;
  width?: number;
  dash?: readonly number[];
  round?: boolean;
  fixed?: boolean;
  rx?: number;
  alpha?: number;
  font?: string;
  spacing?: number;
  anchor?: string;
}

const PATTERNS = [
  'M0,4 L4,0',
  'M1.5,2 a0.5,0.5 0 1 0 1,0 a0.5,0.5 0 1 0 -1,0',
  'M0,2 H4',
  'M0,4 L4,0 M0,0 L4,4',
];

const ZERO: Bounds = [0, 0, 0, 0];

/** Compiles virtual nodes. A node that was compiled before gives the same item. */
export class Compiler {
  theme: Theme;
  /** Full motion with the accents: no chevrons (accents.css). */
  chevrons = false;
  readonly #doc: Document;
  readonly #ctx: CanvasRenderingContext2D;
  #made = new WeakMap<VNode, Item>();
  readonly #icons = new Map<string, { path: Path2D; width: number; box: number } | null>();

  constructor(doc: Document, ctx: CanvasRenderingContext2D, theme: Theme) {
    this.#doc = doc;
    this.#ctx = ctx;
    this.theme = theme;
  }

  /** Forget each item: the theme or a font has changed. */
  reset(theme: Theme): void {
    this.theme = theme;
    this.#made = new WeakMap();
  }

  scene(tree: VNode): Item {
    return this.#item(tree, { role: null, roleName: '', dim: false, parent: '', mark: false });
  }

  colour(name: string, dim = false): string {
    return this.theme.colour.get(dim && DIMMED.has(name) ? 'dim' : name) ?? '#000';
  }

  #icon(href: string): { path: Path2D; width: number; box: number } | null {
    let icon = this.#icons.get(href);
    if (icon !== undefined) return icon;
    const symbol = this.#doc.getElementById(href.slice(1));
    icon = null;
    if (symbol) {
      const path = new Path2D();
      for (const shape of symbol.children) {
        const n = (name: string): number => Number(shape.getAttribute(name) ?? 0);
        if (shape.localName === 'path') path.addPath(new Path2D(shape.getAttribute('d') ?? ''));
        const one = new Path2D();
        if (shape.localName === 'circle') one.arc(n('cx'), n('cy'), n('r'), 0, 2 * Math.PI);
        if (shape.localName === 'ellipse')
          one.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, 2 * Math.PI);
        if (shape.localName === 'rect')
          one.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'));
        path.addPath(one);
      }
      const box = Number((symbol.getAttribute('viewBox') ?? '0 0 24 24').split(' ')[2]);
      icon = { path, width: Number(symbol.getAttribute('stroke-width') ?? 1), box };
      this.#icons.set(href, icon);
    }
    return icon;
  }

  #item(node: VNode, env: Env): Item {
    const made = this.#made.get(node);
    if (made) return made;
    const item = this.#make(node, env);
    this.#made.set(node, item);
    return item;
  }

  #make(node: VNode, env: Env): Item {
    const cls = attr(node, 'class') ?? '';
    const has = (name: string): boolean => ` ${cls} `.includes(` ${name} `);
    const dim = env.dim || has('ls-dim');
    const n = (name: string): number => Number(attr(node, name) ?? 0);
    const at = matrix(attr(node, 'transform'));
    const base = {
      id: attr(node, 'data-id'),
      children: [] as Item[],
      at,
      path: null as Path2D | null,
      fill: null as string | null,
      stroke: null as string | null,
      width: 1,
      dash: NONE,
      round: false,
      fixed: false,
      text: '',
      font: '',
      spacing: '0px',
      x: 0,
      y: 0,
      squeeze: 1,
      baseAlpha: 1,
      alpha: 1,
      move: null,
      fills: null,
      hidden: false,
      arrow: cls.startsWith('ls-edge__arrow'),
      muted: null as string | null,
      world: ZERO,
    };
    if (node.tag === 'svg' || node.tag === 'g') {
      const named = /ls-(?:role--|packet--(?=in-|comm|fail|comp|wait|ghost|unknown))([\w-]+)/.exec(
        cls,
      );
      let { role, roleName } = env;
      if (named) {
        roleName = named[1] as string;
        role = this.colour(
          ['none', 'unknown', 'ghost'].includes(roleName) ? 'muted' : roleName,
          dim,
        );
      }
      if (has('ls-edge--ghost')) role = this.colour('muted', dim);
      const inner: Env = {
        role,
        roleName,
        dim,
        parent: cls,
        mark: node.children.some((c) => attr(c, 'class') === 'ls-row__mark'),
      };
      let names = 0;
      const children: Item[] = [];
      for (const child of node.children) {
        if (child.tag === 'defs') continue;
        // `.ls-node__name + .ls-node__name`: the job is the second name text.
        const name = attr(child, 'class')?.startsWith('ls-node__name');
        children.push(this.#item(child, name && names++ ? { ...inner, parent: 'job' } : inner));
      }
      const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
      // The packets of a layer leave their first places, so the box of a layer says nothing.
      if (node.tag === 'svg' || has('ls-layer')) join(box, [-1e5, -1e5, 1e5, 1e5]);
      else for (const c of children) join(box, c.box);
      return { ...base, kind: 'group', children, box: place(box, at) };
    }
    const look = this.#look(cls, has, { ...env, dim });
    const paint = {
      fill: look.fill ?? null,
      stroke: look.stroke ?? null,
      width: look.width ?? 1,
      dash: look.dash ?? NONE,
      round: look.round ?? false,
      fixed: look.fixed ?? false,
      baseAlpha: look.alpha ?? 1,
    };
    // Half of the widest stroke at the least scale.
    const pad = 6;
    if (node.tag === 'text') {
      const upper = cls === 'ls-zone__label';
      const text = upper ? (node.text ?? '').toUpperCase() : (node.text ?? '');
      const ctx = this.#ctx;
      const font = look.font ?? '';
      const spacing = `${String(look.spacing ?? 0)}px`;
      ctx.font = font;
      ctx.letterSpacing = spacing;
      const natural = ctx.measureText(text).width;
      const fixed = attr(node, 'textLength');
      const width = fixed === undefined ? natural : Number(fixed);
      const all = attr(node, 'lengthAdjust') === 'spacingAndGlyphs';
      const anchor = attr(node, 'text-anchor') ?? look.anchor;
      const x = n('x') - (anchor === 'end' ? width : anchor === 'middle' ? width / 2 : 0);
      const y = n('y');
      const count = Array.from(text).length || 1;
      return {
        ...base,
        ...paint,
        kind: 'text',
        text,
        font,
        spacing: all ? spacing : `${String((look.spacing ?? 0) + (width - natural) / count)}px`,
        squeeze: all && natural > 0 ? width / natural : 1,
        x,
        y,
        box: place([x - 1, y - 14, x + width + 1, y + 6], at),
      };
    }
    if (node.tag === 'use') {
      const icon = this.#icon(attr(node, 'href') ?? '');
      const k = n('width') / (icon?.box ?? 24);
      const [sx, sy, tx, ty] = at ?? [1, 1, 0, 0];
      const x = n('x');
      const y = n('y');
      return {
        ...base,
        ...paint,
        kind: 'icon',
        path: icon?.path ?? null,
        width: icon?.width ?? 1,
        round: true,
        at: [sx * k, sy * k, tx + sx * x, ty + sy * y],
        box: place([x - 1, y - 1, x + n('width') + 1, y + n('height') + 1], at),
      };
    }
    const path = new Path2D(node.tag === 'path' ? attr(node, 'd') : undefined);
    let box: Bounds;
    let kind: Item['kind'] = 'path';
    if (node.tag === 'path') box = pathBox(attr(node, 'd') ?? '');
    else if (node.tag === 'line') {
      path.moveTo(n('x1'), n('y1'));
      path.lineTo(n('x2'), n('y2'));
      box = [n('x1'), n('y1'), n('x2'), n('y2')];
      kind = 'line';
    } else {
      const latency = cls === 'ls-latency__box';
      const y = latency ? -10 : n('y');
      const height = latency ? 20 : n('height');
      const rx = Math.min(look.rx ?? n('rx'), n('width') / 2, height / 2);
      path.roundRect(n('x'), y, n('width'), height, rx);
      box = [n('x'), y, n('x') + n('width'), y + height];
      kind = 'rect';
      const pattern = /key-(\d)(-dim)?\)$/.exec(attr(node, 'fill') ?? '');
      if (pattern) {
        // MON-5: the 4 px tiles of a key pattern, cut to the swatch when it is drawn.
        const tiles = new Path2D();
        const tile = new Path2D(PATTERNS[Number(pattern[1])]);
        for (let i = Math.floor(box[0] / 4); i < box[2] / 4; i++)
          for (let j = Math.floor(box[1] / 4); j < box[3] / 4; j++)
            tiles.addPath(tile, { e: i * 4, f: j * 4 });
        const colour = this.colour(pattern[2] ? 'dim' : 'ink', dim);
        const child: Item = {
          ...base,
          kind: 'path',
          id: undefined,
          at: null,
          path: tiles,
          stroke: colour,
          box,
        };
        return { ...base, ...paint, kind: 'swatch', path, children: [child], box: place(box, at) };
      }
    }
    return {
      ...base,
      ...paint,
      kind,
      path,
      box: place([box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad], at),
      hidden: cls === 'ls-edge__chevrons' && !this.chevrons,
    };
  }

  /** The look of one class name: player.css and accents.css, rule by rule. */
  #look(cls: string, has: (name: string) => boolean, env: Env): Look {
    const c = (name: string): string => this.colour(name, env.dim);
    const { parent, roleName, mark } = env;
    const role = env.role ?? c('ink');
    const within = (name: string): boolean => ` ${parent} `.includes(` ${name} `);
    const mono = `400 12px ${this.theme.mono}`;
    const outline =
      roleName === 'failed'
        ? { dash: BROKEN }
        : roleName === 'waiting'
          ? { dash: DOTTED, round: true }
          : roleName === 'unknown'
            ? { dash: UNKNOWN }
            : {};
    /** The colour of the text and the glyph of a packet. */
    const label = (): string =>
      within('ls-packet--ghost')
        ? c('muted')
        : roleName === 'failed' || roleName === 'waiting'
          ? c(roleName)
          : c('on-state');
    switch (cls.split(' ')[0]) {
      case 'ls-zone__band':
        return { fill: c('band'), alpha: 0.55 };
      case 'ls-zone__rule':
        return { stroke: c('zone-rule'), dash: [2, 4], fixed: true };
      case 'ls-zone__label':
        return { fill: c('muted'), font: mono, spacing: 0.96, anchor: 'end' };
      case 'ls-node__plate':
        return {
          fill: within('ls-lit') ? c('ink') : within('ls-dim') ? null : c('rule'),
          rx: 10,
        };
      case 'ls-node__box':
        return {
          fill: c('card'),
          stroke: c('ink'),
          width: env.dim || roleName === 'compensating' ? 1 : 1.5,
          rx: 10,
          fixed: true,
          ...outline,
        };
      case 'ls-node__inner':
        return { stroke: c('ink'), rx: 5, fixed: true };
      case 'ls-node__tile':
        return { fill: has('ls-node__tile--logo') ? c('logo-tile') : c('ink'), rx: 7 };
      case 'ls-node__name': {
        const size = has('ls-node__name--compact') ? 12 : 14;
        return parent === 'job'
          ? { fill: c('muted'), font: `400 ${String(size)}px ${this.theme.sans}` }
          : { fill: c('ink'), font: `600 ${String(size)}px ${this.theme.sans}` };
      }
      case 'ls-node__hidden':
      case 'ls-chip__ref':
        return { fill: c('muted'), font: mono };
      case 'ls-node__rule':
      case 'ls-taccount__rule':
        return { stroke: c('ink') };
      case 'ls-icon':
        return { stroke: c('card') };
      case 'ls-glyph':
        if (has('ls-packet__glyph')) return { stroke: label() };
        return {
          stroke: within('ls-edge__badge') || within('ls-tag--back') ? role : c('ink'),
        };
      case 'ls-chip__box':
        return {
          fill: roleName === 'committed' ? role : c('card'),
          stroke: roleName === 'none' ? c('ink') : role,
          rx: 5,
          ...outline,
        };
      case 'ls-chip__inner':
        return { stroke: role, rx: 2 };
      case 'ls-chip__glyph':
        return { stroke: roleName === 'committed' ? c('on-state') : role };
      case 'ls-chip__word':
        return {
          fill: roleName === 'committed' ? c('on-state') : c('ink'),
          font: mono,
          spacing: 0.48,
        };
      case 'ls-table__head':
        return {
          fill: c('muted'),
          font: mono,
          spacing: has('ls-table__head--side') ? 0 : 0.96,
        };
      case 'ls-table__cell':
        return {
          fill: has('ls-failed')
            ? c('failed')
            : within('ls-row--struck') && !mark
              ? c('muted')
              : c('ink'),
          font: mono,
        };
      case 'ls-table__rule':
        return { stroke: c('rule') };
      case 'ls-table__glyph':
        return {
          stroke: within('ls-failed')
            ? c('failed')
            : has('ls-table__glyph--unknown')
              ? c('muted')
              : mark
                ? c('ink')
                : role,
        };
      case 'ls-row__strike':
        return { stroke: mark ? c('ink') : c('muted') };
      case 'ls-row__mark':
        return { fill: c('mark'), rx: 5 };
      case 'ls-edge__bed':
        return { stroke: c('rule'), width: 7, round: true, fixed: true };
      case 'ls-edge__line':
      case 'ls-edge__lit': {
        const lit = cls === 'ls-edge__lit';
        const double = within('ls-edge--replication');
        return {
          stroke: lit ? role : c('muted'),
          width: lit ? (double ? 6 : 3) : double ? 5 : 1.5,
          dash: within('ls-edge--async') ? [6, 4] : NONE,
          fixed: true,
        };
      }
      case 'ls-edge__gap':
        return { stroke: c('rule'), width: 3, fixed: true };
      case 'ls-edge__arrow':
        return { fill: has('ls-edge__arrow--lit') ? role : c('muted') };
      case 'ls-edge__chevrons':
        return { stroke: role, width: 1.5 };
      case 'ls-packet__shape': {
        if (within('ls-packet--ghost'))
          return { fill: c('card'), stroke: c('ghost'), width: 1.5, dash: [4, 4] };
        const open = roleName === 'failed' || roleName === 'waiting';
        return {
          fill: open ? c('card') : role,
          stroke: role,
          width: 1.5,
          ...(open ? outline : {}),
        };
      }
      case 'ls-packet__label':
        return { fill: label(), font: mono, spacing: 0.48, anchor: 'middle' };
      case 'ls-tag__box':
        return {
          fill: c('card'),
          stroke: within('ls-tag--back') ? role : c('ink'),
          rx: 5,
          ...(within('ls-tag--fault') ? { dash: BROKEN } : {}),
        };
      case 'ls-tag__text':
      case 'ls-amount':
        return { fill: c('ink'), font: mono, spacing: within('ls-tag--fault') ? 0.48 : 0 };
      case 'ls-tag__swatch':
        return { stroke: c('ink') };
      case 'ls-stamp__ring':
        return { fill: c('card'), stroke: c('ink') };
      case 'ls-stamp__text':
        return { fill: c('ink'), font: mono, anchor: 'middle' };
      case 'ls-latency__box':
        return {
          fill: c('card'),
          stroke: role,
          rx: 5,
          ...(roleName === 'failed' ? { dash: BROKEN } : {}),
        };
      case 'ls-latency__text':
        return { fill: role, font: mono };
      default:
        return {};
    }
  }
}

/** `translate(x y) scale(k)`, `scale(x y)`: the only transforms of a scene. */
function matrix(text: string | undefined): [number, number, number, number] | null {
  if (text === undefined) return null;
  const move = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(text);
  const scale = /scale\(([-\d.]+)(?:[ ,]+([-\d.]+))?\)/.exec(text);
  const kx = Number(scale?.[1] ?? 1);
  return [kx, Number(scale?.[2] ?? kx), Number(move?.[1] ?? 0), Number(move?.[2] ?? 0)];
}

export function join(into: Bounds, b: Bounds): void {
  if (b[0] < into[0]) into[0] = b[0];
  if (b[1] < into[1]) into[1] = b[1];
  if (b[2] > into[2]) into[2] = b[2];
  if (b[3] > into[3]) into[3] = b[3];
}

export function place(b: Bounds, at: Item['at']): Bounds {
  if (!at) return b;
  const [kx, ky, x, y] = at;
  const x1 = b[0] * kx + x;
  const x2 = b[2] * kx + x;
  const y1 = b[1] * ky + y;
  const y2 = b[3] * ky + y;
  return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
}

/** A box around a path of the scene: M, L, H, V, A, Q and Z, absolute. Control points count. */
function pathBox(d: string): Bounds {
  const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  let x = 0;
  let y = 0;
  for (const [, op = '', rest = ''] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (op === 'H') x = v[0] ?? x;
    else if (op === 'V') y = v[0] ?? y;
    else
      for (let i = op === 'A' ? 5 : 0; i + 1 < v.length; i += 2) {
        x = v[i] as number;
        y = v[i + 1] as number;
        join(box, [x, y, x, y]);
      }
    // An arc goes past its ends by its radius at most.
    const r = op === 'A' ? (v[0] ?? 0) : 0;
    if (op !== 'Z') join(box, [x - r, y, x + r, y]);
  }
  return box;
}

/** Draws items in the part of the scene that changed. */
export class Painter {
  readonly #ctx: CanvasRenderingContext2D;
  /** CSS px for each scene px: a fixed stroke is this much thinner in scene px. */
  scale = 1;
  /** Scene px for each px of a sprite. */
  sprite = 1;
  dashColour = '';
  constructor(ctx: CanvasRenderingContext2D) {
    this.#ctx = ctx;
  }

  draw(item: Item, clip: Bounds | null, alpha: number): void {
    if (item.hidden || item.alpha === 0) return;
    // A moving item is drawn at its own place, so its box does not say where it is.
    const b = item.box;
    if (
      clip &&
      !item.move &&
      (b[0] > clip[2] || b[2] < clip[0] || b[1] > clip[3] || b[3] < clip[1])
    )
      return;
    const ctx = this.#ctx;
    const a = alpha * item.alpha * item.baseAlpha;
    const { at, move } = item;
    if (item.kind === 'group') {
      const placed = at !== null || move !== null;
      if (placed) {
        ctx.save();
        // As in CSS, the motion takes the place of the attribute.
        if (move) ctx.transform(move[2], 0, 0, move[2], move[0], move[1]);
        else if (at) ctx.transform(at[0], 0, 0, at[1], at[2], at[3]);
      }
      const inner = placed ? null : clip;
      for (const child of item.children) this.draw(child, inner, a);
      if (placed) ctx.restore();
      return;
    }
    ctx.globalAlpha = a;
    if (at) {
      ctx.save();
      ctx.transform(at[0], 0, 0, at[1], at[2], at[3]);
    }
    if (item.kind === 'text') this.#text(item);
    else if (item.fills) this.#lit(item, item.fills);
    else this.#shape(item, item.stroke);
    if (at) ctx.restore();
  }

  #text(item: Item): void {
    const ctx = this.#ctx;
    if (item.fill === null) return;
    ctx.fillStyle = item.fill;
    ctx.font = item.font;
    ctx.letterSpacing = item.spacing;
    if (Math.abs(item.squeeze - 1) < 0.002) ctx.fillText(item.text, item.x, item.y);
    else {
      ctx.save();
      ctx.transform(item.squeeze, 0, 0, 1, item.x, item.y);
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    }
  }

  #shape(item: Item, stroke: string | null): void {
    const ctx = this.#ctx;
    const path = item.path;
    if (!path) return;
    if (item.fill !== null) {
      ctx.fillStyle = item.muted ?? item.fill;
      ctx.fill(path);
    }
    if (item.kind === 'swatch') {
      ctx.save();
      ctx.clip(path);
      for (const child of item.children) this.#shape(child, child.stroke);
      ctx.restore();
    }
    if (stroke === null) return;
    const k = item.fixed ? 1 / this.scale : 1;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = item.width * k;
    ctx.lineCap = item.round ? 'round' : 'butt';
    ctx.lineJoin = item.kind === 'icon' ? 'round' : 'miter';
    if (item.dash.length > 0) {
      ctx.setLineDash(k === 1 ? (item.dash as number[]) : item.dash.map((d) => d * k));
      ctx.stroke(path);
      ctx.setLineDash(NONE as number[]);
    } else ctx.stroke(path);
  }

  /** NEP-22, NEP-22a: the part of the lit line that is full, and the flow dashes on it. */
  #lit(item: Item, fills: readonly Fill[]): void {
    const ctx = this.#ctx;
    ctx.save();
    ctx.beginPath();
    let stroke = item.stroke;
    for (const f of fills) {
      if (f.to <= 0) continue;
      stroke = f.stroke ?? stroke;
      let passed = 0;
      for (let i = 1; i < f.points.length; i++) {
        const a = f.points[i - 1] as Fill['points'][0];
        const b = f.points[i] as Fill['points'][0];
        const size = Math.abs(b.x - a.x + b.y - a.y);
        const part = Math.min(1, (f.to - passed) / size);
        passed += size;
        if (part <= 0) break;
        const x = a.x + (b.x - a.x) * part;
        const y = a.y + (b.y - a.y) * part;
        if (a.y === b.y) ctx.rect(Math.min(a.x, x), a.y - 6, Math.abs(x - a.x), 12);
        else ctx.rect(a.x - 6, Math.min(a.y, y), 12, Math.abs(y - a.y));
      }
    }
    ctx.clip();
    this.#shape(item, stroke);
    for (const f of fills) {
      if (f.dash < 0) continue;
      ctx.strokeStyle = this.dashColour;
      ctx.lineCap = 'butt';
      ctx.lineWidth = 1.5 * this.sprite;
      ctx.setLineDash([5 * this.sprite, 11 * this.sprite]);
      ctx.lineDashOffset = -f.dash * this.sprite;
      for (let i = 1; i < f.points.length; i++) {
        const a = f.points[i - 1] as Fill['points'][0];
        const b = f.points[i] as Fill['points'][0];
        if (Math.abs(b.x - a.x + b.y - a.y) < f.least) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.setLineDash(NONE as number[]);
      ctx.lineDashOffset = 0;
    }
    ctx.restore();
  }
}
