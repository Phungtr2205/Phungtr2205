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
// simple-icons dropped these logos, so their paths come from its 12.0.0 release.
byName.set('c#', { path: 'M1.194 7.543v8.913c0 1.103.588 2.122 1.544 2.674l7.718 4.456a3.086 3.086 0 0 0 3.088 0l7.718-4.456a3.087 3.087 0 0 0 1.544-2.674V7.543a3.084 3.084 0 0 0-1.544-2.673L13.544.414a3.086 3.086 0 0 0-3.088 0L2.738 4.87a3.085 3.085 0 0 0-1.544 2.673Zm5.403 2.914v3.087a.77.77 0 0 0 .772.772.773.773 0 0 0 .772-.772.773.773 0 0 1 1.317-.546.775.775 0 0 1 .226.546 2.314 2.314 0 1 1-4.631 0v-3.087c0-.615.244-1.203.679-1.637a2.312 2.312 0 0 1 3.274 0c.434.434.678 1.023.678 1.637a.769.769 0 0 1-.226.545.767.767 0 0 1-1.091 0 .77.77 0 0 1-.226-.545.77.77 0 0 0-.772-.772.771.771 0 0 0-.772.772Zm12.35 3.087a.77.77 0 0 1-.772.772h-.772v.772a.773.773 0 0 1-1.544 0v-.772h-1.544v.772a.773.773 0 0 1-1.317.546.775.775 0 0 1-.226-.546v-.772H12a.771.771 0 1 1 0-1.544h.772v-1.543H12a.77.77 0 1 1 0-1.544h.772v-.772a.773.773 0 0 1 1.317-.546.775.775 0 0 1 .226.546v.772h1.544v-.772a.773.773 0 0 1 1.544 0v.772h.772a.772.772 0 0 1 0 1.544h-.772v1.543h.772a.776.776 0 0 1 .772.772Zm-3.088-2.315h-1.544v1.543h1.544v-1.543Z' });
byName.set('sql server', { path: 'M4.724 2.505s-.08.127-.004.315c.046.116.186.256.34.404 0 0 1.615 1.576 1.813 1.804.895 1.033 1.284 2.05 1.32 3.453.022.9-.151 1.692-.573 2.613-.756 1.649-2.35 3.468-4.81 5.49l.36-.12c.233-.173.548-.359 1.292-.766 1.713-.936 3.636-1.798 5.999-2.686 3.399-1.277 8.99-2.776 12.172-3.263l.331-.051-.05-.08c-.292-.452-.49-.731-.73-1.027-.697-.863-1.542-1.567-2.577-2.146-1.422-.797-3.267-1.416-5.6-1.88a67.93 67.93 0 00-2.191-.375 209.29 209.29 0 01-3.924-.64c-.425-.075-1.06-.181-1.481-.272a9.404 9.404 0 01-.961-.258c-.268-.105-.645-.207-.726-.515zm.936.909c.003-.002.063.017.137.042.136.046.316.1.526.159.146.04.307.084.479.127.218.056.399.104.401.107.024.027.391 1.198.516 1.647.048.172.084.315.081.318a.789.789 0 01-.09-.14c-.424-.746-1.097-1.505-1.874-2.116a3.104 3.104 0 01-.176-.144zm1.79.494c.018-.001.099.012.195.034.619.136 1.725.35 2.435.47.119.02.216.04.216.047a.348.348 0 01-.098.062c-.119.06-.602.349-.763.457-.403.27-.766.559-1.03.821a5.4 5.4 0 01-.197.192c-.003 0-.022-.062-.041-.137a12.09 12.09 0 00-.65-1.779 1.801 1.801 0 01-.071-.165c0-.001 0-.002.004-.002zm3.147.598c.02.007.06.13.129.404a6.05 6.05 0 01.153 1.977l-.012.038-.187-.06c-.388-.124-1.02-.31-1.562-.46a6.625 6.625 0 01-.56-.17c0-.022.449-.471.642-.642.369-.326 1.362-1.098 1.397-1.087zm.25.036c.011-.01 1.504.248 2.182.378.506.097 1.237.25 1.281.269.022.008-.054.05-.297.16-.96.432-1.672.82-2.38 1.293-.186.124-.341.226-.344.226-.004 0-.006-.104-.006-.23 0-.69-.139-1.387-.391-1.976a.688.688 0 01-.045-.12zm3.86.764c.011.011-.038.306-.08.48-.132.54-.482 1.344-.914 2.099a2.26 2.26 0 01-.152.246 1.499 1.499 0 01-.219-.115c-.422-.247-.9-.48-1.425-.697a4.588 4.588 0 01-.278-.12c-.024-.022 1.143-.795 1.762-1.166.495-.297 1.292-.741 1.306-.727zm.276.043c.033 0 .695.18 1.037.283.853.255 1.837.614 2.475.904l.265.12-.187.043c-1.561.36-2.9.773-4.188 1.296-.107.044-.2.08-.207.08a.911.911 0 01.075-.185c.388-.823.638-1.687.703-2.42.006-.067.018-.121.027-.121zm-6.58 1.512c.01-.01.514.108.789.185.413.116 1.292.41 1.292.433 0 .004-.097.089-.215.188-.475.397-.934.813-1.483 1.343a5.27 5.27 0 01-.308.285c-.007 0-.01-.023-.006-.05.083-.611.065-1.395-.05-2.193a1.29 1.29 0 01-.02-.19zm10.61.01c.007.008-.234.385-.384.6-.22.314-.537.726-1.261 1.637l-.954 1.202a9.418 9.418 0 01-.269.333c-.003 0-.05-.066-.103-.146a7.584 7.584 0 00-1.47-1.625 9.59 9.59 0 00-.27-.218.427.427 0 01-.074-.063c0-.01.617-.274 1.088-.466a37.02 37.02 0 012.778-.99c.442-.135.912-.27.919-.264zm.278.073a.93.93 0 01.207.1 12.274 12.274 0 012.428 1.824c.194.19.667.683.66.687l-.363.029c-1.53.115-3.486.44-5.37.893-.128.03-.238.056-.246.056-.007 0 .133-.14.311-.312 1.107-1.063 1.611-1.734 2.205-2.934.088-.178.163-.333.166-.342h.002zm-8.088.83c.051.01.523.23.879.408.325.163.818.426.843.449.003.003-.17.093-.386.201-.683.342-1.268.664-1.878 1.037-.175.107-.32.194-.325.194-.015 0-.01-.013.088-.191a7.702 7.702 0 00.738-2.002c.014-.062.03-.1.041-.097zm-.475.084c.01.01-.112.46-.19.7a9.092 9.092 0 01-.835 1.808l-.09.147-.203-.197a2.671 2.671 0 00-.676-.5 1.009 1.009 0 01-.176-.102c0-.03.62-.593 1.098-.998.343-.29 1.064-.867 1.072-.858zm2.888 1.188l.177.115c.407.264.888.619 1.255.924.206.172.605.53.687.616l.044.047-.294.082a53.8 53.8 0 00-4.45 1.424c-.167.061-.31.112-.32.112-.021 0-.042.019.333-.326.96-.883 1.807-1.856 2.44-2.802zm-.759.19c.009.009-.492.71-.789 1.106-.356.473-.99 1.265-1.426 1.78a8.769 8.769 0 01-.346.397c-.01.003-.015-.05-.016-.133 0-.44-.112-.91-.308-1.308-.083-.168-.097-.208-.08-.224.068-.062 1.127-.666 1.794-1.023.459-.246 1.163-.604 1.171-.595zm-4.59 1.125a3.988 3.988 0 01.812.518c.008.005-.087.083-.21.172-.345.249-.87.644-1.173.886-.32.255-.331.263-.295.207.24-.367.36-.574.486-.84.113-.236.224-.516.304-.76a.675.675 0 01.077-.183zm1.223.96c.017-.003.04.028.139.175.207.31.366.722.407 1.058l.008.073-.497.192c-.89.346-1.711.687-2.266.94-.155.072-.428.202-.607.292-.179.09-.325.16-.325.156 0-.004.112-.089.25-.188 1.087-.79 2.025-1.654 2.732-2.519.075-.092.144-.172.153-.178a.016.016 0 01.006-.002zm-.564.14c.015.014-.401.484-.681.77-.7.715-1.396 1.275-2.256 1.821-.108.069-.206.13-.22.138-.023.014.008-.022.386-.434.238-.259.42-.474.628-.743.136-.177.162-.202.362-.346.537-.388 1.767-1.221 1.781-1.207zM9.925 0c-.08-.01-1.371.455-2.2.791-1.123.457-1.996.894-2.534 1.272-.2.14-.452.393-.488.49a.356.356 0 00-.021.123l.488.46 1.158.37L9.087 4l3.153.542.032-.27-.028-.005-.415-.066-.085-.148a27.702 27.702 0 01-1.177-2.325 12.264 12.264 0 01-.53-1.465C9.969.02 9.962.005 9.925 0zm-.061.186h.005c.003.003.017.105.032.225.062.508.176 1 .354 1.53.134.4.136.377-.024.332-.37-.103-2.032-.388-3.234-.555a8.796 8.796 0 01-.357-.053c-.015-.015.867-.477 1.258-.66.501-.232 1.867-.8 1.966-.819zM6.362 1.814l.141.048c.772.262 2.706.632 3.775.72.12.01.222.021.225.024.003.003-.1.058-.228.122-.515.258-1.083.573-1.476.819-.115.072-.22.13-.235.129a4.868 4.868 0 01-.17-.027l-.144-.023-.365-.355c-.641-.62-1.141-1.1-1.335-1.28zm-.143.114l.511.638c.282.35.564.699.626.774.063.075.111.138.108.14-.014.011-.74-.13-1.125-.219a8.532 8.532 0 01-.803-.212l-.2-.064.001-.049c.003-.245.312-.607.836-.976zm4.352.869c.015.001.032.032.077.131.124.272.51 1.008.603 1.15.03.047.08.05-.433-.033-1.23-.198-1.629-.265-1.629-.273a.36.36 0 01.083-.054 7.13 7.13 0 001.107-.767l.175-.147c.006-.005.012-.008.017-.007zm4.309 8.408l-4.808 1.568-4.18 1.846-1.17.31c-.298.282-.613.568-.948.86-.37.321-.716.612-.98.822a7.46 7.46 0 00-.953.945c-.332.414-.592.854-.704 1.193-.2.61-.103 1.228.285 1.798.495.728 1.48 1.468 2.625 1.972.585.256 1.57.588 2.31.774 1.233.312 3.614.65 4.926.7.266.01.62.01.637-.002.028-.019.233-.405.47-.89.806-1.646 1.389-3.19 1.703-4.508.19-.799.338-1.863.434-3.125.027-.354.037-1.533.016-1.934a13.564 13.564 0 00-.183-1.706.435.435 0 01-.012-.15c.014-.01.059-.025.65-.197zm-1.1.645c.045 0 .16 1.114.191 1.82.006.151.005.247-.004.247-.028 0-.615-.345-1.032-.606a28.716 28.716 0 01-1.162-.772c-.035-.028-.031-.029.266-.131.505-.174 1.704-.558 1.742-.558zm-2.448.803c.03 0 .115.047.315.172.75.47 1.766 1.035 2.2 1.225.136.06.151.036-.16.247-.662.45-1.486.892-2.497 1.342a7.59 7.59 0 01-.331.142.989.989 0 01.043-.2c.245-.905.383-1.82.387-2.554.002-.362.002-.364.037-.373h.006zm-.504.193c.021.022.006.834-.02 1.056a9.206 9.206 0 01-.418 1.837c-.014.017-.511-.468-.676-.66a4.918 4.918 0 01-.669-.973c-.082-.162-.214-.484-.202-.493.056-.04 1.971-.78 1.985-.767zm-2.375.936c.004 0 .008.001.01.004a.881.881 0 01.056.131c.116.315.376.782.602 1.08a6.247 6.247 0 001.017 1.06c.023.02.03.016-.562.24a48.53 48.53 0 01-2.294.8c-.327.106-.604.195-.615.2-.033.011-.023-.009.073-.158.427-.666 1.073-1.97 1.435-2.892.062-.16.122-.32.133-.356.015-.052.031-.07.08-.092a.149.149 0 01.065-.017zm-.728.3c.01.009-.174.398-.356.751-.351.686-.739 1.361-1.253 2.185l-.182.288c-.018.027-.026.018-.082-.094a3.307 3.307 0 01-.28-.842 3.39 3.39 0 01.02-1.083c.047-.227.045-.222.152-.276.462-.237 1.966-.942 1.981-.929zm6.268.255v.154a20.106 20.106 0 01-.255 2.992 9.362 9.362 0 01-1.898-.782c-.354-.194-.865-.507-.85-.522.003-.004.154-.083.334-.177.714-.37 1.395-.77 1.988-1.166.222-.148.555-.389.629-.454zM4.981 15.41c.015 0 .011.028-.012.161a4.137 4.137 0 00-.041.39c-.03.532.057.924.32 1.46.074.15.132.274.129.276-.027.023-2.43.726-3.186.933l-.435.12c-.027.008-.029.002-.02-.06.083-.533.49-1.232 1.058-1.82.378-.39.68-.622 1.195-.915a30.782 30.782 0 01.992-.545zm5.669 1.015c.002-.002.091.045.197.107.777.449 1.86.87 2.783 1.081l.084.02-.115.063c-.482.268-2.071.929-3.694 1.537a68.82 68.82 0 00-.513.194.314.314 0 01-.082.027c0-.004.067-.132.149-.286.456-.852.91-1.887 1.144-2.605.023-.073.044-.135.047-.138zm-.578.19a1.39 1.39 0 01-.063.169 23.534 23.534 0 01-1.261 2.54 9.009 9.009 0 01-.252.433c-.005 0-.114-.066-.244-.145-.77-.472-1.452-1.052-1.9-1.617l-.064-.08.332-.091a23.616 23.616 0 003.19-1.103c.142-.06.26-.109.262-.106zm3.59 1.253c.001 0 .002.001.002.003 0 .08-.183.828-.336 1.37-.128.453-.236.808-.435 1.437a8.533 8.533 0 01-.168.504 15.004 15.004 0 01-3-.841 7.964 7.964 0 01-.639-.283c-.006-.007.213-.11.486-.23 1.655-.721 3.369-1.543 3.955-1.896a.432.432 0 01.135-.064zm-8.287.283c.009.009-.454.671-1.1 1.576l-.587.823c-.097.139-.245.358-.329.488l-.153.236-.162-.137c-.191-.16-.525-.501-.677-.69-.312-.389-.523-.798-.607-1.174-.038-.174-.04-.262-.003-.273a176.26 176.26 0 011.934-.455l1.3-.305c.209-.05.382-.09.384-.089zm.465.178l.117.131a6.763 6.763 0 001.706 1.394c.115.066.202.124.195.128a281.967 281.967 0 01-4.33 1.53.858.858 0 01-.072-.048l-.067-.048.105-.152c.34-.493.768-1.035 1.705-2.162zm2.9 2.073c.003-.003.165.054.362.128.473.177.844.292 1.347.418.617.155 1.51.31 2.038.354.08.006.122.016.11.024-.025.016-.56.194-.953.318a258.526 258.526 0 01-4.636 1.363c-.035.007-.157-.025-.157-.04 0-.009.087-.119.193-.246a22.027 22.027 0 001.476-1.984 56.9 56.9 0 01.22-.335zm-.642.018c.005.005-.253.418-.706 1.132-.192.301-.409.645-.483.762-.075.118-.184.298-.242.4l-.107.185-.054-.014c-.13-.035-1.049-.36-1.291-.456-.301-.12-.615-.264-.846-.389-.289-.156-.655-.388-.627-.397l1.105-.302c1.592-.434 2.473-.683 3.05-.864.109-.033.199-.059.2-.057zm4.523 1.061h.006c.015.038-.575 1.67-.79 2.188-.049.116-.066.145-.092.143a55.54 55.54 0 01-1.433-.2c-.906-.138-2.423-.403-2.806-.49l-.089-.02.543-.122c1.164-.262 1.723-.403 2.29-.577a16.544 16.544 0 002.138-.824c.113-.052.21-.093.233-.098Z' });
const ALIASES = { 'next.js': 'nextdotjs', 'node.js': 'nodedotjs', 'three.js': 'threedotjs', 'vue.js': 'vuedotjs', html: 'html5', email: null, 'asp.net core': 'dotnet', 'ef core': 'dotnet' };
const LINE_ICONS = {
  email: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 11v6M8 7.5v.1M12 17v-6M12 13c0-3 5-3 5 0v4"/>',
  location: '<path d="M12 21c-4-5-7-8-7-11.5a7 7 0 0 1 14 0c0 3.5-3 6.5-7 11.5z"/><circle cx="12" cy="9.5" r="2.5"/>',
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

  const role = clip(config.role, 54);
  const size = Math.min(44, Math.floor(816 / (textWidth(role, 1) + 0.7))); // long roles shrink to fit one line
  card.add(card.text(x0, 280, '$ whoami', { fill: t.muted, delay: 4.2 }));
  card.add(card.text(x0, 336, role, { size, weight: 700, delay: 4.6 }));
  card.add(`<g ${card.anim('fade', 4.6)}><rect class="cursor" x="${num(x0 + textWidth(role, size) + size * 0.2)}" y="${num(336 - size * 0.78)}" width="${num(size * 0.5)}" height="${num(size * 0.95)}" rx="3" fill="${t.squares[3]}"/></g>`);
  card.add(`<g ${card.anim('fade', 5)}>${logo('location', x0 - 3, 361, 24, t.squares[3])}</g>`);
  card.add(card.text(x0 + 30, 380, clip(config.location, 60), { size: 22, fill: t.muted, delay: 5 }));
  const css = extraCss(card) +
    '.cursor{animation:cursor 1s steps(1) infinite}@keyframes cursor{50%{opacity:0}}' +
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

// File names carry a hash of the card, so a changed card gets a new URL and is never served from cache.
// A ?v= query does not work: GitHub drops it when redirecting to the raw file.
const files = {};
async function write(name, draw) {
  for (const mode of ['light', 'dark']) {
    const svg = await draw(config.colors[mode], mode);
    const file = `${name}-${createHash('sha1').update(svg).digest('hex').slice(0, 8)}-${mode}.svg`;
    files[`${name}-${mode}`] = file;
    await writeFile(new URL(file, cardsDir), svg);
  }
}
const picture = (name, width, alt) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${files[`${name}-dark`]}"><img src="profile/cards/${files[`${name}-light`]}" width="${width}" alt="${esc(alt)}"></picture>`;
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
