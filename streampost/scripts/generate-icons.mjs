import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

function png(size, paint) {
  const raw = Buffer.alloc((size + 1) * size);
  const px = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = y * (size + 1) + 1 + x * 4;
    // we'll use RGB not RGBA in scan — actually use RGBA
  };
  // RGBA scanlines
  const stride = 1 + size * 4;
  const img = Buffer.alloc(stride * size);
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = y * stride + 1 + x * 4;
    img[i] = r;
    img[i + 1] = g;
    img[i + 2] = b;
    img[i + 3] = a;
  };
  paint(set, size);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(img)), chunk('IEND', Buffer.alloc(0))]);
}

function draw(set, size) {
  const bg = [11, 12, 14];
  const paper = [232, 228, 220];
  const live = [196, 60, 60];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, ...bg);
  const m = Math.max(1, Math.round(size / 16));
  // rounded-ish frame
  for (let y = m * 2; y < size - m * 2; y++) {
    for (let x = m * 2; x < size - m * 2; x++) {
      const edge = x === m * 2 || y === m * 2 || x === size - m * 2 - 1 || y === size - m * 2 - 1;
      if (edge) set(x, y, 40, 42, 48);
    }
  }
  // playhead triangle
  const cx = Math.floor(size * 0.42);
  const cy = Math.floor(size * 0.52);
  const h = Math.floor(size * 0.28);
  for (let y = -h; y <= h; y++) {
    const w = Math.floor(((y + h) / (2 * h)) * h * 0.9);
    for (let x = 0; x <= w; x++) set(cx + x, cy + y, ...paper);
  }
  // live mark tick
  const tx = Math.floor(size * 0.72);
  const ty = Math.floor(size * 0.32);
  const r = Math.max(2, Math.round(size * 0.08));
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) set(tx + x, ty + y, ...live);
    }
  }
}

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');
mkdirSync(dir, { recursive: true });
for (const s of [16, 32, 48, 128]) {
  writeFileSync(resolve(dir, `icon${s}.png`), png(s, draw));
}
console.log('icons written', dir);
