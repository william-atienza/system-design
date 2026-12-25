// URLs of the site (P0-30). The base path is configurable (astro.config.mjs, BASE_PATH), so every
// internal link goes through withBase. External links point at the repository only.
import type { Locale } from '../i18n/index.ts';
import type { Cloud } from './cloud.ts';

/** The public repository. */
export const REPOSITORY_URL = 'https://github.com/william-atienza/system-design';

/** The security policy (P0-47), linked from every page's footer. */
export const SECURITY_POLICY_URL = `${REPOSITORY_URL}/blob/main/SECURITY.md`;

/** GitHub private vulnerability reporting, the only disclosure channel (owner decision 10). */
export const PRIVATE_REPORTING_URL = `${REPOSITORY_URL}/security/advisories/new`;

/** Joins the base path and a site path, with exactly one slash between them. */
export function withBase(base: string, path: string): string {
  const head = base.endsWith('/') ? base : `${base}/`;
  return `${head}${path.replace(/^\/+/, '')}`;
}

/** The catalogue (home) of a locale, or its view of one cloud: `/<lang>/cloud/<cloud>/`. */
export function cataloguePath(base: string, lang: Locale, cloud?: Cloud): string {
  return withBase(base, cloud === undefined ? `${lang}/` : `${lang}/cloud/${cloud}/`);
}

/** A lesson page: `/<lang>/lessons/<id>-<slug>/`, and `<cloud>/` under it for a view of one cloud. */
export function lessonPath(base: string, lang: Locale, segment: string, cloud?: Cloud): string {
  const view = cloud === undefined ? '' : `${cloud}/`;
  return withBase(base, `${lang}/lessons/${segment}/${view}`);
}
