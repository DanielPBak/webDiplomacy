// Bundles the tool into a single self-contained HTML file: dist/equilibrium.html.
// Usage: node scripts/build.mjs   (run from tools/equilibrium)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const tool = join(here, '..');
const res = join(tool, '..', '..', 'variants', 'Classic', 'resources');
const png = f => 'data:image/png;base64,' + readFileSync(join(res, f)).toString('base64');

const modules = ['map-data.js', 'map.js', 'orders.js', 'adjudicator.js', 'elimination.js', 'sample.js', 'app.js'];
const strip = src => src
  .replace(/^import[\s\S]*?from\s+'[^']+';[ \t]*\n/gm, '')
  .replace(/^export (?=(const|function|class|let) )/gm, '');
let js = `const MAP_PNG = ${JSON.stringify(png('map.png'))};\nconst NAMES_PNG = ${JSON.stringify(png('mapNames.png'))};\n`;
for (const m of modules) js += `\n// ---- ${m}\n` + strip(readFileSync(join(tool, 'src', m), 'utf8'));
if (/^\s*(import|export)\b/m.test(js)) throw new Error('unbundled import/export left in output');

const page = readFileSync(join(tool, 'src', 'page.html'), 'utf8');
const out = page.replace('/*__APP__*/', () => `{\n${js}\n}`);
mkdirSync(join(tool, 'dist'), { recursive: true });
writeFileSync(join(tool, 'dist', 'equilibrium.html'), out);
console.log('wrote dist/equilibrium.html', Math.round(out.length / 1024), 'KiB');
