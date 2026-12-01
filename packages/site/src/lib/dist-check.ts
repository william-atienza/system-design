// Checks on the built site (P0-30 acceptance, ready for the CSP of P0-51). Run on every build by
// scripts/check-dist.ts, so a page that breaks a rule fails `pnpm --filter site build`.

/** The repository's security policy, linked from every page's footer. */
const SECURITY_LINK = 'https://github.com/william-atienza/system-design/blob/main/SECURITY.md';

/** What every page must carry, by owner decision 8, ADR-006 rule 4 and P0-47. */
export interface PageRequirements {
  readonly disclaimer: string;
  readonly trademark: string;
}

/** Every rule a built HTML page breaks, as readable lines. Empty when the page passes. */
export function checkPage(html: string, required: PageRequirements): string[] {
  const problems: string[] = [];
  if (/\sstyle\s*=/i.test(html)) problems.push('has a style attribute');
  if (/<style[\s>]/i.test(html)) problems.push('has an inline <style> element');
  for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
    if (!/\ssrc\s*=/i.test(tag)) problems.push(`has an inline script: ${tag}`);
  }
  if (/<[^>]+\son[a-z]+\s*=/i.test(html)) problems.push('has an inline event handler attribute');
  if (/javascript:/i.test(html)) problems.push('has a javascript: URL');
  // No external requests: scripts, styles, images, frames and icons load from this origin only.
  const loads =
    /<(script|link|img|iframe|source|audio|video|embed|object)\b[^>]*\s(src|href|srcset|data)\s*=\s*"([^"]*)"/gi;
  for (const m of html.matchAll(loads)) {
    const [, tag, , url] = m;
    const isLink = tag?.toLowerCase() === 'link';
    const navigational = isLink && /\srel="canonical"/i.test(m[0]);
    if (!navigational && /^(https?:)?\/\//i.test(url ?? ''))
      problems.push(`loads ${url ?? ''} from another origin`);
  }
  if (!/<html\s[^>]*lang="[a-z]{2}(-[A-Z]{2})?"/.test(html)) problems.push('has no lang on <html>');
  if (!html.includes('class="skip-link" href="#main"')) problems.push('has no skip link');
  if (!/<main\b[^>]*id="main"/.test(html)) problems.push('has no <main id="main">');
  if (!html.includes(required.disclaimer)) problems.push('does not carry the disclaimer');
  if (!html.includes(required.trademark)) problems.push('does not carry the trademark line');
  if (!html.includes(`href="${SECURITY_LINK}"`)) problems.push('has no link to SECURITY.md');
  return problems;
}
