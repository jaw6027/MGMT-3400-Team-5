import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { previewPassword } from './account-preview-api.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const exportFolder = join(root, 'exports');
const basename = 'CraftNDetail-account-preview';
const htmlPath = join(exportFolder, basename + '.html');
const zipPath = join(root, 'downloads', basename + '.zip');
let useWebP = true;

async function imageURL(path) {
  if (useWebP) {
    const result = spawnSync('ffmpeg', [
      '-v', 'error', '-threads', '1', '-filter_threads', '1', '-i', path,
      '-vf', 'scale=min(1200\\,iw):-2', '-frames:v', '1', '-c:v', 'libwebp',
      '-quality', '87', '-f', 'webp', 'pipe:1',
    ], { maxBuffer: 8 * 1024 * 1024 });
    if (result.status === 0 && result.stdout.length) {
      return 'data:image/webp;base64,' + result.stdout.toString('base64');
    }
    useWebP = false;
    console.log('WebP encoding unavailable. Embedding the original PNG images.');
  }
  return 'data:image/png;base64,' + (await readFile(path)).toString('base64');
}

function replaceMarkup(source, marker, replacement) {
  if (!source.includes(marker)) throw Error(`Missing template marker: ${marker}`);
  return source.replace(marker, () => replacement);
}

const previewAssets = {
  name: 'account-preview-assets',
  setup(plugin) {
    // The shared workflow generates record IDs in both Node and the preview.
    plugin.onResolve({ filter: /^node:crypto$/ }, () => ({ path: 'crypto', namespace: 'preview' }));
    plugin.onLoad({ filter: /^crypto$/, namespace: 'preview' }, () => ({
      contents: 'export const randomUUID = () => globalThis.crypto.randomUUID();',
    }));
    plugin.onLoad({ filter: /[\\/]src[\\/]account\.js$/ }, async ({ path }) => ({
      contents: replaceMarkup(
        await readFile(path, 'utf8'),
        "BroadcastChannel('craftndetail-session')",
        "BroadcastChannel('craftndetail-preview-session')",
      ),
      loader: 'js',
      resolveDir: dirname(path),
    }));
    plugin.onLoad({ filter: /\.png$/ }, async ({ path }) => ({
      contents: `export default ${JSON.stringify(await imageURL(path))};`,
      loader: 'js',
    }));
  },
};

const entry = `
import './src/style.css';
import './src/fitting.css';
import { initializeAccount, showAccountStartupError } from './src/account.js';
import { installPreviewApi, previewCustomers, previewPassword } from './scripts/account-preview-api.js';

installPreviewApi();

const quickStart = document.getElementById('preview-quick-start');
quickStart.addEventListener('click', async () => {
  quickStart.disabled = true;
  const message = document.getElementById('preview-error');
  message.textContent = '';
  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: previewCustomers[0], password: previewPassword }),
    });
    if (!response.ok) throw Error((await response.json()).error);
    history.replaceState(null, '', '#fitting');
    location.reload();
  } catch (error) {
    message.textContent = error.message || 'The practice account could not be opened.';
    quickStart.disabled = false;
  }
});

async function start() {
  if (!await initializeAccount()) return;
  await import('./src/main.js');
  if (location.hash === '#fitting') document.querySelector('nav [data-page="fitting"]').click();
}

start().catch(showAccountStartupError);
`;

const { outputFiles } = await build({
  stdin: { contents: entry, sourcefile: 'account-preview.js', resolveDir: root },
  plugins: [previewAssets],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome100', 'firefox102', 'safari16.4'],
  outdir: exportFolder,
  write: false,
});

const css = outputFiles.find(file => file.path.endsWith('.css')).text;
const javascript = outputFiles.find(file => file.path.endsWith('.js')).text;
const image = await imageURL(join(root, 'public', 'images', 'skirt-comparison.png'));
const source = await readFile(join(root, 'index.html'), 'utf8');
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";
const password = previewPassword.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const replacements = [
  ['<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${policy}">`],
  ['</head>', `<style>${css}
#preview-quick-start { margin-top: 20px; max-width: 270px; }
.preview-account-help { margin: 12px 0 0; overflow-wrap: anywhere; }
.demo-banner .preview-notice { display: inline; margin-left: 12px; color: inherit; font-weight: 700; }
@media (max-width: 620px) { .demo-banner .preview-notice { display: block; margin: 4px 0 0; } }
</style></head>`],
  ['CraftNDetail · Tailoring & wardrobe studio <span id="demo-notice" hidden>',
    'CraftNDetail <span class="preview-notice">Interactive preview · Use fictional details</span> <span id="demo-notice" hidden>'],
  ['<p>Book a fitting, keep your measurements in one place, and follow the work on your garments.</p>',
    '<p>Explore appointments, measurements, and fitting requests with a fictional customer account.</p><button type="button" class="primary" id="preview-quick-start">Try as a customer <span aria-hidden="true">→</span></button><p id="preview-error" class="fit-error" role="alert"></p>'],
  ['<div class="account-options" aria-label="Account options">',
    `<p class="field-note preview-account-help">Practice accounts and records stay in this browser. Use an <strong>@example.test</strong> address and a made-up password to create one. The shared preview employee password is <code>${password}</code>.</p><div class="account-options" aria-label="Account options">`],
  ['<script type="module" src="/src/entry.js"></script>',
    `<script>${javascript.replaceAll('</script', '<\\/script')}</script>`],
];

let html = source.replaceAll('./images/skirt-comparison.png', image);
for (const [marker, replacement] of replacements) html = replaceMarkup(html, marker, replacement);
await mkdir(exportFolder, { recursive: true });
await writeFile(htmlPath, html);

const zipScript = `
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import sys

html, destination = map(Path, sys.argv[1:])
destination.parent.mkdir(exist_ok=True)
content = html.read_bytes()
with TemporaryDirectory(dir=destination.parent) as directory:
    candidate = Path(directory) / destination.name
    with ZipFile(candidate, "w") as archive:
        archive.writestr(ZipInfo(html.name), content, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(candidate) as archive:
        assert archive.namelist() == [html.name]
        assert archive.read(html.name) == content
    candidate.replace(destination)
`;

execFileSync('python3', ['-c', zipScript, htmlPath, zipPath], { stdio: 'inherit' });
console.log(`Created and verified downloads/${basename}.zip.`);
