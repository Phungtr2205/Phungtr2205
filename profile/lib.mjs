// Shared drawing helpers: text with per-card font subsets, animation, card frame.
import { readFile } from 'node:fs/promises';
import subsetFont from 'subset-font';

const fontDir = new URL('../node_modules/@fontsource/jetbrains-mono/', import.meta.url);
const css = await readFile(new URL('400.css', fontDir), 'utf8');
const ranges = Object.fromEntries([...css.matchAll(/jetbrains-mono-([a-z-]+?)-400-normal\.woff2[\s\S]*?unicode-range: ([^;]+);/g)].map((m) => [m[1], m[2]]));
const SUBSETS = ['latin', 'latin-ext', 'vietnamese'];

const covers = (subset, cp) => ranges[subset].split(',').some((r) => {
  const [a, b = a] = r.trim().slice(2).split('-').map((h) => parseInt(h, 16));
  return cp >= a && cp <= b;
});

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const num = (n) => +n.toFixed(2);
// Monospace advance; Japanese characters are a full em wide.
export const textWidth = (s, size) => [...s].reduce((n, c) => n + (c >= '\u2E80' ? 1 : 0.6), 0) * size;
export const clip = (s, max) => ([...s].length > max ? [...s].slice(0, max - 1).join('') + '…' : s);

export function wrap(s, max, lines) {
  const out = [''];
  for (const word of s.split(/\s+/)) {
    const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if ([...next].length <= max || !out.at(-1)) out[out.length - 1] = next;
    else out.push(word);
  }
  if (out.length > lines) out.splice(lines - 1, Infinity, out.slice(lines - 1).join(' '));
  return out.map((l) => clip(l, max));
}

export class Card {
  constructor(width, height, theme, period = 12) {
    Object.assign(this, { width, height, theme, period });
    this.parts = [];
    this.css = new Set();
    this.chars = { 400: new Set(), 700: new Set() };
  }

  add(s) { this.parts.push(s); }

  // Returns class + style attributes for a looping animation. Base attributes stay the finished card.
  anim(kind, delay = 0) {
    this.css.add(kind);
    return `class="${kind}" style="animation-delay:${num(delay)}s"`;
  }

  text(x, y, s, { size = 20, weight = 400, fill, anchor = 'start', delay } = {}) {
    s = String(s);
    for (const c of s) this.chars[weight].add(c);
    const a = delay === undefined ? '' : ' ' + this.anim('fade', delay);
    return `<text x="${num(x)}" y="${num(y)}" font-size="${size}" font-weight="${weight}" fill="${fill ?? this.theme.text}" text-anchor="${anchor}"${a}>${esc(s)}</text>`;
  }

  square(x, y, s, fill, extra = '') {
    return `<rect x="${num(x)}" y="${num(y)}" width="${num(s)}" height="${num(s)}" rx="${num(s * 0.22)}" fill="${fill}" ${extra}/>`;
  }

  sample() {
    const label = 'Sample data';
    const w = textWidth(label, 14) + 20;
    this.add(`<rect x="${this.width - w - 16}" y="14" width="${w}" height="26" rx="6" fill="${this.theme.card}" stroke="${this.theme.muted}" stroke-dasharray="4 3"/>`);
    this.add(this.text(this.width - 16 - w / 2, 32, label, { size: 14, anchor: 'middle', fill: this.theme.muted }));
  }

  async svg(title, extraCss = '') {
    let faces = '';
    const families = new Set();
    for (const weight of [400, 700]) {
      for (const subset of SUBSETS) {
        const i = SUBSETS.indexOf(subset);
        const chars = [...this.chars[weight]].filter((c) => {
          const cp = c.codePointAt(0);
          return covers(subset, cp) && !SUBSETS.slice(0, i).some((p) => covers(p, cp));
        }).sort().join('');
        if (!chars) continue;
        const source = await readFile(new URL(`files/jetbrains-mono-${subset}-${weight}-normal.woff2`, fontDir));
        const font = await subsetFont(source, chars, { targetFormat: 'woff2' });
        faces += `@font-face{font-family:j${i};font-weight:${weight};src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2')}`;
        families.add(`j${i}`);
      }
    }
    const p = this.period;
    const loop = (name, frames, more = '') =>
      `.${name}{animation:${name} ${p}s infinite both;${more}}@keyframes ${name}{${frames}}`;
    const box = 'transform-box:fill-box;transform-origin:center;';
    const kinds = {
      pop: loop('pop', '0%{opacity:0;transform:scale(0)}4%{opacity:1;transform:scale(1.18)}6%,90%{opacity:1;transform:scale(1)}94%,100%{opacity:0;transform:scale(0)}', box),
      fade: loop('fade', '0%{opacity:0}5%,90%{opacity:1}94%,100%{opacity:0}'),
      flip: loop('flip', '0%{opacity:0;transform:scaleX(0)}2%{opacity:1;transform:scaleX(0)}7%,90%{opacity:1;transform:scaleX(1)}94%,100%{opacity:0;transform:scaleX(0)}', box),
      drop: loop('drop', '0%{opacity:0;transform:translateY(-90px)}4%{opacity:1;transform:translateY(5px)}6%,90%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(0)}'),
    };
    const style = faces +
      `text{font-family:${[...families].join(',') || 'monospace'},'Yu Gothic','Hiragino Sans','Noto Sans CJK JP','Noto Sans JP',monospace;white-space:pre}` +
      [...this.css].map((k) => kinds[k] ?? '').join('') + extraCss +
      '@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
    const { width: w, height: h, theme: t } = this;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><style>${style}</style>` +
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="16" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>${this.parts.join('')}</svg>\n`;
  }
}
