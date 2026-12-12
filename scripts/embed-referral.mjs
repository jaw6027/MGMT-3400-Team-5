import { readFile } from 'node:fs/promises';

const directory = new URL('../public/referral-tracker/', import.meta.url);

function replace(source, marker, replacement) {
  if (!source.includes(marker)) throw new Error(`Missing referral tracker template marker: ${marker}`);
  return source.replace(marker, () => replacement);
}

export async function embedReferrals() {
  const [template, css, icon, core, app] = await Promise.all(
    ['index.html', 'styles.css', 'favicon.svg', 'core.js', 'app.js']
      .map(file => readFile(new URL(file, directory), 'utf8')),
  );
  const scripts = `${core}\n${app
    .replace(' Use “Reset local data” in About to try a fresh start.', '')
    .replace('Refresh or reset local data in About.', 'Reopen the demo after checking browser storage settings.')}`;

  // The frame inherits the export's policy and has no assets of its own to fetch.
  let html = template.replace(/^ *<meta http-equiv="Content-Security-Policy"[^>]*>\n/m, '');
  html = replace(html, 'href="favicon.svg"', `href="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}"`);
  html = replace(html, '<link rel="stylesheet" href="styles.css">', `<style>${css}</style>`);
  for (const file of ['core.js', 'app.js']) {
    html = replace(html, `  <script src="${file}" defer></script>\n`, '');
  }
  return replace(html, '</body>', `<script>${scripts.replace(/<\/script/gi, '<\\/script')}</script></body>`)
    // Relative links in a srcdoc resolve against the outer file. Stay inside the frame.
    .replaceAll('href="#', 'href="about:srcdoc#')
    .replace(/<section class="local-data-tools"[^>]*>.*?<\/section>/s, '<section id="local-data-tools" hidden></section>');
}
