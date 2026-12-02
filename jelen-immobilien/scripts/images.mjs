// Erzeugt responsive AVIF/WebP-Varianten der verwendeten Fotos sowie OG-Bild und Favicons.
// Aufruf: npm run images  (nur nötig, wenn Quellbilder geändert werden – Ergebnisse liegen in src/assets/img)
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const srcDir = path.join(root, '..', 'images'); // Projektfotos der Jelen GmbH (Kooperationspartner)
const outDir = path.join(root, 'src', 'assets', 'img');
await mkdir(outDir, { recursive: true });

// name: Ausgabename, file: Quelle, ratio: Breite/Höhe des Zuschnitts, position: sharp-Fokus
const photos = [
  { name: 'partner-vorher', file: 'ref-4.jpg', ratio: 4 / 5, position: 'centre', widths: [480, 800, 1100] },
  { name: 'partner-nachher', file: 'ref-1.jpg', ratio: 4 / 5, position: 'centre', widths: [480, 800, 1100] },
  { name: 'partner-bad', file: 'ref-5.jpg', ratio: 3 / 4, position: 'centre', widths: [400, 700] },
  { name: 'partner-terrasse', file: 'ref-9.jpg', ratio: 4 / 3, position: 'centre', widths: [480, 800] },
  { name: 'leistung-renovierung', file: 'ref-8.jpg', ratio: 4 / 3, position: 'top', widths: [480, 800, 1000] }
];

for (const p of photos) {
  const input = sharp(path.join(srcDir, p.file)).rotate();
  for (const w of p.widths) {
    const h = Math.round(w / p.ratio);
    const base = input.clone().resize(w, h, { fit: 'cover', position: p.position });
    await base.clone().avif({ quality: 52, effort: 6 }).toFile(path.join(outDir, `${p.name}-${w}.avif`));
    await base.clone().webp({ quality: 74 }).toFile(path.join(outDir, `${p.name}-${w}.webp`));
  }
  console.log('✓', p.name);
}

// Markenzeichen (Monogramm) als SVG – Basis für Favicon und OG-Bild
const mark = (size, bg = '#222923', fg = '#C5B59F') => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
<rect width="64" height="64" rx="${size > 64 ? 0 : 12}" fill="${bg}"/>
<path d="M16 26 L32 14 L48 26" fill="none" stroke="${fg}" stroke-width="2.2" stroke-linecap="square"/>
<path d="M36 22 V42 C36 48 31.5 51 26 50" fill="none" stroke="${fg}" stroke-width="3.4" stroke-linecap="square"/>
</svg>`;
await writeFile(path.join(root, 'src', 'assets', 'favicon.svg'), mark(64));
await sharp(Buffer.from(mark(512))).resize(180, 180).png().toFile(path.join(root, 'src', 'assets', 'apple-touch-icon.png'));
await sharp(Buffer.from(mark(512))).resize(32, 32).png().toFile(path.join(root, 'src', 'assets', 'favicon-32.png'));

const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#222923"/>
<g stroke="#C5B59F" stroke-opacity=".16" fill="none" stroke-width="1.5">
<path d="M760 630 V300 L880 210 L1000 300 V630"/><path d="M1000 630 V250 H1180 V630"/><path d="M640 630 V380 L700 335 L760 380"/>
<path d="M800 340 h40 v60 h-40z M920 340 h40 v60 h-40z M800 450 h40 v60 h-40z M920 450 h40 v60 h-40z M1030 290 h40 v50 h-40z M1110 290 h40 v50 h-40z M1030 380 h40 v50 h-40z M1110 380 h40 v50 h-40z"/>
</g>
<line x1="90" y1="150" x2="150" y2="150" stroke="#A18A64" stroke-width="2"/>
<text x="90" y="128" font-family="Georgia, serif" font-size="26" letter-spacing="9" fill="#C5B59F">JELEN IMMOBILIEN</text>
<text x="90" y="260" font-family="Georgia, serif" font-size="64" fill="#F5F2EB">Sie haben die Immobilie.</text>
<text x="90" y="340" font-family="Georgia, serif" font-size="64" font-style="italic" fill="#C5B59F">Wir kümmern uns um den Rest.</text>
<text x="90" y="520" font-family="Helvetica, Arial, sans-serif" font-size="24" letter-spacing="3" fill="#F5F2EB" fill-opacity=".75">BOCHUM · GELSENKIRCHEN · RUHRGEBIET</text>
</svg>`;
await sharp(Buffer.from(og)).jpeg({ quality: 84 }).toFile(path.join(outDir, 'og-image.jpg'));
console.log('✓ favicons, og-image');
