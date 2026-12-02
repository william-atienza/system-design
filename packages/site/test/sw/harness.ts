// A fake service-worker global scope for the worker tests (P0-33). It runs the real dist text of
// sw.ts (types stripped, CONFIG filled in by the build step) in a vm context, with a Map-backed
// Cache API and a scripted fetch, and fires install, activate, fetch and message events by hand.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { workerSource } from '../../src/sw/integration.ts';

export const ORIGIN = 'https://site.test';

interface FakeResponse {
  readonly status: number;
  clone(): FakeResponse;
  [key: string]: unknown;
}

/** A same-origin 200 response of type "basic" (Node's Response has type "default"). */
export function basic(body: string, type = 'text/html', status = 200): Response {
  const response = new Response(body, { status, headers: { 'content-type': type } });
  Object.defineProperty(response, 'type', { value: 'basic' });
  return response;
}

export function opaque(): Response {
  const response = new Response('', { status: 200 });
  Object.defineProperty(response, 'type', { value: 'opaque' });
  return response;
}

export interface FakeRequest {
  url: string;
  method: string;
  mode: string;
  cache?: string;
}

export function req(path: string, mode = 'cors', method = 'GET'): FakeRequest {
  return { url: new URL(path, ORIGIN).href, method, mode };
}

type Handler = (url: string, init?: { cache?: string }) => Response | Promise<Response>;

export interface Harness {
  readonly store: Map<string, Map<string, Response>>;
  readonly fetched: { url: string; cache: string | undefined }[];
  readonly calls: string[];
  readonly clientMessages: unknown[];
  handler: Handler;
  fire(type: string, event: Record<string, unknown>): Promise<unknown[]>;
  fetchEvent(request: FakeRequest): Promise<{ response: Response | undefined; waited: unknown[] }>;
}

export function load(
  config: { build: string; base?: string; precache?: string[] },
  initial: Record<string, string[]> = {},
): Harness {
  const base = config.base ?? '/';
  const source = workerSource(
    readFileSync(new URL('../../src/sw/sw.ts', import.meta.url), 'utf8'),
    base,
    { build: config.build, precache: config.precache ?? [] },
  );
  const store = new Map<string, Map<string, Response>>();
  for (const [name, urls] of Object.entries(initial)) {
    store.set(name, new Map(urls.map((u) => [new URL(u, ORIGIN).href, basic(u)])));
  }
  const fetched: Harness['fetched'] = [];
  const calls: string[] = [];
  const clientMessages: unknown[] = [];
  const listeners = new Map<string, (event: unknown) => void>();
  const key = (input: string | FakeRequest): string =>
    new URL(typeof input === 'string' ? input : input.url, ORIGIN).href;
  const cacheApi = {
    open: (name: string) => {
      const entries = store.get(name) ?? new Map<string, Response>();
      store.set(name, entries);
      return Promise.resolve({
        put: (k: string | FakeRequest, r: Response) => {
          entries.set(key(k), r);
          return Promise.resolve();
        },
        match: (k: string | FakeRequest) => Promise.resolve(entries.get(key(k))?.clone()),
      });
    },
    match: (k: string | FakeRequest) => {
      for (const entries of store.values()) {
        const hit = entries.get(key(k));
        if (hit !== undefined) return Promise.resolve(hit.clone());
      }
      return Promise.resolve(undefined);
    },
    keys: () => Promise.resolve([...store.keys()]),
    delete: (name: string) => Promise.resolve(store.delete(name)),
  };
  const harness: Harness = {
    store,
    fetched,
    calls,
    clientMessages,
    handler: (url) => basic(`body of ${url}`),
    async fire(type, event) {
      const waited: Promise<unknown>[] = [];
      listeners.get(type)?.({ ...event, waitUntil: (p: Promise<unknown>) => waited.push(p) });
      return Promise.all(waited);
    },
    async fetchEvent(request) {
      let response: Promise<Response> | Response | undefined;
      const waited: Promise<unknown>[] = [];
      listeners.get('fetch')?.({
        request,
        respondWith: (r: Promise<Response> | Response) => (response = r),
        waitUntil: (p: Promise<unknown>) => waited.push(p),
      });
      return { response: await response, waited: await Promise.all(waited) };
    },
  };
  const scope = {
    location: { origin: ORIGIN },
    clients: {
      claim: () => {
        calls.push('claim');
        return Promise.resolve();
      },
      matchAll: () => Promise.resolve([{ postMessage: (m: unknown) => clientMessages.push(m) }]),
    },
    registration: {
      unregister: () => {
        calls.push('unregister');
        return Promise.resolve(true);
      },
      update: () => {
        calls.push('update');
        return Promise.resolve();
      },
    },
    skipWaiting: () => {
      calls.push('skipWaiting');
      return Promise.resolve();
    },
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
  };
  runInNewContext(source, {
    self: scope,
    caches: cacheApi,
    fetch: (input: string | FakeRequest, init?: { cache?: string }) => {
      const url = key(input);
      fetched.push({
        url,
        cache: init?.cache ?? (typeof input === 'string' ? undefined : input.cache),
      });
      return Promise.resolve(harness.handler(url, init));
    },
    Request: class {
      url: string;
      method = 'GET';
      mode = 'cors';
      cache: string | undefined;
      constructor(input: string, init?: { cache?: string }) {
        this.url = new URL(input, ORIGIN).href;
        this.cache = init?.cache;
      }
    },
    Response,
    URL,
    JSON,
    Promise,
    Error,
  });
  return harness;
}

export type { FakeResponse };
