// Regenerate this original, deterministic fixture set with Node 22.2+.
// The pan is 10 steps of two tracking pixels at 8 fps, then 10 stationary samples.
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { homographyFromQuad, invertHomography, projectPoint } from '../../../src/geometry.js';

const width = 480, height = 360;
const save = (name, bytes) => writeFileSync(new URL(name, import.meta.url), bytes);
const labels = {};

// Single-channel PNG with unfiltered rows and no metadata.
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const output = Buffer.alloc(body.length + 8);
  output.writeUInt32BE(data.length);
  body.copy(output, 4);
  output.writeUInt32BE(crc32(body), body.length + 4);
  return output;
}

function frame(name, aspect, corners, index) {
  const inverse = invertHomography(homographyFromQuad(corners.map(([x, y]) => ({ x, y }))));
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const point = projectPoint(inverse, { x: x + 0.5, y: y + 0.5 });
      rows[y * (width + 1) + x + 1] = pigment(point.x, point.y);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  const path = index === undefined ? name : name + '/' + String(index).padStart(3, '0') + '.png';
  save(path, Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]));
  labels[name] ??= { aspect, labels: {} };
  labels[name].labels[index ?? 0] = corners.map(([x, y]) => [x / width, y / height]);
}

// A light canvas with a clean margin and irregular dabs of varying density.
function pigment(u, v) {
  const edge = Math.min(u, 1 - u, v, 1 - v);
  if (edge < 0) return 34;
  if (edge < 0.08) return 240;
  const x = u * 13, y = v * 11;
  const seed = Math.imul(Math.floor(x) * 11 + Math.floor(y), 2654435761) >>> 0;
  const dx = x % 1 - 0.3 - (seed % 11) / 25;
  const dy = y % 1 - 0.3 - ((seed >> 8) & 7) / 18;
  return (dx + dy * 0.5) ** 2 + (dy * 1.4) ** 2 < 0.09 ? 40 + (seed >>> 25) : 240;
}

frame('perspective.png', 4 / 3, [[74, 58], [390, 86], [414, 302], [54, 319]]);
mkdirSync(new URL('pan/', import.meta.url), { recursive: true });
for (let i = 0; i <= 20; i++) {
  const x = 96 + 3 * Math.min(i, 10);
  frame('pan', 1, [[x, 60], [x + 240, 60], [x + 240, 300], [x, 300]], i);
}
save('labels.json', JSON.stringify(labels, null, 2) + '\n');
