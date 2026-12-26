// Fails if any card is not valid SVG or breaks GitHub's rules.
import { readdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';

const dir = new URL('cards/', import.meta.url);
const files = (await readdir(dir)).filter((f) => f.endsWith('.svg'));
let bad = 0;
for (const file of files) {
  const svg = await readFile(new URL(file, dir), 'utf8');
  const problems = [];
  try { await sharp(Buffer.from(svg)).png().toBuffer(); } catch (e) { problems.push(e.message); }
  if (/<script|<foreignObject|\son\w+="|:hover/.test(svg)) problems.push('script or hover');
  if (/(href="(?!#)|url\((?!#|data:))/.test(svg)) problems.push('outside file');
  if (/NaN|undefined/.test(svg.replace(/base64,[^)]+/g, ''))) problems.push('NaN or undefined');
  if (problems.length) { bad++; console.error(`${file}: ${problems.join(', ')}`); }
}
console.log(`${files.length - bad}/${files.length} cards OK.`);
process.exit(bad || !files.length ? 1 : 0);
