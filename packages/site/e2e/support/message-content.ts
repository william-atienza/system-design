// Puts the message content of a contract example into the traces of a lesson page (P1-284). The
// tests of the marks use it, so a change of a lesson does not change them. The messages are those of
// docs/contracts/examples/message-content.json: a request, the request that the gateway makes from
// it, the two replies, and the same four of the second attempt. The messages with core banking get
// no content, so a page has the two kinds of message.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

interface Payload {
  msg: string;
  key?: string;
  made_from?: string;
  reply_to?: string;
  content?: { headers?: Record<string, unknown>; body?: Record<string, unknown> };
}
interface Trace {
  schema_version: string;
  events: { kind: string; edge?: string; payload: Payload }[];
}

const example = JSON.parse(
  readFileSync(
    new URL('../../../../docs/contracts/examples/message-content.json', import.meta.url),
    'utf8',
  ),
) as Trace;
const of = (msg: string): Payload['content'] =>
  example.events.find((e) => e.kind === 'send' && e.payload.msg === msg)?.payload.content;

/** For each edge of A1 and B1: the messages of the two attempts in the example. */
const EDGES: Readonly<Record<string, readonly [string, string]>> = {
  'app-to-gateway': ['m1', 'm5'],
  'gateway-to-payments': ['m2', 'm6'],
  'payments-to-gateway': ['m3', 'm7'],
  'gateway-to-app': ['m4', 'm8'],
};

function fill(trace: Trace, change: (payload: Payload) => void): Trace {
  const last: Record<string, string> = {};
  const seen: Record<string, number> = {};
  for (const { kind, edge = '', payload } of trace.events) {
    if (kind !== 'send') continue;
    delete payload.content;
    delete payload.made_from;
    delete payload.reply_to;
    const from = {
      'gateway-to-payments': 'app-to-gateway',
      'gateway-to-app': 'payments-to-gateway',
    }[edge];
    const to = {
      'payments-to-gateway': 'gateway-to-payments',
      'gateway-to-app': 'app-to-gateway',
    }[edge];
    const n = (seen[edge] = (seen[edge] ?? 0) + 1);
    last[edge] = payload.msg;
    const name = EDGES[edge]?.[n > 1 ? 1 : 0];
    if (name === undefined) continue;
    if (from !== undefined) payload.made_from = last[from] ?? '';
    if (to !== undefined) payload.reply_to = last[to] ?? '';
    const content = structuredClone(of(name));
    // The key of the content is the key of the message (ADR-016, decision 14).
    if (content?.headers && 'Idempotency-Key' in content.headers) {
      if (payload.key === undefined) delete content.headers['Idempotency-Key'];
      else content.headers['Idempotency-Key'] = payload.key;
    }
    if (content) payload.content = content;
    change(payload);
  }
  return { ...trace, schema_version: '1.3' };
}

const decode = (text: string): string =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#34;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const encode = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

/** Serve the lesson page at `path` with content in its traces. `change` can then edit a message. */
export async function withContent(
  page: Page,
  path: string,
  change: (payload: Payload) => void = () => undefined,
): Promise<void> {
  await page.route(`**${path}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace(/ data-trace="([^"]*)"/, (_, text: string) => {
        const trace = JSON.parse(decode(text)) as Trace;
        return ` data-trace="${encode(JSON.stringify(fill(trace, change)))}"`;
      })
      .replace(/ data-scenarios="([^"]*)"/, (_, text: string) => {
        const traces = JSON.parse(decode(text)) as Trace[];
        return ` data-scenarios="${encode(JSON.stringify(traces.map((t) => fill(t, change))))}"`;
      });
    await route.fulfill({ response, body });
  });
}
