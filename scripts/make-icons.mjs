import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function png(size, pixels) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function mix(hex, alpha = 255) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha];
}

function dot(pixels, size, x, y, color) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= size || py >= size) return;
  const index = (py * size + px) * 4;
  pixels[index] = color[0];
  pixels[index + 1] = color[1];
  pixels[index + 2] = color[2];
  pixels[index + 3] = color[3];
}

function fillRound(pixels, size, x, y, width, height, radius, color) {
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const dx = column < radius ? radius - column : column >= width - radius ? column - (width - radius - 1) : 0;
      const dy = row < radius ? radius - row : row >= height - radius ? row - (height - radius - 1) : 0;
      if (dx * dx + dy * dy <= radius * radius + 0.4) dot(pixels, size, x + column, y + row, color);
    }
  }
}

function disc(pixels, size, cx, cy, radius, color) {
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      if (x * x + y * y <= radius * radius) dot(pixels, size, cx + x, cy + y, color);
    }
  }
}

function stroke(pixels, size, x0, y0, x1, y1, radius, color) {
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const steps = Math.ceil(length * 2);
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    disc(pixels, size, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, color);
  }
}

export function drawIcon(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const ink = mix('#1c1915');
  const paper = mix('#f6f1e7');
  const fold = mix('#e25b2a');
  const good = mix('#1d5c45');
  const margin = Math.round(size * 0.08);
  fillRound(pixels, size, margin, margin, size - margin * 2, size - margin * 2, Math.round(size * 0.22), ink);
  const pageX = Math.round(size * 0.22);
  const pageY = Math.round(size * 0.18);
  const pageW = Math.round(size * 0.5);
  const pageH = Math.round(size * 0.62);
  fillRound(pixels, size, pageX, pageY, pageW, pageH, Math.max(2, Math.round(size * 0.06)), paper);
  const foldSize = Math.round(pageW * 0.34);
  for (let row = 0; row < foldSize; row += 1) {
    for (let column = 0; column < foldSize; column += 1) {
      if (column + row < foldSize) continue;
      dot(pixels, size, pageX + pageW - foldSize + column, pageY + row, fold);
    }
  }
  if (size >= 32) {
    const line = Math.max(1, Math.round(size * 0.035));
    for (const fraction of [0.42, 0.56, 0.7]) {
      stroke(
        pixels, size,
        pageX + pageW * 0.16, pageY + pageH * fraction,
        pageX + pageW * (fraction === 0.7 ? 0.58 : 0.72), pageY + pageH * fraction,
        line / 2, ink
      );
    }
    disc(pixels, size, pageX + pageW * 0.78, pageY + pageH * 0.78, Math.max(3, size * 0.09), good);
  }
  return png(size, pixels);
}

export function writeIcons(directory) {
  mkdirSync(directory, { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    writeFileSync(join(directory, `icon${size}.png`), drawIcon(size));
  }
}

if (process.argv[1] && process.argv[1].endsWith('make-icons.mjs')) {
  writeIcons(fileURLToPath(new URL('../extension/icons/', import.meta.url)));
}
