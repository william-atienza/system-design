// The Astro integration of P0-51. After the build it rewrites every page in dist/: the CSP meta
// tag goes in right after the charset, and every script and stylesheet tag gets an `integrity`
// attribute (SRI). Then it writes the portable `_headers` file and the build manifest.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import type { AstroIntegration } from 'astro';
import { headersFile, metaTag, pageTypeOf } from './csp.ts';
import { buildManifest, distPathOf, listFiles, MANIFEST_NAME, sri } from './manifest.ts';

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const SITE_ORIGIN = 'https://site.invalid';

function walk(node: Node, out: Element[]): Element[] {
  if ('tagName' in node) out.push(node);
  if ('childNodes' in node) for (const child of node.childNodes) walk(child, out);
  return out;
}

const attrOf = (el: Element, name: string): string | undefined =>
  el.attrs.find((a) => a.name === name)?.value;

/** Whether a tag carries a resource the browser runs or applies: a script or a stylesheet. */
function needsSri(el: Element): boolean {
  if (el.tagName === 'script') return attrOf(el, 'src') !== undefined;
  if (el.tagName !== 'link') return false;
  const rels = (attrOf(el, 'rel') ?? '').toLowerCase().split(/\s+/);
  return rels.includes('stylesheet') || rels.includes('modulepreload');
}

/**
 * Adds the CSP meta tag and SRI to one page. `page` is its path in dist/; `read` returns the bytes
 * of a dist/ file. Throws when a page has no charset meta or a tag points at a file that is not
 * in dist/, because a page that cannot be made compliant must fail the build.
 */
export function secure(
  html: string,
  page: string,
  base: string,
  read: (distPath: string) => Uint8Array,
): string {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const all = walk(document, []);
  const charset = all.find((el) => el.tagName === 'meta' && attrOf(el, 'charset') !== undefined);
  const head = all.find((el) => el.tagName === 'head');
  const end = charset?.sourceCodeLocation?.endOffset;
  if (end === undefined || charset?.parentNode !== head) {
    throw new Error(`${page}: no <meta charset> in <head>, so the CSP cannot go after it`);
  }
  const edits: { at: number; text: string }[] = [{ at: end, text: metaTag(pageTypeOf(page)) }];
  for (const el of all.filter(needsSri)) {
    const value = attrOf(el, el.tagName === 'script' ? 'src' : 'href') ?? '';
    const url = new URL(value, `${SITE_ORIGIN}/${page}`);
    const target = url.origin === SITE_ORIGIN ? distPathOf(url.pathname, base) : null;
    if (target === null) throw new Error(`${page}: <${el.tagName}> loads ${value}, off this site`);
    let digest: string;
    try {
      digest = sri(read(target));
    } catch {
      throw new Error(`${page}: <${el.tagName}> loads ${value}, which is not in dist/`);
    }
    const tag = el.sourceCodeLocation?.startTag;
    if (tag === undefined) throw new Error(`${page}: no source location for <${el.tagName}>`);
    const open = html.slice(tag.startOffset, tag.endOffset);
    const at = tag.endOffset - (open.endsWith('/>') ? 2 : 1);
    edits.push({ at, text: ` integrity="${digest}"` });
  }
  let out = html;
  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    out = out.slice(0, edit.at) + edit.text + out.slice(edit.at);
  }
  return out;
}

export default function csp(): AstroIntegration {
  let base = '/';
  return {
    name: 'sda-csp',
    hooks: {
      'astro:config:done': ({ config }) => {
        base = config.base;
      },
      'astro:build:done': ({ dir }) => {
        const dist = fileURLToPath(dir);
        const read = (path: string): Uint8Array => readFileSync(join(dist, path));
        const pages: { url: string; type: ReturnType<typeof pageTypeOf> }[] = [];
        for (const path of listFiles(dist).filter((p) => p.endsWith('.html'))) {
          const html = readFileSync(join(dist, path), 'utf8');
          writeFileSync(join(dist, path), secure(html, path, base, read));
          const dir = path.replace(/index\.html$/, '');
          pages.push({ url: `${base.replace(/\/+$/, '')}/${dir}`, type: pageTypeOf(path) });
        }
        writeFileSync(
          join(dist, '_headers'),
          headersFile(pages, `${base.replace(/\/+$/, '')}/sw.js`),
        );
        writeFileSync(
          join(dist, MANIFEST_NAME),
          `${JSON.stringify(buildManifest(dist), null, 2)}\n`,
        );
      },
    },
  };
}
