// Build the compiler's prose structure as DOM nodes. Text goes in with `textContent`; nothing
// is parsed, and no HTML sink is used. A link keeps its destination only when it is a web,
// mail or relative address; anything else (a `javascript:` or `data:` address) shows as text.
import type { Block } from '../generated/guide-v1.ts';
import { CURRENCY_EXPONENT } from '../money.ts';

type Inline = Extract<Block, { kind: 'paragraph' }>['children'][number];

const SAFE_HREF = /^(https?:|mailto:|#|\/(?!\/)|\.{1,2}\/)/i;

/** The destination of a link when it is safe to follow, else null. */
export function safeHref(href: string): string | null {
  const trimmed = href.trim();
  // A control character or a space inside the address is how a scheme is disguised.
  for (const ch of trimmed) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f) return null;
  }
  return SAFE_HREF.test(trimmed) ? trimmed : null;
}

/** An amount as the site formats it (TYP-10), or a key tag: `k:` and four characters. */
const FACT = /[+\u2212]?\d[\d\u202f]*(?:\.\d+)?[ \u00a0]([A-Z]{3})\b|\bk:\w{4}\b/g;

/**
 * TYP-16: the amounts and keys of the text are marked facts. The words stay as they are; only a
 * code of the currency table counts, so "3 API calls" is not an amount.
 */
function appendText(doc: Document, parent: Element, text: string): void {
  let from = 0;
  for (const m of text.matchAll(FACT)) {
    if (m[1] !== undefined && !Object.hasOwn(CURRENCY_EXPONENT, m[1])) continue;
    if (m.index > from) parent.appendChild(doc.createTextNode(text.slice(from, m.index)));
    const fact = doc.createElement('span');
    fact.setAttribute('class', 'ls-fact');
    fact.textContent = m[0];
    parent.appendChild(fact);
    from = m.index + m[0].length;
  }
  if (from < text.length || from === 0) parent.appendChild(doc.createTextNode(text.slice(from)));
}

function inlines(doc: Document, parent: Element, nodes: readonly Inline[], depth: number): void {
  if (depth > 8) return;
  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        appendText(doc, parent, node.text);
        break;
      case 'emphasis':
      case 'strong': {
        const el = doc.createElement(node.kind === 'emphasis' ? 'em' : 'strong');
        inlines(doc, el, node.children, depth + 1);
        parent.appendChild(el);
        break;
      }
      case 'code': {
        const el = doc.createElement('code');
        el.textContent = node.text;
        parent.appendChild(el);
        break;
      }
      case 'link': {
        const href = safeHref(node.href);
        const el = doc.createElement(href === null ? 'span' : 'a');
        if (href !== null) {
          el.setAttribute('href', href);
          el.setAttribute('rel', 'noopener noreferrer');
        }
        inlines(doc, el, node.children, depth + 1);
        parent.appendChild(el);
        break;
      }
    }
  }
}

/** Append the blocks to `parent`. Heading levels start at 4, below the card title (h3). */
export function renderBlocks(
  doc: Document,
  parent: Element,
  blocks: readonly Block[],
  depth = 0,
): void {
  if (depth > 6) return;
  for (const block of blocks) {
    switch (block.kind) {
      case 'paragraph': {
        const p = doc.createElement('p');
        inlines(doc, p, block.children, 0);
        parent.appendChild(p);
        break;
      }
      case 'heading': {
        const h = doc.createElement(`h${String(Math.min(6, Math.max(4, block.level + 3)))}`);
        inlines(doc, h, block.children, 0);
        parent.appendChild(h);
        break;
      }
      case 'list': {
        const list = doc.createElement(block.ordered ? 'ol' : 'ul');
        if (block.ordered && block.start !== undefined && block.start !== 1) {
          list.setAttribute('start', String(block.start));
        }
        for (const item of block.items) {
          const li = doc.createElement('li');
          renderBlocks(doc, li, item, depth + 1);
          list.appendChild(li);
        }
        parent.appendChild(list);
        break;
      }
      case 'code-block': {
        const pre = doc.createElement('pre');
        const code = doc.createElement('code');
        code.textContent = block.text;
        pre.appendChild(code);
        parent.appendChild(pre);
        break;
      }
      case 'table': {
        const table = doc.createElement('table');
        const head = doc.createElement('tr');
        for (const cell of block.head) {
          const th = doc.createElement('th');
          th.setAttribute('scope', 'col');
          inlines(doc, th, cell, 0);
          head.appendChild(th);
        }
        table.appendChild(head);
        for (const row of block.rows) {
          const tr = doc.createElement('tr');
          for (const cell of row) {
            const td = doc.createElement('td');
            inlines(doc, td, cell, 0);
            tr.appendChild(td);
          }
          table.appendChild(tr);
        }
        parent.appendChild(table);
        break;
      }
    }
  }
}
