// Checks on the built site (P0-30 acceptance, ready for the meta CSP of P0-51). scripts/check-dist.ts
// runs them after every `astro build`, so a page or stylesheet that breaks a rule fails
// `pnpm --filter site build`.
//
// Pages are parsed with parse5, the WHATWG HTML parsing algorithm a browser uses, so quoting,
// solidus and entity tricks parse here exactly as they would there. Elements and attributes are
// checked against allow-lists; every URL is resolved with the WHATWG URL parser against the page's
// own URL. Stylesheets are parsed with lightningcss, which reports every @import and url().
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { transform } from 'lightningcss';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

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
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'ul', 'ol', 'li', 'figure', 'figcaption',
  'strong', 'em', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'form', 'fieldset', 'legend', 'label', 'input',
  'svg', 'path', 'rect',
  'sd-player',
]); // prettier-ignore

// Attributes the shell emits, besides aria-* and data-*. style, srcdoc, on* and the other
// URL-bearing attributes (poster, srcset, action, xlink:href, ...) fail.
const ATTRIBUTES = new Set([
  'lang', 'dir', 'charset', 'name', 'content', 'http-equiv', 'rel', 'href', 'src', 'type',
  'class', 'id', 'tabindex', 'hidden', 'role', 'value', 'start', 'scope', 'lesson',
  'viewBox', 'width', 'height', 'x', 'y', 'rx', 'd', 'focusable',
]); // prettier-ignore

// Attributes whose value is a URL. Only href and src are allowed today; the rest are listed so the
// URL rules still hold if one is ever allowed.
const URL_ATTRIBUTES = new Set([
  'href', 'xlink:href', 'src', 'poster', 'data', 'action', 'formaction', 'background', 'cite',
  'ping', 'manifest', 'icon', 'longdesc', 'lowsrc', 'dynsrc', 'codebase', 'archive', 'srcset',
  'imagesrcset',
]); // prettier-ignore

const LINK_RELS = new Set(['stylesheet', 'icon', 'canonical', 'modulepreload', 'preload']);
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
    const name = a.prefix === undefined ? a.name : `${a.prefix}:${a.name}`;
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
    if (equiv !== undefined && equiv !== 'refresh')
      problems.push(`has <meta http-equiv="${equiv}">`);
    if (equiv === 'refresh') {
      const content = attr(el, 'content') ?? '';
      const m = /^\s*\d+(?:\.\d*)?\s*[;,]?\s*(?:url\s*=\s*)?(.*)$/is.exec(content);
      const target = (m?.[1] ?? '').trim().replace(/^(['"])(.*)\1$/s, '$2');
      const p = target === '' ? null : loadProblem(target, base);
      if (p !== null) problems.push(`has a meta refresh that ${p}`);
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
 * Every rule a built stylesheet breaks: no @import, and every url() on this site (no other
 * origin, no data: URL). A stylesheet that does not parse fails too.
 */
export function checkStylesheet(css: string, path = '_astro/site.css'): string[] {
  const base = `${SITE_ORIGIN}/${path.replace(/^\/+/, '')}`;
  let result;
  try {
    result = transform({
      filename: path,
      code: new TextEncoder().encode(css),
      analyzeDependencies: true,
    });
  } catch (error) {
    return [`does not parse: ${String(error)}`];
  }
  const problems: string[] = [];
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
