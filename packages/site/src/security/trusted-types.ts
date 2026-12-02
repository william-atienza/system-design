// Trusted Types (P0-51). The site code uses no HTML sink (no innerHTML, no document.write, no
// eval, no script-src assignment), so the default is no policy at all: `trusted-types 'none'` makes
// every attempt to create a policy fail, and `require-trusted-types-for 'script'` makes every
// string sink throw. A task that truly needs a sink adds one named policy here, under review
// (P0-32 may add one for search excerpts, though its spec prefers building <mark> nodes).
// Browsers without Trusted Types ignore both directives; the rest of the policy still holds.

/** The names of the Trusted Types policies the site may create. Empty by default. */
export const TRUSTED_TYPES_POLICIES: readonly string[] = [];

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
