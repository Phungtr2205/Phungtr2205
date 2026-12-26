// Builds a preview of README.md at GitHub's width and serves it on localhost.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';

const root = new URL('../', import.meta.url);
const readme = await readFile(new URL('README.md', root), 'utf8');

const images = {};
for (const [, path] of readme.matchAll(/(?:src|srcset)="(profile\/cards\/[^"]+-(?:light|dark)\.svg)"/g)) {
  images[path] = `data:image/svg+xml;base64,${(await readFile(new URL(path, root))).toString('base64')}`;
}
// Swap <picture> for plain images so the buttons below can choose the theme.
const body = readme.replace(/<picture><source [^>]*srcset="([^"]+)"><img src="([^"]+)"([^>]*)><\/picture>/g,
  (_, dark, light, rest) => `<img src="${images[light]}" data-light="${images[light]}" data-dark="${images[dark]}"${rest}>`);

const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Profile preview</title>
<style>body{margin:0;background:#fff;color:#1f2328;font:14px system-ui}body.dark{background:#0d1117;color:#e6edf3}
nav{display:flex;gap:8px;justify-content:center;padding:16px}main{max-width:846px;margin:auto;padding:0 8px 40px}p{margin:0 0 8px}button{padding:6px 14px}</style>
<nav><button onclick="show('light')">Light</button><button onclick="show('dark')">Dark</button><button onclick="show(mode)">Replay</button></nav>
<main>${body}</main>
<script>let mode;function show(m){mode=m;document.body.className=m;for(const i of document.images){i.src='';i.src=i.dataset[m]}}
show(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')</script>`;

await mkdir(new URL('profile/data/', root), { recursive: true });
await writeFile(new URL('profile/data/preview.html', root), html);

if (!process.argv.includes('--build-only')) {
  createServer((req, res) => res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html))
    .listen(4173, '127.0.0.1', () => console.log('Preview: http://localhost:4173'));
}
