import { readFile, mkdir, writeFile } from 'node:fs/promises';

// Bundle the demonstration into one downloadable file with no server required.
const root = new URL('../', import.meta.url);
let html = await readFile(new URL('index.html', root), 'utf8');
const css = (await readFile(new URL('src/style.css', root), 'utf8')) + '\n' + (await readFile(new URL('src/fitting.css', root), 'utf8'));
let javascript = (await readFile(new URL('src/main.js', root), 'utf8'))
  .replace("import { currentAccount } from './account.js';", 'const currentAccount = () => null;')
  .replace("import { initializeFitting } from './fitting.js';", '');
for (const [variable, filename] of [['teePhoto','tee'],['trousersPhoto','trousers'],['shirtPhoto','shirt'],['leggingsPhoto','leggings'],['styledOutfitsPhoto','styled-outfits'],['styledSinglesPhoto','styled-singles']]) {
  const base64 = (await readFile(new URL(`src/assets/${filename}.png`, root))).toString('base64');
  javascript = javascript.replace(`import ${variable} from './assets/${filename}.png';`, () => `const ${variable} = 'data:image/png;base64,${base64}';`);
}
javascript = javascript.replace("import { initializeCatalog, catalogRequestSummary, downloadCatalogRequest } from './catalog.js';", '');
const catalogData = (await readFile(new URL('src/catalog-data.js', root), 'utf8')).replaceAll('export const ', 'const ');
const catalog = (await readFile(new URL('src/catalog.js', root), 'utf8')).replace("import { serviceGroups, services } from './catalog-data.js';", '').replaceAll('export function ', 'function ');
javascript = javascript.replace("import { initializeServiceQuotes } from './service-quotes.js';", '');
const serviceQuotes = (await readFile(new URL('src/service-quotes.js', root), 'utf8')).replace('export function initializeServiceQuotes', 'function initializeServiceQuotes');
const appointmentTimes = (await readFile(new URL('src/appointment-times.js', root), 'utf8')).replace(/^export /gm, '');
const fitting = (await readFile(new URL('src/fitting.js', root), 'utf8'))
  .replace(/^import .* from '\.\/appointment-times\.js';\s*/m, '')
  .replace('export function initializeFitting', 'function initializeFitting');
javascript = [catalogData, catalog, appointmentTimes, fitting, serviceQuotes, javascript].join('\n');
const image = (await readFile(new URL('public/images/skirt-comparison.png', root))).toString('base64');
html = html.replace('</head>', () => `<style>${css}</style></head>`)
  .replaceAll('./images/skirt-comparison.png', `data:image/png;base64,${image}`)
  .replace('<script type="module" src="/src/entry.js"></script>', () => `<script>${javascript.replaceAll('</script', '<\\/script')}</script>`);
await mkdir(new URL('exports/', root), { recursive: true });
await writeFile(new URL('exports/CraftNDetail-demo.html', root), html);
console.log('Created exports/CraftNDetail-demo.html — download and open in a browser.');
