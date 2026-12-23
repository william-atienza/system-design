// Make a PNG file smaller without loss (P0-43 slice 2). It reads the PNG files that Playwright
// writes (8 bits, RGB or RGBA, or a palette from this file, no interlace), tries each PNG filter,
// with a palette when the image has 256 colours or fewer, and keeps the smallest result. It reads
// the result again and compares each pixel. No dependency: zlib comes from Node.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface Image {
  readonly width: number;
  readonly height: number;
  /** RGB, 3 bytes for each pixel. A screenshot has no transparent pixel. */
  readonly rgb: Buffer;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** What filter `type` predicts for the byte at `i` of the row at `row`. */
function predict(type: number, raw: Buffer, row: number, i: number, bpp: number, stride: number) {
  const left = i >= bpp ? (raw[row + i - bpp] ?? 0) : 0;
  const up = row > 0 ? (raw[row - stride + i] ?? 0) : 0;
  if (type === 0) return 0;
  if (type === 1) return left;
  if (type === 2) return up;
  if (type === 3) return (left + up) >> 1;
  if (type === 4)
    return paeth(left, up, row > 0 && i >= bpp ? (raw[row - stride + i - bpp] ?? 0) : 0);
  throw new Error(`PNG filter ${String(type)} is unknown`);
}

export function decode(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG file');
  const parts: Buffer[] = [];
  let header: Buffer = Buffer.alloc(0);
  let palette: Buffer = Buffer.alloc(0);
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') header = data;
    if (type === 'PLTE') palette = data;
    if (type === 'IDAT') parts.push(data);
    at += size + 12;
  }
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const colour = header[9] ?? -1;
  const bpp = new Map([
    [2, 3],
    [3, 1],
    [6, 4],
  ]).get(colour);
  if (header[8] !== 8 || bpp === undefined || header[12] !== 0)
    throw new Error('this PNG format is not supported');
  const stride = width * bpp;
  const packed = inflateSync(Buffer.concat(parts));
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const from = y * (stride + 1);
    const type = packed[from] ?? 0;
    for (let i = 0; i < stride; i++)
      raw[y * stride + i] =
        (packed[from + 1 + i] ?? 0) + predict(type, raw, y * stride, i, bpp, stride);
  }
  if (colour === 2) return { width, height, rgb: raw };
  const rgb = Buffer.alloc(width * height * 3);
  for (let p = 0; p < width * height; p++) {
    if (colour === 3) palette.copy(rgb, p * 3, (raw[p] ?? 0) * 3, (raw[p] ?? 0) * 3 + 3);
    else {
      if (raw[p * 4 + 3] !== 255) throw new Error('a pixel is transparent');
      raw.copy(rgb, p * 3, p * 4, p * 4 + 3);
    }
  }
  return { width, height, rgb };
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

/** The rows with filter `fixed` on each row, or with the filter that gives the smallest sum. */
function filtered(raw: Buffer, height: number, stride: number, bpp: number, fixed: number | null) {
  const out = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    let best = Buffer.alloc(0);
    let least = Infinity;
    for (const type of fixed === null ? [0, 1, 2, 3, 4] : [fixed]) {
      const line = Buffer.alloc(stride + 1);
      line[0] = type;
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const v =
          ((raw[y * stride + i] ?? 0) - predict(type, raw, y * stride, i, bpp, stride)) & 255;
        line[i + 1] = v;
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < least) {
        least = sum;
        best = line;
      }
    }
    best.copy(out, y * (stride + 1));
  }
  return out;
}

export function encode({ width, height, rgb }: Image): Buffer {
  const colours = new Map<number, number>();
  const indexes = Buffer.alloc(width * height);
  for (let p = 0; p < width * height && colours.size <= 256; p++) {
    const c = rgb.readUIntBE(p * 3, 3);
    if (!colours.has(c)) colours.set(c, colours.size);
    indexes[p] = colours.get(c) ?? 0;
  }
  const indexed = colours.size <= 256;
  const table = Buffer.alloc(colours.size * 3);
  if (indexed) for (const [c, i] of colours) table.writeUIntBE(c, i * 3, 3);
  const [raw, bpp] = indexed ? [indexes, 1] : [rgb, 3];
  const data = [0, 1, 2, 4, null]
    .map((f) => deflateSync(filtered(raw, height, width * bpp, bpp, f), { level: 9, memLevel: 9 }))
    .reduce((a, b) => (b.length < a.length ? b : a));
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = indexed ? 3 : 2;
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    ...(indexed ? [chunk('PLTE', table)] : []),
    chunk('IDAT', data),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The same pixels in fewer bytes, or the same file when it is already small. */
export function shrink(file: Buffer): Buffer {
  const image = decode(file);
  const small = encode(image);
  if (small.length >= file.length) return file;
  const again = decode(small);
  if (again.width !== image.width || !again.rgb.equals(image.rgb))
    throw new Error('the smaller file does not have the same pixels');
  return small;
}
