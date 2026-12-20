// Copie les pages statiques (vitrine + légales) dans dist/ après l'export PWA.
// N'écrase pas index.html, 404.html, sw.js ni le manifeste de l'app.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const pub = path.join(root, 'public');

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html introuvable — lancez d’abord `npm run build:web` jusqu’à la PWA.');
  process.exit(1);
}

const reserved = new Set(['index.html', '404.html', 'sw.js', 'manifest.webmanifest']);

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name);
    const dest = path.join(to, name);
    const stat = fs.statSync(src);
    if (stat.isDirectory()) copyTree(src, dest);
    else if (!reserved.has(path.relative(dist, dest).split(path.sep).join('/'))) {
      fs.copyFileSync(src, dest);
    }
  }
}

copyTree(pub, dist);

const iconSrc = path.join(root, 'assets', 'icon.png');
const iconDest = path.join(dist, 'site', 'icon.png');
if (fs.existsSync(iconSrc)) fs.copyFileSync(iconSrc, iconDest);

console.log('Pages statiques copiées : /site/, /privacy/, /support/, /terms/, /en/');
