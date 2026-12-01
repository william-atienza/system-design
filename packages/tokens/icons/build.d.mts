// Types of build.mjs, for the tests and for a host that inlines the sprite.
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
