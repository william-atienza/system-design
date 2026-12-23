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

/** The end of an amount (a space and a currency code), or a key tag: `k:` and four characters. */
const FACT_END = /[ \u00a0]([A-Z]{3})\b|\bk:\w{4}\b/g;
const DIGIT = /\d/;
const GROUPED = /[\d\u202f]/;

/**
 * Where the amount that ends at `end` starts, as the site formats it (TYP-10): a sign, digits in
 * groups, a fraction. It gives `end` when there is no amount. It reads back from the code and stops
 * at `from`, so it reads each character once, and a long run of digits costs linear time.
 */
function amountStart(text: string, from: number, end: number): number {
  const back = (at: number, set: RegExp): number => {
    let i = at;
    while (i > from && set.test(text.charAt(i - 1))) i -= 1;
    return i;
  };
  let start = back(end, DIGIT);
  if (start < end && start - 1 > from && text.charAt(start - 1) === '.') {
    const whole = back(start - 1, GROUPED);
    if (whole < start - 1) start = whole;
  } else start = back(start, GROUPED);
  while (start < end && !DIGIT.test(text.charAt(start))) start += 1;
  const signed = start < end && start > from && /[+\u2212]/.test(text.charAt(start - 1));
  return signed ? start - 1 : start;
}

/**
 * TYP-16: the amounts and keys of the text are marked facts. The words stay as they are; only a
 * code of the currency table counts, so "3 API calls" is not an amount.
 */
function appendText(doc: Document, parent: Element, text: string): void {
  let from = 0;
  for (const m of text.matchAll(FACT_END)) {
    let start = m.index;
    if (m[1] !== undefined) {
      if (!Object.hasOwn(CURRENCY_EXPONENT, m[1])) continue;
      start = amountStart(text, from, m.index);
      if (start === m.index) continue;
    }
    if (start > from) parent.appendChild(doc.createTextNode(text.slice(from, start)));
    const fact = doc.createElement('span');
    fact.setAttribute('class', 'ls-fact');
    from = m.index + m[0].length;
    fact.textContent = text.slice(start, from);
    parent.appendChild(fact);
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

/**
 * Append the blocks to `parent`. Heading levels start at 4, below the card title (h3). `name` is
 * the accessible name of a table: the title of its step.
 */
export function renderBlocks(
  doc: Document,
  parent: Element,
  blocks: readonly Block[],
  depth = 0,
  name?: string,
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
          renderBlocks(doc, li, item, depth + 1, name);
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
        if (name !== undefined) table.setAttribute('aria-label', name);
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
          for (const [i, cell] of row.entries()) {
            const el = doc.createElement(i === 0 ? 'th' : 'td');
            if (i === 0) el.setAttribute('scope', 'row');
            inlines(doc, el, cell, 0);
            tr.appendChild(el);
          }
          table.appendChild(tr);
        }
        parent.appendChild(table);
        break;
      }
    }
  }
}
