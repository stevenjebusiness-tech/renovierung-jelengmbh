// Statischer Seitengenerator: setzt Seiten aus Partials zusammen, ergänzt SEO-Metadaten,
// strukturierte Daten, Sitemap und robots.txt und kopiert Assets nach dist/.
import { readFile, writeFile, mkdir, readdir, rm, cp, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
const config = JSON.parse(await readFile(path.join(root, 'site.config.json'), 'utf8'));
const siteUrl = (process.env.SITE_URL || config.siteUrl || '').replace(/\/+$/, '');
const warnings = [];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const todo = (label) => `<mark class="todo">[${esc(label)} – vor Veröffentlichung ergänzen]</mark>`;

// ---------- Kontext ----------
const c = config.company;
const ctx = {
  ...config,
  siteUrl,
  year: new Date().getFullYear(),
  license: Boolean(config.license34c.confirmed),
  hasPhone: Boolean(c.phone),
  hasEmail: Boolean(c.email),
  hasAddress: Boolean(c.street && c.zip && c.city),
  phoneHref: c.phone ? 'tel:' + c.phone.replace(/[^+\d]/g, '') : '',
  // Für Rechtstexte: vorhandene Werte oder deutlich markierte Platzhalter
  legal: {
    owner: c.owner ? esc(c.owner) : todo('Name'),
    legalForm: c.legalForm ? esc(c.legalForm) : todo('Rechtsform, z. B. Einzelunternehmen'),
    street: c.street ? esc(c.street) : todo('Straße und Hausnummer'),
    zipCity: c.zip && c.city ? esc(`${c.zip} ${c.city}`) : todo('PLZ und Ort'),
    phone: c.phone ? esc(c.phone) : todo('Telefonnummer'),
    email: c.email ? esc(c.email) : todo('E-Mail-Adresse'),
    vatId: c.vatId ? esc(c.vatId) : todo('USt-IdNr. gemäß § 27a UStG, falls vorhanden'),
    authority: config.license34c.authority ? esc(config.license34c.authority) : todo('zuständige Aufsichtsbehörde'),
    authorityAddress: config.license34c.authorityAddress ? esc(config.license34c.authorityAddress) : todo('Anschrift der Aufsichtsbehörde'),
    permitDate: config.license34c.permitDate ? esc(config.license34c.permitDate) : todo('Datum der Erlaubniserteilung')
  }
};
if (!siteUrl) warnings.push('siteUrl ist leer: Canonical-URLs, og:url und sitemap.xml werden erst mit eingetragener Domain erzeugt.');
if (!ctx.license) warnings.push('Erlaubnis nach § 34c GewO ist nicht als bestätigt eingetragen: Vermittlungsleistungen werden als "in Vorbereitung" gekennzeichnet.');
if (!ctx.hasAddress || !ctx.hasPhone || !ctx.hasEmail) warnings.push('Unternehmensangaben unvollständig: Impressum enthält markierte Platzhalter.');

// ---------- Mini-Template-Engine ----------
const get = (obj, key) => key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function render(tpl, data, partials, depth = 0) {
  if (depth > 10) throw new Error('Partial-Rekursion');
  tpl = tpl.replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, n) => {
    if (!(n in partials)) throw new Error('Partial fehlt: ' + n);
    return render(partials[n], data, partials, depth + 1);
  });
  // Bedingungen von innen nach außen auflösen
  const ifRe = /\{\{#(if|unless)\s+([\w.]+)\}\}((?:(?!\{\{#(?:if|unless)\s)[\s\S])*?)\{\{\/\1\}\}/;
  let m;
  while ((m = tpl.match(ifRe))) {
    const [all, kind, key, body] = m;
    const [yes, no = ''] = body.split('{{else}}');
    let truthy = Boolean(get(data, key));
    if (kind === 'unless') truthy = !truthy;
    tpl = tpl.replace(all, truthy ? yes : no);
  }
  tpl = tpl.replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_, k) => String(get(data, k) ?? ''));
  tpl = tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => esc(get(data, k)));
  return tpl;
}

// ---------- Assets ----------
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(path.join(src, 'assets'), path.join(dist, 'assets'), { recursive: true });
const fontDir = path.join(dist, 'assets', 'fonts');
await mkdir(fontDir, { recursive: true });
const nm = path.join(root, 'node_modules');
const fonts = [
  ['@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2', 'manrope-var.woff2'],
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff2', 'cormorant-500.woff2'],
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff2', 'cormorant-500-italic.woff2'],
  ['@fontsource/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff2', 'cormorant-600.woff2']
];
for (const [from, to] of fonts) await copyFile(path.join(nm, from), path.join(fontDir, to));

// Cache-Busting: ?v=<hash> für CSS/JS-Einstiegsdateien
const versions = {};
for (const f of ['css/main.css', 'css/admin.css', 'js/main.js', 'js/calculator.js', 'js/admin.js']) {
  const buf = await readFile(path.join(src, 'assets', f));
  versions[f.replace(/[/.]/g, '_')] = createHash('sha256').update(buf).digest('hex').slice(0, 10);
}
ctx.v = versions;

// ---------- Strukturierte Daten ----------
function orgSchema() {
  const o = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name: c.brand,
    description: 'Persönliche Begleitung beim Immobilienverkauf in Bochum, Gelsenkirchen und im Ruhrgebiet – Unterlagen, Organisation und Kommunikation aus einer Hand.',
    founder: { '@type': 'Person', name: c.owner, jobTitle: c.ownerTitle },
    areaServed: config.areaServed.map((n) => ({ '@type': n === 'Ruhrgebiet' ? 'Place' : 'City', name: n })),
    knowsLanguage: 'de'
  };
  if (siteUrl) { o.url = siteUrl + '/'; o.image = siteUrl + '/assets/img/og-image.jpg'; o.logo = siteUrl + '/assets/apple-touch-icon.png'; }
  if (c.phone) o.telephone = c.phone;
  if (c.email) o.email = c.email;
  if (ctx.hasAddress) o.address = { '@type': 'PostalAddress', streetAddress: c.street, postalCode: c.zip, addressLocality: c.city, addressCountry: 'DE' };
  return o;
}

// ---------- Seiten ----------
const partials = {};
for (const f of await readdir(path.join(src, 'partials'))) {
  partials[path.basename(f, '.html')] = await readFile(path.join(src, 'partials', f), 'utf8');
}
const sitemap = [];
for (const f of (await readdir(path.join(src, 'pages'))).filter((f) => f.endsWith('.html'))) {
  let raw = await readFile(path.join(src, 'pages', f), 'utf8');
  const metaMatch = raw.match(/^<!--meta\s*([\s\S]*?)-->\s*/);
  if (!metaMatch) throw new Error('Meta-Block fehlt in ' + f);
  const meta = JSON.parse(metaMatch[1]);
  raw = raw.slice(metaMatch[0].length);
  const slug = path.basename(f, '.html');
  const urlPath = slug === 'index' ? '/' : slug === '404' ? '/404.html' : `/${slug}/`;
  const schemas = [orgSchema()];
  if (meta.breadcrumb && siteUrl) {
    schemas.push({
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Startseite', item: siteUrl + '/' },
        { '@type': 'ListItem', position: 2, name: meta.breadcrumb, item: siteUrl + urlPath }
      ]
    });
  }
  if (meta.faq) {
    schemas.push({
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: meta.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
    });
  }
  const page = {
    ...ctx,
    page: { ...meta, slug, isHome: slug === 'index', urlPath, canonical: siteUrl ? siteUrl + urlPath : '', home: slug === 'index' ? '' : '/' },
    jsonld: meta.noindex ? '' : `<script type="application/ld+json">${JSON.stringify(schemas).replace(/</g, '\\u003c')}</script>`,
    faqHtml: meta.faq ? meta.faq.map(([q, a]) => `<details class="faq__item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n') : ''
  };
  const body = render(raw, page, partials);
  const html = render(partials[meta.layout || 'layout'], { ...page, content: body }, partials)
    .replace(/\n\s*\n+/g, '\n');
  const outFile = slug === 'index' ? path.join(dist, 'index.html') : slug === '404' ? path.join(dist, '404.html') : path.join(dist, slug, 'index.html');
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, html);
  if (!meta.noindex && slug !== '404') sitemap.push({ loc: urlPath, priority: meta.priority ?? 0.5 });
  console.log('✓', urlPath);
}

// ---------- robots.txt & sitemap.xml ----------
let robots = 'User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n';
if (siteUrl) {
  const today = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap
    .sort((a, b) => b.priority - a.priority)
    .map((s) => `  <url><loc>${siteUrl}${s.loc}</loc><lastmod>${today}</lastmod><priority>${s.priority.toFixed(1)}</priority></url>`)
    .join('\n')}\n</urlset>\n`;
  await writeFile(path.join(dist, 'sitemap.xml'), xml);
  robots += `\nSitemap: ${siteUrl}/sitemap.xml\n`;
}
await writeFile(path.join(dist, 'robots.txt'), robots);

if (warnings.length) {
  console.log('\nHinweise:');
  for (const w of warnings) console.log('  •', w);
}
console.log('\nBuild abgeschlossen → dist/');
