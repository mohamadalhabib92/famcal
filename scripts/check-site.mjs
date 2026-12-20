// Vérifie que l'export Pages contient la PWA, la vitrine et les pages légales,
// et que chaque lien relatif des HTML générés pointe vers un fichier existant.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const base = (JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.experiments?.baseUrl || '').replace(/\/$/, '');

const required = [
  'index.html',
  '404.html',
  'manifest.webmanifest',
  'sw.js',
  'site/index.html',
  'site/en/index.html',
  'site/styles.css',
  'site/icon.png',
  'privacy/index.html',
  'support/index.html',
  'terms/index.html',
  'en/privacy/index.html',
  'en/support/index.html',
  'en/terms/index.html',
];

const htmlPages = required.filter((f) => f.endsWith('.html') && f !== '404.html');

function fail(msg) {
  console.error(msg);
  process.exitCode = 1;
}

if (!fs.existsSync(dist)) {
  console.error('dist/ introuvable. Lancez `npm run build:web`.');
  process.exit(1);
}

for (const rel of required) {
  if (!fs.existsSync(path.join(dist, rel))) fail(`Fichier manquant : ${rel}`);
}

const pwa = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
if (!pwa.includes('Familycal') && !pwa.includes('famcal')) fail('La PWA index.html ne ressemble plus à Familycal.');
if (fs.readFileSync(path.join(dist, 'site/index.html'), 'utf8').includes('serviceWorker')) {
  fail('La vitrine ne doit pas enregistrer le service worker de la PWA.');
}

const attrRe = /\s(?:href|src)=["']([^"']+)["']/gi;

function resolveLocal(fromFile, href) {
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return { external: href };
  const clean = href.split('#')[0].split('?')[0];
  if (!clean) return null;
  let target;
  if (clean.startsWith('/')) {
    const stripped = base && (clean === base || clean.startsWith(base + '/')) ? clean.slice(base.length) || '/' : clean;
    target = path.normalize(path.join(dist, stripped));
  } else {
    target = path.normalize(path.join(path.dirname(fromFile), clean));
  }
  if (!target.startsWith(dist)) return { broken: href, reason: 'hors de dist/' };
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
  else if (!path.extname(target) && fs.existsSync(target + '/index.html')) target = target + '/index.html';
  else if (!fs.existsSync(target) && fs.existsSync(path.join(target, 'index.html'))) target = path.join(target, 'index.html');
  if (!fs.existsSync(target)) return { broken: href, reason: 'introuvable' };
  return { ok: target };
}

let checked = 0;
for (const rel of htmlPages) {
  const file = path.join(dist, rel);
  if (!fs.existsSync(file)) continue;
  const html = fs.readFileSync(file, 'utf8');
  if (!/<html[^>]*lang="(fr|en)"/.test(html)) fail(`${rel} : attribut lang manquant`);
  if (/googletagmanager|google-analytics|gtag\(|facebook\.net|hotjar|segment\.com/i.test(html)) {
    fail(`${rel} : traceur détecté`);
  }
  if (/apps\.apple\.com|play\.google\.com/i.test(html)) fail(`${rel} : URL de store non vérifiée`);
  let match;
  attrRe.lastIndex = 0;
  while ((match = attrRe.exec(html))) {
    const href = match[1];
    const result = resolveLocal(file, href);
    checked += 1;
    if (result?.broken) fail(`${rel} : lien cassé ${href} (${result.reason})`);
  }
}

if (process.exitCode) {
  console.error('Vérification du site : échec.');
  process.exit(1);
}
console.log(`Vérification du site : ${required.length} fichiers, ${checked} liens, 0 cassé.`);
