// Trusted Types (P0-51). The site code uses no HTML sink (no innerHTML, no document.write, no
// eval, no script-src assignment), so the default is no policy at all. `require-trusted-types-for
// 'script'` makes every string sink throw, and `trusted-types` lists the only policies that may be
// created. The one exception is `sda-sw` (P0-33): Chromium treats serviceWorker.register() as a
// TrustedScriptURL sink, so registration goes through a policy that accepts one exact URL. A task that truly needs a sink adds one named policy here, under review
// (P0-32 may add one for search excerpts, though its spec prefers building <mark> nodes).
// Browsers without Trusted Types ignore both directives; the rest of the policy still holds.

/** The names of the Trusted Types policies the site may create. Empty by default. */
export const TRUSTED_TYPES_POLICIES: readonly string[] = ['sda-sw'];

/** The policy that vets the service-worker URL. */
export const SW_POLICY = 'sda-sw';

/**
 * The createScriptURL rule of the `sda-sw` policy: accepts only the exact worker URL, resolved
 * against the page, and throws on anything else. `expected` is the absolute URL of `${base}sw.js`.
 */
export function swScriptUrlGuard(expected: string, pageUrl: string): (input: string) => string {
  const allowed = new URL(expected, pageUrl).href;
  return (input) => {
    if (new URL(input, pageUrl).href !== allowed) {
      throw new TypeError(`${SW_POLICY}: ${input} is not the service worker URL`);
    }
    return input;
  };
}

const POLICY_NAME = /^[A-Za-z0-9\-#=_/@.%]+$/;

/** The `trusted-types` directive for a list of policy names. `'none'` when the list is empty. */
export function trustedTypesDirective(names: readonly string[] = TRUSTED_TYPES_POLICIES): string {
  for (const name of names) {
    if (!POLICY_NAME.test(name) || name === '*') {
      throw new Error(`invalid or wildcard Trusted Types policy name: ${JSON.stringify(name)}`);
    }
  }
  return names.length === 0 ? "trusted-types 'none'" : `trusted-types ${names.join(' ')}`;
}

/** Both Trusted Types directives, ready to join into a policy. */
export function trustedTypesDirectives(): string[] {
  return ["require-trusted-types-for 'script'", trustedTypesDirective()];
}
