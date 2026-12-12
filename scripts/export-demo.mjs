import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { embedReferrals } from './embed-referral.mjs';

const root = new URL('../', import.meta.url);
const exportsDirectory = new URL('exports/', root);
const entryTag = '<script type="module" src="/src/entry.js"></script>';
const comparisonPath = './images/skirt-comparison.png';
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; frame-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'";

const [template, comparison, referrals] = await Promise.all([
  readFile(new URL('index.html', root), 'utf8'),
  readFile(new URL('public/images/skirt-comparison.png', root)),
  embedReferrals(),
]);
if (![entryTag, comparisonPath, '</head>'].every(marker => template.includes(marker))) {
  throw new Error('The CraftNDetail HTML template is missing a required export marker.');
}

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/offline-entry.js'],
  outdir: fileURLToPath(exportsDirectory),
  bundle: true,
  format: 'iife',
  minify: true,
  target: ['chrome100', 'firefox102', 'safari16.4'],
  loader: { '.png': 'dataurl' },
  define: { __CND_OFFLINE_REFERRALS__: JSON.stringify(referrals) },
  write: false,
});
const css = outputFiles.find(file => file.path.endsWith('.css')).text;
const javascript = outputFiles.find(file => file.path.endsWith('.js')).text;
const html = template
  .replace('</head>', () => `  <meta http-equiv="Content-Security-Policy" content="${policy}" />\n  <style>${css}</style>\n</head>`)
  .replaceAll(comparisonPath, `data:image/png;base64,${comparison.toString('base64')}`)
  .replace(entryTag, () => `<script>${javascript.replace(/<\/script/gi, '<\\/script')}</script>`);

await mkdir(exportsDirectory, { recursive: true });
await writeFile(new URL('CraftNDetail-demo.html', exportsDirectory), html);
console.log('Created exports/CraftNDetail-demo.html. Open it in a desktop browser.');
