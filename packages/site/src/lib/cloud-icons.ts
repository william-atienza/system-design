// The provider icons of the cloud views (ADR-018). The files are in public/cloud-icons, and
// ../cloud-icons/icons.json records the source, the terms and the digest of each one. A name that
// is not in the record stops the build.
import { createHash } from 'node:crypto';
import record from '../cloud-icons/icons.json' with { type: 'json' };
import type { Cloud } from './cloud.ts';

/**
 * The page with the terms of the icons of each cloud, for the credit under the table. Google Cloud
 * has no icons here until Google gives its permission (ADR-018).
 */
export const ICON_TERMS: Readonly<Partial<Record<Cloud, string>>> = {
  aws: record.packs.aws.terms,
  azure: record.packs.azure.terms,
};

const NAMES: ReadonlySet<string> = new Set(record.icons.map((icon) => icon.name));

/** Problems with a file under dist/cloud-icons: it must be in the record, byte for byte. */
export function checkCloudIcon(path: string, bytes: Uint8Array): string[] {
  const icon = record.icons.find((i) => path === `cloud-icons/${i.name}.png`);
  if (icon === undefined) return ['is not in cloud-icons/icons.json'];
  return createHash('sha256').update(bytes).digest('hex') === icon.sha256
    ? []
    : ['is not the file that cloud-icons/icons.json records'];
}

/** The URL of an icon on this site. */
export function logoSrc(name: string, base: string): string {
  if (!NAMES.has(name)) throw new Error(`cloud-icons/icons.json has no icon "${name}"`);
  return `${base}cloud-icons/${name}.png`;
}

/**
 * The 24 px place of an icon in its tile. An AWS icon has its own square, so it fills the tile. The
 * others have no background and keep a clear space of 2 px.
 */
function place(name: string): Record<string, string> {
  return name.startsWith('aws-')
    ? { width: '24', height: '24' }
    : { x: '2', y: '2', width: '20', height: '20' };
}

/** The sprite of a page with one more symbol, `logo-<name>`, for each provider icon of `lesson`. */
export function withLogos(sprite: string, lesson: string, base: string): string {
  const { scene } = JSON.parse(lesson) as {
    scene: { actors: { logo?: string; nearest?: string }[] };
  };
  const logos = scene.actors.flatMap((a) => [a.logo, a.nearest]).filter((n) => n !== undefined);
  if (logos.length === 0) return sprite;
  const data = JSON.parse(sprite) as { symbols: unknown[] };
  const symbols = [...new Set(logos)].map((name) => [
    `logo-${name}`,
    '',
    [['image', { href: logoSrc(name, base), ...place(name) }]],
  ]);
  return JSON.stringify({ ...data, symbols: [...data.symbols, ...symbols] });
}
