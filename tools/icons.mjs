// Original Dots and Boxes icon artwork (3x3 dots with one completed box and drawn edges).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

mkdirSync('icons', { recursive: true });

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const p0 = n * 0.24;
  const p1 = n * 0.50;
  const p2 = n * 0.76;
  const dotR = n * 0.056;
  const lineW = n * 0.032;

  const pts = [p0, p1, p2];
  const onH = (x, y, xa, xb, yy) => x >= xa && x <= xb && Math.abs(y - yy) <= lineW;
  const onV = (x, y, xx, ya, yb) => y >= ya && y <= yb && Math.abs(x - xx) <= lineW;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let col = 0x38574a; // deep pine background
      // Completed top-left box fill (soft warm cream-blue tint)
      if (x > p0 + lineW && x < p1 - lineW && y > p0 + lineW && y < p1 - lineW) {
        col = 0x5c85b8;
      }
      // Completed bottom-right box fill (soft coral-red tint)
      if (x > p1 + lineW && x < p2 - lineW && y > p1 + lineW && y < p2 - lineW) {
        col = 0xc95f56;
      }
      // Blue edges (top-left box)
      if (onH(x, y, p0, p1, p0) || onH(x, y, p0, p1, p1) || onV(x, y, p0, p0, p1) || onV(x, y, p1, p0, p1)) {
        col = 0x93c5fd;
      }
      // Red edges (bottom-right box)
      if (onH(x, y, p1, p2, p1) || onH(x, y, p1, p2, p2) || onV(x, y, p1, p1, p2) || onV(x, y, p2, p1, p2)) {
        col = 0xfca5a5;
      }
      // 3x3 warm cream dots
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const dx = x + 0.5 - pts[c];
          const dy = y + 0.5 - pts[r];
          if (dx * dx + dy * dy <= dotR * dotR) {
            col = 0xf4f1e8;
          }
        }
      }
      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
