// Types of build.mjs, for the tests and for a host that inlines the sprite.
//
// Naming an icon for assistive technology (ICO-6). A symbol's <title> does not name the icon
// through <use>, so the element that uses it must say what it is:
// - A decorative use, beside a visible name, carries aria-hidden="true".
// - A use without a visible name carries role="img" and an aria-label taken from the symbol's
//   `title` in the manifest.
export const ROOT_ATTRS: Readonly<Record<string, string>>;
export const SHAPES: Readonly<Record<string, readonly string[]>>;
export interface SymbolEntry {
  /** `actor-<slug>` or `glyph-<name>`. */
  id: string;
  title: string;
  /** Default zones of an actor, the first preferred. Empty for a glyph. */
  zones: string[];
}
export function parseSymbol(source: string, where: string): { title: string; shapes: string[] };
export function readManifest(): SymbolEntry[];
export function buildSprite(options?: { prefix?: string }): string;
