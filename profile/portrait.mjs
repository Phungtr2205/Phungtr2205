// Turns a photo into a 40x40 grid: null = background, otherwise a brightness from 0 to 1.
import { existsSync } from 'node:fs';
import sharp from 'sharp';

const N = 40;

// Used until profile/photo.jpg exists.
const PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800">
<rect width="800" height="800" fill="#e8e8e8"/>
<path d="M90 800C110 610 260 560 400 560S690 610 710 800Z" fill="#444"/>
<rect x="335" y="450" width="130" height="150" rx="50" fill="#a87f6a"/>
<ellipse cx="400" cy="335" rx="165" ry="205" fill="#cfa58c"/>
<path d="M230 340C200 70 600 60 570 340C550 240 520 210 480 185C420 240 300 215 260 250Z" fill="#241a18"/>
<path d="M290 305q40-22 80 0M430 305q40-22 80 0" stroke="#33231f" stroke-width="18" fill="none"/>
<ellipse cx="330" cy="345" rx="24" ry="14" fill="#201614"/><ellipse cx="470" cy="345" rx="24" ry="14" fill="#201614"/>
<path d="M400 350l-22 80h42" stroke="#8d6553" stroke-width="12" fill="none"/>
<path d="M335 470q65 45 130 0" stroke="#6d3530" stroke-width="20" fill="none"/></svg>`;

export async function portrait(path, crop, tolerance = 42) {
  const found = path && existsSync(path);
  const { data, info } = await sharp(found ? path : Buffer.from(PLACEHOLDER))
    .rotate().flatten({ background: '#ffffff' }).resize({ width: 800 }).toColourspace('srgb')
    .raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;

  // Background colour = median of the top edge and upper sides.
  const edge = [];
  for (let x = 0; x < w; x += 4) edge.push(x);
  for (let y = 0; y < h / 2; y += 4) edge.push(y * w, y * w + w - 1);
  const bg = [0, 1, 2].map((k) => edge.map((p) => data[p * c + k]).sort((a, b) => a - b)[edge.length >> 1]);
  const near = (p) => Math.hypot(data[p * c] - bg[0], data[p * c + 1] - bg[1], data[p * c + 2] - bg[2]) < tolerance;

  // Flood fill from the top and sides, so light areas inside the face are kept.
  const isBg = new Uint8Array(w * h);
  const stack = [];
  const visit = (p) => { if (!isBg[p] && near(p)) { isBg[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) visit(x);
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop(), x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }

  let box;
  if (crop) {
    box = { x: crop.x * w, y: crop.y * w, size: crop.size * w };
  } else {
    // Head finder: measure the subject's width just below the top of the hair.
    const rows = [];
    for (let y = 0; y < h; y++) {
      let n = 0, sum = 0;
      for (let x = 0; x < w; x++) if (!isBg[y * w + x]) { n++; sum += x; }
      rows.push({ n, mid: n ? sum / n : w / 2 });
    }
    const top = Math.max(0, rows.findIndex((r) => r.n > w * 0.03));
    const tall = h - top;
    const head = rows.slice(top + Math.round(tall * 0.08), top + Math.round(tall * 0.25)).sort((a, b) => a.n - b.n);
    const mid = head[head.length >> 1] ?? { n: w / 2, mid: w / 2 };
    const size = Math.min(mid.n * 1.55, Math.max(w, h));
    box = { x: mid.mid - size / 2, y: top - size * 0.07, size };
  }

  const cells = [];
  const step = box.size / N;
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      let subject = 0, total = 0, lum = 0;
      for (let y = Math.floor(box.y + gy * step); y < box.y + (gy + 1) * step; y++) {
        for (let x = Math.floor(box.x + gx * step); x < box.x + (gx + 1) * step; x++) {
          total++;
          if (x < 0 || y < 0 || x >= w || y >= h || isBg[y * w + x]) continue;
          const p = (y * w + x) * c;
          subject++;
          lum += 0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2];
        }
      }
      cells.push(total && subject / total >= 0.5 ? lum / subject : null);
    }
  }
  const sorted = cells.filter((v) => v !== null).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.02)] ?? 0;
  const hi = sorted[Math.floor(sorted.length * 0.98)] ?? 255;
  return { found, cells: cells.map((v) => (v === null ? null : Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1))))) };
}
