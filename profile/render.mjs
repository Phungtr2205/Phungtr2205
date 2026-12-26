// Draws every card in light and dark into profile/cards/ and writes README.md.
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as icons from 'simple-icons';
import { Card, esc, num, textWidth, clip, wrap } from './lib.mjs';
import { portrait } from './portrait.mjs';

const root = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('profile/config.json', root), 'utf8'));
let data;
try {
  data = JSON.parse(await readFile(new URL('profile/data/github.json', root), 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const isSample = !data;

// Seeded random so unchanged input gives byte-identical cards.
function random(seed) {
  let a = createHash('sha1').update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleData() {
  const rand = random('sample');
  const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  const start = Date.UTC(2025, 11, 21);
  const weeks = [];
  for (let i = 0; i < 371; i++) {
    const level = rand() < 0.35 ? 0 : 1 + Math.floor(rand() ** 2 * 4);
    if (i % 7 === 0) weeks.push([]);
    weeks.at(-1).push({ date: new Date(start + i * 864e5).toISOString().slice(0, 10), weekday: i % 7, contributionCount: level * 2, contributionLevel: levels[level] });
  }
  return {
    commits: 842, pullRequests: 57, issues: 23, stars: 9, repos: 31, followers: 14,
    languages: [['TypeScript', 46], ['JavaScript', 27], ['CSS', 15], ['HTML', 8], ['Shell', 4]].map(([name, size]) => ({ name, size })),
    recentCommits: [{ repo: 'sample-repo', oid: '0'.repeat(40), message: 'Sample commit message', date: weeks.at(-1)[0].date }],
    total: weeks.flat().reduce((n, d) => n + d.contributionCount, 0),
    weeks,
  };
}
data ??= sampleData();

// An empty "projects" list in config.json means: show the most recently updated public repos.
const projects = (config.projects.length ? config.projects : (data.repositories ?? [])
  .filter((r) => r.name.toLowerCase() !== config.username.toLowerCase())
  .map((r) => ({ name: r.name, link: r.url, description: r.description ?? '', language: r.primaryLanguage?.name, tags: r.topics }))
).slice(0, 4);
const projectAlt = (p) => `${p.name}: ${[p.description, p.language && `Built with ${p.language}.`, p.tags.length && `Tags: ${p.tags.join(', ')}`].filter(Boolean).join(' ')}`;

const LANG_COLORS = { TypeScript: '#3178c6', JavaScript: '#f1e05a', CSS: '#663399', HTML: '#e34c26', Python: '#3572A5', Go: '#00ADD8', Rust: '#dea584', Shell: '#89e051', Vue: '#41b883', Svelte: '#ff3e00', Java: '#b07219', PHP: '#4F5D95' };
const fmt = (n) => n.toLocaleString('en-US');
const day = (d, year = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

/* ---------- logos ---------- */
const byName = new Map();
for (const icon of Object.values(icons)) {
  if (!icon?.path) continue;
  byName.set(icon.slug, icon);
  byName.set(icon.title.toLowerCase(), icon);
}
const ALIASES = { 'next.js': 'nextdotjs', 'node.js': 'nodedotjs', 'three.js': 'threedotjs', 'vue.js': 'vuedotjs', html: 'html5', email: null, 'c#': null, 'asp.net core': 'dotnet', 'ef core': 'dotnet' };
const LINE_ICONS = {
  email: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 11v6M8 7.5v.1M12 17v-6M12 13c0-3 5-3 5 0v4"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14"/>',
};
function logo(name, x, y, size, color) {
  const key = name.toLowerCase();
  const id = key in ALIASES ? ALIASES[key] : key;
  const icon = id && (byName.get(id) ?? byName.get(id.replace(/[^a-z0-9]/g, '')));
  const inner = icon
    ? `<path d="${icon.path}" fill="${color}"/>`
    : `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${LINE_ICONS[key] ?? LINE_ICONS.code}</g>`;
  return `<g transform="translate(${num(x)} ${num(y)}) scale(${num(size / 24)})">${inner}</g>`;
}

// Appear at `on` seconds; every element using this clears together near the end of the loop.
function at(card, on, pop = true) {
  const id = `k${Math.round(on * 100)}${pop ? 'p' : ''}`;
  const p = card.period;
  const a = num((on / p) * 100);
  const hidden = `opacity:0${pop ? ';transform:scale(.3)' : ''}`;
  const shown = `opacity:1${pop ? ';transform:scale(1)' : ''}`;
  card.css.add(id);
  card.extra ??= new Map();
  card.extra.set(id, `.${id}{animation:${id} ${p}s infinite both;transform-box:fill-box;transform-origin:center}@keyframes ${id}{0%,${a}%{${hidden}}${pop ? `${num(a + 1.2)}%{opacity:1;transform:scale(1.4)}` : ''}${num(a + 2.5)}%,91%{${shown}}95%,100%{${hidden}}}`);
  return `class="${id}"`;
}
const extraCss = (card) => [...(card.extra?.values() ?? [])].join('');

/* ---------- cards ---------- */
const FONT = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 11110 10001 10001 10001 11110', C: '01111 10000 10000 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '11111 00100 00100 00100 00100 00100 11111',
  J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110', 2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110', 4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '01110 10000 11110 10001 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000', 8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00001 01110', '-': '00000 00000 00000 11111 00000 00000 00000', ' ': '00000 00000 00000 00000 00000 00000 00000',
};

const face = await portrait(fileURLToPath(new URL(config.photo, root)), config.photoCrop);

function header(t, mode) {
  const card = new Card(1280, 420, t, 13);
  face.cells.forEach((v, i) => {
    const x = i % 40, y = Math.floor(i / 40);
    const px = 32 + x * 9, py = 30 + y * 9;
    card.add(card.square(px, py, 8, t.squares[0]));
    if (v === null) return;
    // Light mode: dark pixels get strong shades. Dark mode: bright pixels do.
    const shade = Math.round((mode === 'light' ? 1 - v : v) * 6);
    card.add(card.square(px, py, 8, t.portrait[shade], card.anim('pop', (x + y) * 0.028)));
  });

  const name = [...config.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'D').toUpperCase()].filter((c) => FONT[c]).slice(0, 8);
  const cols = 51, x0 = 432, y0 = 56, pitch = 16;
  const offset = Math.floor((cols - (name.length * 6 - 1)) / 2);
  const lit = new Set();
  name.forEach((ch, n) => FONT[ch].split(' ').forEach((row, y) => [...row].forEach((bit, x) => {
    if (bit === '1') lit.add(`${offset + n * 6 + x},${y + 2}`);
  })));
  const rand = random(config.username);
  let clipRects = '';
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < 11; y++) {
      const px = x0 + x * pitch, py = y0 + y * pitch;
      card.add(card.square(px, py, 13, t.squares[0]));
      const level = Math.floor(rand() * 4);
      if (level) card.add(card.square(px, py, 13, t.squares[level], `opacity="0" class="noise" style="animation-delay:${num(rand() * 0.8)}s"`));
      if (lit.has(`${x},${y}`)) {
        card.add(card.square(px, py, 13, t.squares[mode === 'light' ? 4 : 3], at(card, 2.4 + x * 0.045)));
        clipRects += card.square(px, py, 13, '#000');
      }
    }
  }
  card.add(`<defs><clipPath id="name">${clipRects}</clipPath><linearGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`);
  card.add(`<g clip-path="url(#name)"><rect class="sweep" x="${x0 - 140}" y="${y0}" width="140" height="176" fill="url(#glow)" opacity="0"/></g>`);

  wrap(config.role, 56, 2).forEach((line, i) => card.add(card.text(x0, 284 + i * 32, line, { size: 24, weight: 700, delay: 4.6 + i * 0.2 })));
  card.add(card.text(x0, 368, clip(config.location, 60), { size: 20, fill: t.muted, delay: 5 }));
  const css = extraCss(card) +
    '.noise{animation:noise 13s infinite both}@keyframes noise{0%{opacity:0}3%,19%{opacity:1}27%,100%{opacity:0}}' +
    '.sweep{animation:sweep 13s infinite both}@keyframes sweep{0%,39%{opacity:0;transform:translateX(0)}40%{opacity:1}56%{opacity:1;transform:translateX(956px)}57%,100%{opacity:0;transform:translateX(956px)}}';
  return card.svg(`${config.name}, ${config.role}, ${config.location}`, css);
}

const commitDay = (c) => day(c.date.slice(0, 10), true);
const gitLogAlt = () => `${isSample ? 'Sample data. ' : ''}Latest commits: ${data.recentCommits.map((c) => `${c.message} (${c.repo}, ${commitDay(c)})`).join('; ')}`;

function gitLog(t) {
  const items = data.recentCommits;
  const height = 100 + items.length * 70;
  const card = new Card(1280, height, t);
  card.add(card.text(32, 46, 'git log --graph', { size: 20, fill: t.muted }));
  const cy = (i) => 96 + i * 70;
  const length = (items.length - 1) * 70;
  const drawn = num(((items.length - 1) * 0.6 / 12) * 100);
  if (length > 0) card.add(`<line class="branch" x1="46" y1="${cy(0)}" x2="46" y2="${cy(items.length - 1)}" stroke="${t.squares[2]}" stroke-width="4" stroke-dasharray="${length}"/>`);
  items.forEach((item, i) => {
    const delay = 0.3 + i * 0.6;
    const hash = item.oid.slice(0, 7);
    const date = commitDay(item);
    card.add(card.square(36, cy(i) - 10, 20, t.squares[i === 0 ? 4 : 3], card.anim('pop', delay)));
    let x = 82;
    card.add(card.text(x, cy(i) + 7, hash, { fill: t.squares[3], delay }));
    x += textWidth(hash + ' ', 20);
    const repo = `(${clip(item.repo, 24)})`;
    card.add(card.text(x, cy(i) + 7, repo, { weight: 700, delay }));
    x += textWidth(repo + ' ', 20);
    const max = Math.floor((1248 - textWidth(date, 18) - 32 - x) / 12);
    const lines = wrap(item.message, max, 2);
    lines.forEach((line, n) => card.add(card.text(x, cy(i) + 7 + n * 26, line, { delay })));
    card.add(card.text(1248, cy(i) + 7, date, { size: 18, fill: t.muted, anchor: 'end', delay }));
  });
  const css = `.branch{animation:branch 12s linear infinite both;animation-delay:.3s}@keyframes branch{0%{stroke-dashoffset:${length};opacity:1}${drawn}%,90%{stroke-dashoffset:0;opacity:1}94%,100%{stroke-dashoffset:0;opacity:0}}`;
  if (isSample) card.sample();
  return card.svg(gitLogAlt(), css);
}

function stack(t) {
  const tools = config.stack.slice(0, 16);
  const rows = Math.ceil(tools.length / 8);
  const card = new Card(1280, 64 + rows * 152, t);
  tools.forEach((tool, i) => {
    const x = 38 + (i % 8) * 152, y = 38 + Math.floor(i / 8) * 152;
    card.add(`<g ${card.anim('flip', i * 0.16)}><rect x="${x}" y="${y}" width="140" height="140" rx="18" fill="${t.squares[0]}"/>${logo(tool, x + 44, y + 28, 52, t.text)}${card.text(x + 70, y + 116, clip(tool, 14), { size: 15, anchor: 'middle' })}</g>`);
  });
  return card.svg(`Stack: ${tools.join(', ')}`);
}

const STATS = [['commits', 'commits'], ['pullRequests', 'PRs'], ['issues', 'issues'], ['stars', 'stars'], ['repos', 'repos']];
function stats(t) {
  const card = new Card(630, 360, t);
  card.add(card.text(28, 42, 'All-time stats', { weight: 700 }));
  card.add(card.text(28, 66, `${fmt(data.followers)} followers`, { size: 15, fill: t.muted }));
  const max = Math.max(1, ...STATS.map(([k]) => data[k]));
  STATS.forEach(([key, label], i) => {
    const value = data[key];
    const blocks = value ? Math.max(1, Math.round((Math.log10(value + 1) / Math.log10(max + 1)) * 8)) : 0;
    const x = 75 + i * 120;
    card.add(card.square(x - 22, 304, 44, t.squares[0]).replace('height="44"', 'height="6"'));
    for (let b = 0; b < blocks; b++) {
      card.add(`<rect x="${x - 22}" y="${278 - b * 25}" width="44" height="22" rx="5" fill="${t.squares[b === blocks - 1 ? 4 : 3]}" ${card.anim('drop', i * 0.25 + b * 0.12)}/>`);
    }
    card.add(card.text(x, 290 - blocks * 25, fmt(value), { weight: 700, size: 22, anchor: 'middle', delay: i * 0.25 + blocks * 0.12 }));
    card.add(card.text(x, 336, label, { size: 15, fill: t.muted, anchor: 'middle' }));
  });
  if (isSample) card.sample();
  return card.svg(statsAlt());
}
const statsAlt = () => `${isSample ? 'Sample data. ' : ''}GitHub stats: ${STATS.map(([k, l]) => `${fmt(data[k])} ${l}`).join(', ')}, ${fmt(data.followers)} followers`;

// Top 4 languages plus Other, as whole percentages that add up to 100.
function languageShares() {
  const total = data.languages.reduce((n, l) => n + l.size, 0);
  if (!total) return [];
  const list = data.languages.slice(0, 4).map((l) => ({ name: l.name, exact: (l.size / total) * 100 }));
  const rest = data.languages.slice(4).reduce((n, l) => n + l.size, 0);
  if (rest) list.push({ name: 'Other', exact: (rest / total) * 100 });
  list.forEach((l) => (l.pct = Math.floor(l.exact)));
  const spare = 100 - list.reduce((n, l) => n + l.pct, 0);
  [...list].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, spare).forEach((l) => l.pct++);
  return list;
}
const shares = languageShares();
const languagesAlt = () => `${isSample ? 'Sample data. ' : ''}Languages: ${shares.map((l) => `${l.name} ${l.pct || '<1'}%`).join(', ') || 'none yet'}`;

function languages(t) {
  const card = new Card(630, 360, t);
  card.add(card.text(28, 42, 'Languages', { weight: 700 }));
  const colors = [t.squares[4], t.squares[3], t.squares[2], t.squares[1], t.muted];
  const cells = shares.flatMap((l, i) => Array(l.pct).fill(colors[i]));
  for (let i = 0; i < 100; i++) {
    const x = 28 + (i % 10) * 26, y = 70 + Math.floor(i / 10) * 26;
    card.add(card.square(x, y, 22, t.squares[0]));
    if (cells[i]) card.add(card.square(x, y, 22, cells[i], card.anim('pop', i * 0.032)));
  }
  shares.forEach((l, i) => {
    const y = 98 + i * 44;
    card.add(card.square(322, y - 14, 16, colors[i], card.anim('pop', 0.4 + i * 0.5)));
    card.add(card.text(348, y, clip(l.name, 15), { size: 18, delay: 0.4 + i * 0.5 }));
    card.add(card.text(598, y, `${l.pct || '<1'}%`, { size: 18, weight: 700, anchor: 'end', delay: 0.4 + i * 0.5 }));
  });
  if (!shares.length) card.add(card.text(322, 98, 'No code yet', { size: 18, fill: t.muted }));
  if (isSample) card.sample();
  return card.svg(languagesAlt());
}

function streaks() {
  const days = data.weeks.flat();
  let longest = { length: 0 }, run = 0;
  days.forEach((d, i) => {
    run = d.contributionCount ? run + 1 : 0;
    if (run > longest.length) longest = { length: run, start: i - run + 1 };
  });
  let end = days.length - 1;
  if (!days[end]?.contributionCount) end--; // today is not over yet
  let start = end;
  while (start >= 0 && days[start].contributionCount) start--;
  const range = (a, n) => (n ? `${day(days[a].date)} to ${day(days[a + n - 1].date, true)}` : 'no active streak');
  return {
    days,
    longest: { ...longest, range: range(longest.start, longest.length) },
    current: { length: end - start, range: range(start + 1, end - start) },
  };
}
const s = streaks();
const plural = (n) => `${fmt(n)} ${n === 1 ? 'day' : 'days'}`;
const streakAlt = () => `${isSample ? 'Sample data. ' : ''}Past year: ${fmt(data.total)} contributions. Current streak ${plural(s.current.length)} (${s.current.range}). Longest streak ${plural(s.longest.length)} (${s.longest.range}).`;

function streak(t) {
  const card = new Card(1280, 300, t, 14);
  card.add(card.text(32, 46, 'Contributions, past year', { weight: 700 }));
  const levels = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  const pitch = 16.8, x0 = 32, y0 = 110;
  let month = '', labelX = 0, i = 0;
  const step = Math.min(0.28, 5 / Math.max(1, s.longest.length));
  data.weeks.forEach((week, w) => {
    const x = x0 + w * pitch;
    const m = week[0].date.slice(0, 7);
    if (m !== month && x - labelX > 40 && x < 890) {
      card.add(card.text(x, 98, day(week[0].date).split(' ')[0], { size: 13, fill: t.muted }));
      labelX = x;
    }
    month = m;
    for (const d of week) {
      const y = y0 + d.weekday * pitch;
      card.add(card.square(x, y, 14, t.squares[levels[d.contributionLevel]], card.anim('pop', w * 0.04 + d.weekday * 0.02)));
      const k = i - s.longest.start;
      if (k >= 0 && k < s.longest.length) {
        card.add(`<rect x="${num(x + 1)}" y="${num(y + 1)}" width="12" height="12" rx="2.5" fill="${t.squares[4]}" stroke="${t.text}" stroke-width="2" ${at(card, 3 + k * step)}/>`);
      }
      i++;
    }
  });
  card.add(card.text(32, 262, 'Outlined squares are the longest streak', { size: 14, fill: t.muted }));
  [
    [fmt(data.total), 'total contributions', s.days.length ? `${day(s.days[0].date, true)} to ${day(s.days.at(-1).date, true)}` : ''],
    [plural(s.current.length), 'current streak', s.current.range],
    [plural(s.longest.length), 'longest streak', s.longest.range],
  ].forEach(([value, label, dates], n) => {
    const y = 80 + n * 80;
    card.add(card.text(956, y, value, { size: 30, weight: 700, delay: 1 + n * 0.5 }));
    card.add(card.text(956, y + 20, label, { size: 15, delay: 1 + n * 0.5 }));
    card.add(card.text(956, y + 38, dates, { size: 13, fill: t.muted, delay: 1 + n * 0.5 }));
  });
  if (isSample) card.sample();
  return card.svg(streakAlt(), extraCss(card));
}

function projectsHeading(t) {
  const card = new Card(1280, 80, t);
  for (let i = 0; i < 4; i++) card.add(card.square(32 + i * 22, 32, 16, t.squares[i + 1], card.anim('pop', i * 0.15)));
  card.add(card.text(136, 48, 'Projects', { size: 22, weight: 700, delay: 0.6 }));
  return card.svg('Projects');
}

function project(t, p) {
  const card = new Card(630, 240, t);
  card.add(card.text(28, 52, clip(p.name, 30), { size: 26, weight: 700, delay: 0.2 }));
  for (let i = 0; i < 4; i++) card.add(card.square(530 + i * 19, 32, 14, t.squares[i + 1], card.anim('pop', i * 0.12)));
  wrap(p.description, 56, 3).forEach((line, i) => card.add(card.text(28, 92 + i * 26, line, { size: 17, fill: t.muted, delay: 0.5 + i * 0.25 })));
  let x = 28;
  p.tags.slice(0, 3).forEach((tag, i) => {
    const label = clip(tag, 16);
    const w = textWidth(label, 14) + 22;
    card.add(`<g ${card.anim('pop', 1.3 + i * 0.2)}><rect x="${x}" y="168" width="${num(w)}" height="26" rx="6" fill="${t.squares[0]}"/>${card.text(x + w / 2, 186, label, { size: 14, anchor: 'middle' })}</g>`);
    x += w + 10;
  });
  if (p.language) {
    const color = data.languages.find((l) => l.name === p.language)?.color ?? LANG_COLORS[p.language] ?? t.squares[3];
    card.add(card.square(28, 208, 14, color, card.anim('pop', 1.9)));
    card.add(card.text(50, 220, p.language, { size: 15, delay: 1.9 }));
  }
  return card.svg(projectAlt(p));
}

function link(t, l) {
  const card = new Card(300, 80, t);
  const w = 28 + 12 + textWidth(l.label, 20);
  const x = (300 - w) / 2;
  card.add(`<g ${card.anim('pop', 0.3)}>${logo(l.label, x, 26, 28, t.squares[3])}</g>`);
  card.add(card.text(x + 40, 47, l.label, { weight: 700, delay: 0.6 }));
  for (let i = 0; i < 3; i++) card.add(card.square(276, 25 + i * 11, 8, t.squares[i + 2], card.anim('pop', 0.8 + i * 0.15)));
  return card.svg(l.label);
}

function footer(t) {
  const card = new Card(1280, 180, t);
  card.add(card.text(40, 52, '$ git push origin main', { size: 22, weight: 700, fill: t.text }).replace('<text', `<text ${at(card, 0.3, false)}`));
  for (let i = 0; i < 48; i++) {
    card.add(card.square(40 + i * 25, 78, 21, t.squares[0]));
    card.add(card.square(40 + i * 25, 78, 21, t.squares[i < 16 ? 2 : i < 32 ? 3 : 4], at(card, 1 + i * 0.08)));
  }
  card.add(card.text(40, 146, 'Everything up-to-date', { size: 20, fill: t.muted }).replace('<text', `<text ${at(card, 5.2, false)}`));
  return card.svg('git push origin main. Everything up-to-date', extraCss(card));
}

/* ---------- write files ---------- */
const cardsDir = new URL('profile/cards/', root);
await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });

async function write(name, draw) {
  for (const mode of ['light', 'dark']) {
    await writeFile(new URL(`${name}-${mode}.svg`, cardsDir), await draw(config.colors[mode], mode));
  }
}
const picture = (name, width, alt) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const linked = (url, html) => `<a href="${esc(url)}">${html}</a>`;
const row = (...items) => `<p align="center">${items.join(' ')}</p>`;

await write('header', header);
if (data.recentCommits.length) await write('git-log', gitLog);
await write('stack', stack);
await write('stats', stats);
await write('languages', languages);
await write('streak', streak);
await write('projects', projectsHeading);
const projectCards = [];
for (const [i, p] of projects.entries()) {
  const name = `project-${i + 1}-${slug(p.name)}`;
  await write(name, (t) => project(t, p));
  projectCards.push(linked(p.link, picture(name, '49%', projectAlt(p))));
}
const linkCards = [];
for (const l of config.links.slice(0, 4)) {
  const name = `link-${slug(l.label)}`;
  await write(name, (t) => link(t, l));
  linkCards.push(linked(l.url, picture(name, '23%', l.label)));
}
await write('footer', footer);

const readme = [
  row(picture('header', '100%', `${config.name}. ${config.role}. ${config.location}.`)),
  ...(data.recentCommits.length ? [row(picture('git-log', '100%', gitLogAlt()))] : []),
  row(picture('stack', '100%', `Stack: ${config.stack.join(', ')}`)),
  row(picture('stats', '49%', statsAlt()), picture('languages', '49%', languagesAlt())),
  row(picture('streak', '100%', streakAlt())),
  row(picture('projects', '100%', 'Projects')),
  row(...projectCards.slice(0, 2)),
  row(...projectCards.slice(2)),
  row(...linkCards),
  row(picture('footer', '100%', 'git push origin main. Everything up-to-date.')),
].join('\n\n');
await writeFile(new URL('README.md', root), readme + '\n');

console.log(`Cards and README.md written${isSample ? ' (sample data)' : ''}${face.found ? '' : ` (placeholder face: add ${config.photo})`}.`);
