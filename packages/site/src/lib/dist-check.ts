// Checks on the built site (P0-30 acceptance, ready for the meta CSP of P0-51). scripts/check-dist.ts
// runs them after every `astro build`, so a page or stylesheet that breaks a rule fails
// `pnpm --filter site build`.
//
// Pages are parsed with parse5, the WHATWG HTML parsing algorithm a browser uses, so quoting,
// solidus and entity tricks parse here exactly as they would there. Elements and attributes are
// checked against allow-lists; every URL is resolved with the WHATWG URL parser against the page's
// own URL. Stylesheets are parsed with lightningcss, which reports every @import and url().
import { html, parse, parseFragment, type DefaultTreeAdapterTypes } from 'parse5';
import { transform } from 'lightningcss';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

/**
 * Problems with the raw bytes of a file in dist/ (#88). Chrome honours a UTF-16 byte-order mark and
 * sniffs the encoding of some files, so a file decoded as UTF-8 here could be read as UTF-16
 * there and run a script the checks never saw. Refuses a UTF-16 or UTF-32 BOM, any NUL byte and
 * any byte sequence that is not valid UTF-8. A UTF-8 BOM is allowed.
 */
export function checkBytes(bytes: Uint8Array): string[] {
  const [a, b, c, d] = bytes;
  const problems: string[] = [];
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) {
    problems.push('starts with a UTF-16 byte-order mark');
  }
  if (
    (a === 0xff && b === 0xfe && c === 0 && d === 0) ||
    (a === 0 && b === 0 && c === 0xfe && d === 0xff)
  ) {
    problems.push('starts with a UTF-32 byte-order mark');
  }
  if (bytes.includes(0)) problems.push('contains a NUL byte');
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    problems.push('is not valid UTF-8');
  }
  return problems;
}

const TEXT_EXTENSIONS = new Set([
  'html', 'css', 'svg', 'js', 'mjs', 'json', 'txt', 'webmanifest',
]); // prettier-ignore
const TEXT_NAMES = new Set(['_headers']);
/** Binary kinds dist/ may hold, each with the magic bytes its file must start with. */
const BINARY_MAGIC: Readonly<Record<string, readonly number[]>> = {
  woff2: [0x77, 0x4f, 0x46, 0x32],
  wasm: [0x00, 0x61, 0x73, 0x6d],
  png: [0x89, 0x50, 0x4e, 0x47],
  ico: [0x00, 0x00, 0x01, 0x00],
};

/**
 * Problems with one file of dist/ judged by its bytes and name: text kinds must be plain UTF-8
 * (checkBytes), binary kinds must start with their magic bytes, and any other kind fails, so a
 * new file type is a reviewed decision. `path` is the path in dist/.
 */
export function checkFile(path: string, bytes: Uint8Array): string[] {
  const name = path.split('/').pop() ?? path;
  const extension = name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '';
  if (TEXT_EXTENSIONS.has(extension) || TEXT_NAMES.has(name)) return checkBytes(bytes);
  const magic = BINARY_MAGIC[extension];
  if (magic === undefined)
    return [`has the file kind "${extension}", which check-dist does not allow`];
  return magic.every((b, i) => bytes[i] === b) ? [] : [`is not a valid .${extension} file`];
}

/** The path of a URL path inside the base path, or null when it lies outside it (#87). */
export function stripBase(path: string, base: string): string | null {
  const prefix = base.replace(/\/+$/, '');
  if (prefix === '') return path;
  if (path === prefix) return '/';
  return path.startsWith(`${prefix}/`) ? path.slice(prefix.length) : null;
}

/** A stand-in origin for the site: every same-origin URL resolves to it. */
export const SITE_ORIGIN = 'https://site.invalid';

/** The repository's security policy, linked from every page's footer (P0-47). */
export const SECURITY_LINK =
  'https://github.com/william-atienza/system-design/blob/main/SECURITY.md';

/** What every page must carry, by owner decision 8, ADR-006 rule 4 and P0-47. */
export interface PageRequirements {
  readonly disclaimer: string;
  readonly trademark: string;
}

// Elements the shell emits. Anything else (style, base, iframe, object, embed, template, image,
// use, video, ...) fails. A later task that needs another element adds it here, under review.
const ELEMENTS = new Set([
  'html', 'head', 'body', 'meta', 'title', 'link', 'script',
  'header', 'nav', 'main', 'footer', 'section', 'article', 'aside', 'div', 'span', 'p',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'button', 'ul', 'ol', 'li', 'figure', 'figcaption',
  'strong', 'em', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  // The cloud table (ADR-017, P1-306): its hidden name and the check date of a source.
  'caption', 'time',
  'form', 'fieldset', 'legend', 'label', 'input',
  // `g` groups the parts of a lesson preview (P1-139, HOME-9), so one class moves them together.
  'svg', 'g', 'path', 'rect',
  // The native disclosure of the decide card (P1-27, LSN-15). Neither element loads a URL or runs code.
  'details', 'summary',
  'sd-player',
]); // prettier-ignore

// Attributes the shell emits, besides aria-* and data-*. style, srcdoc, on* and the other
// URL-bearing attributes (poster, srcset, action, xlink:href, ...) fail.
const ATTRIBUTES = new Set([
  'lang', 'dir', 'charset', 'name', 'content', 'http-equiv', 'rel', 'href', 'src', 'type',
  'class', 'id', 'tabindex', 'hidden', 'role', 'value', 'start', 'scope', 'lesson',
  'viewBox', 'width', 'height', 'x', 'y', 'rx', 'd', 'focusable', 'integrity', 'sizes',
  'card', 'controls', 'a11y', 'motion', 'invariants',
  // The cloud table (P1-306).
  'colspan', 'datetime',
  // The seed control (P1-23): a labelled text field and disabled buttons. None carries a URL.
  'for', 'disabled', 'inputmode', 'autocomplete', 'spellcheck', 'maxlength',
]); // prettier-ignore

// Attributes whose value is a URL. Only href and src are allowed today; the rest are listed so the
// URL rules still hold if one is ever allowed.
const URL_ATTRIBUTES = new Set([
  'href', 'xlink:href', 'src', 'poster', 'data', 'action', 'formaction', 'background', 'cite',
  'ping', 'manifest', 'icon', 'longdesc', 'lowsrc', 'dynsrc', 'codebase', 'archive', 'srcset',
  'imagesrcset',
]); // prettier-ignore

const LINK_RELS = new Set([
  'stylesheet', 'icon', 'apple-touch-icon', 'manifest', 'canonical', 'modulepreload', 'preload',
]); // prettier-ignore
const NAVIGATION_PROTOCOLS = new Set(['https:', 'http:', 'mailto:']);

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name && a.prefix === undefined)?.value;
}

function isElement(node: Node): node is Element {
  return 'tagName' in node;
}

function childrenOf(node: Node): readonly Node[] {
  return 'childNodes' in node ? node.childNodes : [];
}

function collect(node: Node, out: Element[]): Element[] {
  if (isElement(node)) out.push(node);
  for (const child of childrenOf(node)) collect(child, out);
  return out;
}

/** The text of a node: its text nodes only. Comments are never text. */
function textOf(node: Node): string {
  if (node.nodeName === '#text' && 'value' in node) return node.value;
  return childrenOf(node).map(textOf).join('');
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Resolves a URL the way a browser does; null when it does not parse. */
function resolve(value: string, base: string): URL | null {
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

/** A problem with a URL the page loads (script, stylesheet, image, icon, refresh target). */
function loadProblem(value: string, base: string): string | null {
  const url = resolve(value, base);
  if (url === null) return `has an unparsable URL ${JSON.stringify(value)}`;
  if (url.protocol !== 'https:' || url.origin !== SITE_ORIGIN) {
    return `loads ${JSON.stringify(value)}, which is not on this site`;
  }
  return null;
}

/** A problem with a link the reader follows (a or area href). Off-site https links are fine. */
function navigationProblem(value: string, base: string): string | null {
  const url = resolve(value, base);
  if (url === null) return `has an unparsable link ${JSON.stringify(value)}`;
  if (!NAVIGATION_PROTOCOLS.has(url.protocol)) return `links to a ${url.protocol} URL`;
  return null;
}

function checkAttributes(el: Element, base: string, problems: string[]): void {
  const tag = el.tagName;
  for (const a of el.attrs) {
    const name = a.prefix ? `${a.prefix}:${a.name}` : a.name;
    if (name === 'style') problems.push(`<${tag}> has a style attribute`);
    else if (name.startsWith('on')) problems.push(`<${tag}> has an event handler ${name}`);
    else if (name === 'srcdoc') problems.push(`<${tag}> has a srcdoc attribute`);
    else if (!ATTRIBUTES.has(name) && !/^(aria|data)-[a-z0-9-]+$/.test(name)) {
      problems.push(`<${tag}> has a ${name} attribute, which is not allowed`);
    }
    if (!URL_ATTRIBUTES.has(name)) continue;
    const values = name.endsWith('srcset')
      ? a.value.split(',').map((c) => c.trim().split(/\s+/)[0] ?? '')
      : [a.value];
    const navigation = (tag === 'a' || tag === 'area') && name === 'href';
    for (const v of values) {
      const p = navigation ? navigationProblem(v, base) : loadProblem(v, base);
      if (p !== null) problems.push(`<${tag}> ${p}`);
    }
  }
}

function checkElement(el: Element, base: string, problems: string[]): void {
  const tag = el.tagName;
  if (!ELEMENTS.has(tag)) problems.push(`has a <${tag}> element, which is not allowed`);
  checkAttributes(el, base, problems);

  if (tag === 'script') {
    if (attr(el, 'src') === undefined) problems.push('has an inline script (no src)');
    if (squash(textOf(el)) !== '') problems.push('has a <script> with inline content');
    const type = attr(el, 'type');
    if (type !== undefined && type !== 'module') problems.push(`has <script type="${type}">`);
  }
  if (tag === 'link') {
    const rel = attr(el, 'rel') ?? '';
    const rels = rel.toLowerCase().split(/\s+/).filter(Boolean);
    if (rels.length === 0 || rels.some((r) => !LINK_RELS.has(r))) {
      problems.push(`has <link rel="${rel}">, which is not allowed`);
    }
  }
  if (tag === 'meta') {
    const equiv = attr(el, 'http-equiv')?.toLowerCase();
    // The CSP meta tag is added by the P0-51 integration; `pnpm csp:check` pins its exact form.
    if (equiv !== undefined && equiv !== 'refresh' && equiv !== 'content-security-policy')
      problems.push(`has <meta http-equiv="${equiv}">`);
    if (equiv === 'refresh') {
      // Fail closed: accept only the exact form the shell emits ("0; url=/en/"). Browsers follow
      // the spec's declarative refresh steps, which accept forms a simpler parser misreads
      // (".5;url=", "0.5.5;url=", quotes cut short or left open), so any other form fails.
      const content = attr(el, 'content') ?? '';
      const m = /^\d+; ?url=([^'"\s;,]+)$/i.exec(content);
      if (m?.[1] === undefined) {
        problems.push(`has a meta refresh in an unrecognised form: ${JSON.stringify(content)}`);
      } else {
        const p = loadProblem(m[1], base);
        if (p !== null) problems.push(`has a meta refresh that ${p}`);
      }
    }
  }
}

/**
 * Every rule a built HTML page breaks, as readable lines. Empty when the page passes.
 * `path` is the page's path in dist/, so relative URLs resolve as the browser would resolve them.
 */
export function checkPage(html: string, required: PageRequirements, path = 'index.html'): string[] {
  const problems: string[] = [];
  const base = `${SITE_ORIGIN}/${path.replace(/^\/+/, '')}`;
  const all = collect(parse(html), []);
  for (const el of all) checkElement(el, base, problems);

  const root = all.find((el) => el.tagName === 'html');
  if (root === undefined || !/^[a-z]{2}(-[A-Z]{2})?$/.test(attr(root, 'lang') ?? '')) {
    problems.push('has no lang on <html>');
  }
  const skip = all.find(
    (el) => el.tagName === 'a' && (attr(el, 'class') ?? '').split(/\s+/).includes('skip-link'),
  );
  if (skip === undefined || attr(skip, 'href') !== '#main') problems.push('has no skip link');
  if (!all.some((el) => el.tagName === 'main' && attr(el, 'id') === 'main')) {
    problems.push('has no <main id="main">');
  }
  // The required items are real elements with real text, never text inside a comment.
  const marked = (name: string): Element[] => all.filter((el) => attr(el, name) !== undefined);
  if (
    !marked('data-disclaimer').some((el) =>
      squash(textOf(el)).includes(squash(required.disclaimer)),
    )
  ) {
    problems.push('does not carry the disclaimer');
  }
  if (!marked('data-trademark').some((el) => squash(textOf(el)) === squash(required.trademark))) {
    problems.push('does not carry the trademark line');
  }
  const security = (el: Element): boolean =>
    el.tagName === 'a' && attr(el, 'href') === SECURITY_LINK && squash(textOf(el)) !== '';
  if (!all.some(security)) problems.push('has no link to SECURITY.md');
  return problems;
}

/**
 * The site paths of every stylesheet a page links (`<link rel="stylesheet">`), resolved against
 * the page's URL, so check-dist can confirm each is a .css file it scanned.
 */
export function linkedStylesheets(html: string, path = 'index.html'): string[] {
  const base = `${SITE_ORIGIN}/${path.replace(/^\/+/, '')}`;
  return collect(parse(html), [])
    .filter(
      (el) =>
        el.tagName === 'link' &&
        (attr(el, 'rel') ?? '').toLowerCase().split(/\s+/).includes('stylesheet'),
    )
    .map((el) => resolve(attr(el, 'href') ?? '', base)?.pathname ?? '(unparsable)');
}

const SVG_ELEMENTS = new Set(['svg', 'title', 'desc', 'g', 'path', 'rect', 'circle', 'line']);
const SVG_ATTRIBUTES = new Set([
  'xmlns', 'viewBox', 'width', 'height', 'x', 'y', 'rx', 'ry', 'cx', 'cy', 'r', 'd',
  'x1', 'y1', 'x2', 'y2', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
]); // prettier-ignore

const TEXT_ELEMENTS = new Set(['title', 'desc']);

/** The one namespace a standalone SVG may declare (#88). */
export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

/**
 * Every rule a standalone SVG in dist/ breaks (any file public/ adds). An SVG opened
 * directly runs its own scripts, so only drawing elements and plain presentation attributes pass:
 * no script, style, foreignObject, href, event handler or url() reference.
 *
 * A browser opens a .svg file with its XML parser, while parse5 follows HTML rules, where <title>
 * and <desc> are integration points whose children (and, for an HTML <title>, raw text) parse
 * differently (N4). The two only agree on plain elements and text, so the file must hold no
 * comment, CDATA section, processing instruction (bar the XML declaration) or DOCTYPE; every
 * element must be in the SVG namespace; and text, with no "<" in it, sits only in title or desc.
 */
export function checkSvg(svg: string): string[] {
  const problems: string[] = [];
  const body = svg.replace(/^\uFEFF?<\?xml\s[^<>?]*\?>/, '');
  if (/<[!?]/.test(body)) {
    problems.push('has a comment, CDATA section, DOCTYPE or processing instruction');
  }
  const fragment = parseFragment(svg.startsWith('<?xml') ? body : svg);
  const roots = childrenOf(fragment).filter(isElement);
  if (roots.length !== 1 || roots[0]?.tagName !== 'svg') {
    problems.push('is not a single <svg> document');
  }
  // Only the <svg> element and whitespace sit at the top level (#88).
  for (const node of childrenOf(fragment)) {
    if (node.nodeName === '#text' && 'value' in node && node.value.trim() !== '') {
      problems.push('has text outside the <svg> element');
    }
  }
  const rootSvg = roots[0];
  if (
    rootSvg?.tagName === 'svg' &&
    rootSvg.attrs.find((a) => a.name === 'xmlns')?.value !== SVG_NAMESPACE
  ) {
    problems.push(`<svg> does not declare xmlns="${SVG_NAMESPACE}" exactly`);
  }
  const all = roots.flatMap((root) => collect(root, []));
  for (const el of all) {
    if (el.namespaceURI !== html.NS.SVG) {
      problems.push(`has a <${el.tagName}> element outside the SVG namespace`);
    }
    if (!SVG_ELEMENTS.has(el.tagName)) {
      problems.push(`has a <${el.tagName}> element, which is not allowed`);
    }
    for (const a of el.attrs) {
      const name = a.prefix ? `${a.prefix}:${a.name}` : a.name;
      if (!SVG_ATTRIBUTES.has(name)) {
        problems.push(`<${el.tagName}> has a ${name} attribute, which is not allowed`);
      } else if (/url\s*\(|\\/i.test(a.value)) {
        problems.push(`<${el.tagName}> ${name} holds a reference`);
      }
    }
    for (const child of childrenOf(el)) {
      if (child.nodeName === '#text' && 'value' in child) {
        if (child.value.includes('<')) problems.push(`<${el.tagName}> has text holding "<"`);
        else if (child.value.trim() !== '' && !TEXT_ELEMENTS.has(el.tagName)) {
          problems.push(`<${el.tagName}> has text, which only title and desc may hold`);
        }
      } else if (!isElement(child)) {
        problems.push(`<${el.tagName}> has a ${child.nodeName} node, which is not allowed`);
      }
    }
    if (TEXT_ELEMENTS.has(el.tagName) && childrenOf(el).some(isElement)) {
      problems.push(`<${el.tagName}> holds an element, which only text may sit in`);
    }
  }
  return problems;
}

/**
 * Every rule a built stylesheet breaks: no @import or @property, every url() on this site (no
 * other origin, no data: URL), no off-site URL in a string of an unparsed value, and no unparsed
 * image-set().
 * A stylesheet that does not parse fails too.
 */
export function checkStylesheet(css: string, path = '_astro/site.css'): string[] {
  const base = `${SITE_ORIGIN}/${path.replace(/^\/+/, '')}`;
  const late: string[] = [];
  let result;
  try {
    result = transform({
      filename: path,
      code: new TextEncoder().encode(css),
      analyzeDependencies: true,
      visitor: {
        // A string in an unparsed value (a custom property, or a declaration holding var()) can
        // reach image-set() at computed-value time, which analyzeDependencies never sees. Any such
        // string that reads as a URL off this site, or as a data: URL, fails.
        Token: {
          string(token) {
            const url = resolve(token.value, base);
            if (url === null || url.protocol !== 'https:' || url.origin !== SITE_ORIGIN) {
              late.push(
                `has a string that reads as an off-site URL: ${JSON.stringify(token.value)}`,
              );
            }
          },
        },
        // @property with syntax '*' keeps its initial-value as a token list that neither
        // analyzeDependencies nor the visitors below inspect, and var() substitutes it at
        // computed-value time (N3). The site registers no property, so @property fails outright.
        Rule(rule) {
          if (rule.type === 'property') late.push('has an @property rule, which is not allowed');
          return undefined;
        },
        // image-set() left unparsed holds a var() or env() whose value is only known at
        // computed-value time. Refuse it rather than guess.
        Function(fn) {
          if (/^(-webkit-)?image-set$/i.test(fn.name)) {
            late.push(`has ${fn.name}() with an unparsed value such as var()`);
          }
        },
      },
    });
  } catch (error) {
    return [`does not parse: ${String(error)}`];
  }
  const problems: string[] = [...late];
  for (const dep of result.dependencies ?? []) {
    if (dep.type === 'import') {
      problems.push(`has @import ${JSON.stringify(dep.url)}`);
    } else if (dep.type === 'url') {
      const p = loadProblem(dep.url, base);
      if (p !== null) problems.push(`url() ${p}`);
    } else {
      problems.push(`has a ${dep.type} dependency, which is not allowed`);
    }
  }
  return problems;
}
