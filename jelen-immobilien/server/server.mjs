// JELEN Immobilien – schlanker Node.js-Server (ohne Framework)
// Liefert die statische Website aus dist/ aus und stellt die APIs für Kontaktformular und Admin-Bereich bereit.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { validateInquiry, looksLikeSpam } from './validate.mjs';
import { createStore, STATUSES } from './store.mjs';
import { createMailer } from './mailer.mjs';
import { verifyPassword, safeEqual, createSessions, createRateLimiter, createFormTokens } from './security.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(root, 'dist');
const env = process.env;
const PORT = Number(env.PORT || 3000);
const HOST = env.HOST || '0.0.0.0';
const TRUST_PROXY = env.TRUST_PROXY === '1';
const FORCE_HTTPS = env.FORCE_HTTPS === '1';
const PROD = env.NODE_ENV === 'production';
const ADMIN_USER = env.ADMIN_USER || 'admin';
const ADMIN_HASH = env.ADMIN_PASSWORD_HASH || '';
const COOKIE = 'jelen_sid';

if (!env.FORM_SECRET) console.warn('[hinweis] FORM_SECRET nicht gesetzt – es wird ein zufälliger Schlüssel pro Serverstart verwendet.');
if (!ADMIN_HASH) console.warn('[hinweis] ADMIN_PASSWORD_HASH nicht gesetzt – der Admin-Bereich ist deaktiviert. Hash erzeugen: npm run hash-password');

const store = createStore(path.resolve(root, env.DATA_DIR || 'data'));
const mailer = createMailer(env);
if (!mailer.enabled) console.warn(`[hinweis] E-Mail-Benachrichtigung nicht eingerichtet (fehlend: ${mailer.missing.join(', ')}).`);
const sessions = createSessions();
const formTokens = createFormTokens(env.FORM_SECRET || randomBytes(32).toString('hex'));
const usedTokens = new Map(); // Token → Ablaufzeit (verhindert Wiederverwendung)
setInterval(() => { const now = Date.now(); for (const [t, exp] of usedTokens) if (exp < now) usedTokens.delete(t); }, 10 * 60 * 1000).unref();
const attemptLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 }); // alle Versuche
const contactLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 5 }); // gespeicherte Anfragen
const contactDayLimiter = createRateLimiter({ windowMs: 24 * 60 * 60 * 1000, max: 20 });
const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
const loginGlobalLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 50 });

// ---------- Hilfsfunktionen ----------
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "form-action 'self'", "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'"
].join('; ');

function securityHeaders(res, secure) {
  res.setHeader('Content-Security-Policy', secure ? `${CSP}; upgrade-insecure-requests` : CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

const clientIp = (req) => (TRUST_PROXY && req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress || 'unknown');
const isSecure = (req) => req.socket.encrypted || (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');

function json(res, status, body, extra = {}) {
  const buf = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store', ...extra });
  res.end(buf);
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

async function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const type = String(req.headers['content-type'] || '').split(';')[0].trim();
      try {
        if (type === 'application/json') resolve(raw ? JSON.parse(raw) : {});
        else if (type === 'application/x-www-form-urlencoded') resolve(Object.fromEntries(new URLSearchParams(raw)));
        else reject(Object.assign(new Error('unsupported'), { status: 415 }));
      } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

// Same-Origin-Prüfung für zustandsändernde Anfragen (CSRF-Schutz zusätzlich zu SameSite=Strict)
function sameOrigin(req) {
  const origin = req.headers.origin || req.headers.referer;
  if (!origin) return true; // ältere Clients ohne Origin – zusätzlich durch Cookie-SameSite geschützt
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

const wantsJson = (req) => String(req.headers.accept || '').includes('application/json') || String(req.headers['content-type'] || '').startsWith('application/json');

function htmlPage(title, bodyHtml) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} | JELEN Immobilien</title><link rel="stylesheet" href="/assets/css/main.css"></head><body><main class="container notfound"><p class="eyebrow">JELEN Immobilien</p>${bodyHtml}</main></body></html>`;
}
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- Kontakt-API ----------
async function handleContact(req, res) {
  const ip = clientIp(req);
  const asJson = wantsJson(req);
  const fail = (status, message, errors, refreshToken = false) => {
    if (asJson) return json(res, status, { ok: false, message, errors, refreshToken });
    const list = errors ? `<ul class="prose">${Object.values(errors).map((e) => `<li>${escHtml(e)}</li>`).join('')}</ul>` : '';
    const html = htmlPage('Anfrage nicht gesendet', `<h1 class="page-hero__title">Ihre Anfrage wurde nicht gesendet.</h1><p class="page-hero__lead">${escHtml(message)}</p>${list}<p><a class="btn btn--primary" href="/#kontakt">Zurück zum Formular</a></p>`);
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  };

  if (!sameOrigin(req)) return fail(403, 'Ungültige Herkunft der Anfrage.');
  const tooMany = (r) => { res.setHeader('Retry-After', String(r.retryAfter)); return fail(429, 'Zu viele Anfragen in kurzer Zeit. Bitte versuchen Sie es später erneut.'); };
  const attempt = attemptLimiter.check(ip);
  if (!attempt.ok) return tooMany(attempt);

  let body;
  try { body = await readBody(req); } catch (e) { return fail(e.status || 400, 'Die Anfrage konnte nicht verarbeitet werden.'); }

  // Honeypot: Bots füllen das versteckte Feld aus → scheinbarer Erfolg, nichts wird gespeichert
  if (body.website) return asJson ? json(res, 200, { ok: true }) : redirect(res, '/anfrage-gesendet/');

  const tok = formTokens.verify(body.token);
  if (!tok.ok || usedTokens.has(body.token)) {
    const msg = tok.reason === 'too-fast' ? 'Das Formular wurde sehr schnell abgeschickt. Bitte warten Sie einen Moment und senden Sie es erneut.' : 'Die Sitzung des Formulars ist abgelaufen. Bitte senden Sie das Formular erneut.';
    return fail(400, msg, undefined, true);
  }

  const { ok, errors, data } = validateInquiry(body);
  if (!ok) return fail(422, 'Einige Angaben sind unvollständig oder ungültig.', errors);
  const limit = contactLimiter.check(ip);
  if (!limit.ok) return tooMany(limit);
  const dayLimit = contactDayLimiter.check(ip);
  if (!dayLimit.ok) return tooMany(dayLimit);
  usedTokens.set(body.token, Date.now() + 24 * 60 * 60 * 1000);

  const spam = looksLikeSpam(data);
  const { datenschutz, ...fields } = data;
  const item = await store.add({ ...fields, consentAt: new Date().toISOString(), spam, mail: null });
  if (!spam) {
    mailer.notify(item).then((r) => store.update(item.id, { mail: r.sent ? 'gesendet' : r.reason })).catch(() => {});
  }
  console.log(`[kontakt] neue Anfrage ${item.id}${spam ? ' (Spamverdacht)' : ''}`);
  return asJson ? json(res, 201, { ok: true }) : redirect(res, '/anfrage-gesendet/');
}

function redirect(res, location, status = 303) {
  res.writeHead(status, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

// ---------- Admin-API ----------
function cookieHeader(req, value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isSecure(req) || PROD ? '; Secure' : ''}`;
}
function requireAdmin(req, res) {
  const s = sessions.get(parseCookies(req)[COOKIE]);
  if (!s) { json(res, 401, { ok: false, message: 'Nicht angemeldet.' }); return null; }
  return s;
}
function requireCsrf(req, res) {
  if (req.headers['x-requested-with'] !== 'jelen-admin' || !sameOrigin(req)) { json(res, 403, { ok: false, message: 'Ungültige Anfrage.' }); return false; }
  return true;
}

async function handleAdmin(req, res, url) {
  const route = url.pathname.replace(/^\/api\/admin/, '');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (route === '/login' && req.method === 'POST') {
    if (!requireCsrf(req, res)) return;
    if (!ADMIN_HASH) return json(res, 503, { ok: false, message: 'Der Admin-Zugang ist noch nicht eingerichtet (ADMIN_PASSWORD_HASH fehlt).' });
    const ip = clientIp(req);
    const l = loginLimiter.check(ip);
    const g = loginGlobalLimiter.check('all');
    if (!l.ok || !g.ok) return json(res, 429, { ok: false, message: 'Zu viele Anmeldeversuche. Bitte warten Sie 15 Minuten.' }, { 'Retry-After': String((l.ok ? g : l).retryAfter) });
    let body;
    try { body = await readBody(req, 4096); } catch (e) { return json(res, e.status || 400, { ok: false, message: 'Ungültige Anfrage.' }); }
    const userOk = safeEqual(String(body.username || ''), ADMIN_USER);
    const passOk = await verifyPassword(String(body.password || ''), ADMIN_HASH); // immer ausführen (Timing)
    if (!userOk || !passOk) return json(res, 401, { ok: false, message: 'Benutzername oder Passwort ist falsch.' });
    loginLimiter.reset(ip);
    const sid = sessions.create(ADMIN_USER);
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, sid, 12 * 60 * 60) });
  }

  if (route === '/logout' && req.method === 'POST') {
    if (!requireCsrf(req, res)) return;
    sessions.destroy(parseCookies(req)[COOKIE]);
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
  }

  if (route === '/me' && req.method === 'GET') {
    const s = sessions.get(parseCookies(req)[COOKIE]);
    return json(res, 200, { ok: true, authenticated: Boolean(s), configured: Boolean(ADMIN_HASH), user: s?.user || null, mail: { enabled: mailer.enabled }, statuses: STATUSES });
  }

  if (route === '/inquiries' && req.method === 'GET') {
    if (!requireAdmin(req, res)) return;
    return json(res, 200, { ok: true, items: await store.list() });
  }

  const m = route.match(/^\/inquiries\/([0-9a-f-]{36})$/);
  if (m) {
    if (!requireAdmin(req, res) || !requireCsrf(req, res)) return;
    if (req.method === 'PATCH') {
      let body;
      try { body = await readBody(req, 16 * 1024); } catch (e) { return json(res, e.status || 400, { ok: false, message: 'Ungültige Anfrage.' }); }
      const patch = {};
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) return json(res, 422, { ok: false, message: 'Ungültiger Status.' });
        patch.status = body.status;
      }
      if (body.note !== undefined) patch.note = String(body.note).slice(0, 5000);
      const item = await store.update(m[1], patch);
      return item ? json(res, 200, { ok: true, item }) : json(res, 404, { ok: false, message: 'Anfrage nicht gefunden.' });
    }
    if (req.method === 'DELETE') {
      const done = await store.remove(m[1]);
      return done ? json(res, 200, { ok: true }) : json(res, 404, { ok: false, message: 'Anfrage nicht gefunden.' });
    }
  }
  return json(res, 404, { ok: false, message: 'Nicht gefunden.' });
}

// ---------- Statische Dateien ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml']);
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const compressedCache = new Map();

async function resolveFile(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  if (p.includes('\0')) return null;
  const full = path.normalize(path.join(DIST, p));
  if (!full.startsWith(DIST)) return null;
  try {
    const s = await stat(full);
    if (s.isDirectory()) {
      if (!p.endsWith('/')) return { redirect: p + '/' };
      const idx = path.join(full, 'index.html');
      return { file: idx, stat: await stat(idx) };
    }
    return { file: full, stat: s };
  } catch { return null; }
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  let found = await resolveFile(url.pathname);
  if (found?.redirect) return redirect(res, found.redirect + url.search, 301);
  let status = 200;
  if (!found) { status = 404; found = { file: path.join(DIST, '404.html'), stat: await stat(path.join(DIST, '404.html')) }; }
  const ext = path.extname(found.file);
  const type = TYPES[ext] || 'application/octet-stream';
  const headers = { 'Content-Type': type, Vary: 'Accept-Encoding' };

  if (ext === '.html') headers['Cache-Control'] = 'no-cache';
  else if (url.searchParams.has('v')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  else if (['.woff2', '.avif', '.webp', '.png', '.jpg', '.svg', '.ico'].includes(ext)) headers['Cache-Control'] = 'public, max-age=2592000';
  else headers['Cache-Control'] = 'public, max-age=3600';
  if (url.pathname.startsWith('/admin')) headers['X-Robots-Tag'] = 'noindex, nofollow';

  const accept = String(req.headers['accept-encoding'] || '');
  const enc = accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : null;

  if (COMPRESSIBLE.has(ext)) {
    let buf = await readFile(found.file);
    const dynamic = ext === '.html' && buf.includes('__FORM_TOKEN__');
    if (dynamic) buf = Buffer.from(buf.toString('utf8').replaceAll('__FORM_TOKEN__', formTokens.issue()));
    if (enc) {
      const key = `${found.file}:${found.stat.mtimeMs}:${enc}`;
      let out = !dynamic && compressedCache.get(key);
      if (!out) {
        out = enc === 'br' ? await brotli(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: dynamic ? 5 : 11 } }) : await gzip(buf, { level: 9 });
        if (!dynamic) compressedCache.set(key, out);
      }
      headers['Content-Encoding'] = enc;
      buf = out;
    }
    headers['Content-Length'] = buf.length;
    res.writeHead(status, headers);
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }
  headers['Content-Length'] = found.stat.size;
  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();
  createReadStream(found.file).pipe(res);
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  const secure = isSecure(req);
  securityHeaders(res, secure);
  try {
    if (FORCE_HTTPS && !secure) return redirect(res, `https://${req.headers.host}${req.url}`, 301);
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/api/form-token' && req.method === 'GET') return json(res, 200, { token: formTokens.issue() });
    if (url.pathname === '/api/contact') {
      if (req.method !== 'POST') return json(res, 405, { ok: false, message: 'Methode nicht erlaubt.' }, { Allow: 'POST' });
      return await handleContact(req, res);
    }
    if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, url);
    if (url.pathname.startsWith('/api/')) return json(res, 404, { ok: false, message: 'Nicht gefunden.' });
    return await serveStatic(req, res, url);
  } catch (err) {
    console.error('[fehler]', err);
    if (!res.headersSent) json(res, 500, { ok: false, message: 'Interner Fehler. Bitte versuchen Sie es später erneut.' });
    else res.end();
  }
});
server.headersTimeout = 15000;
server.requestTimeout = 20000;

server.listen(PORT, HOST, () => console.log(`JELEN Immobilien läuft auf http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
