// Sicherheitsbausteine: Passwort-Hashing, Sitzungen, Rate-Limits, Formular-Token.
import { scrypt as _scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(_scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/** Format: scrypt$N$r$p$saltB64$hashB64 */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  try {
    const [algo, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = await scrypt(String(password), Buffer.from(saltB64, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** In-Memory-Sitzungen mit Leerlauf- und Maximaldauer */
export function createSessions({ idleMs = 2 * 60 * 60 * 1000, maxMs = 12 * 60 * 60 * 1000 } = {}) {
  const sessions = new Map();
  const sweep = () => {
    const now = Date.now();
    for (const [id, s] of sessions) if (now - s.last > idleMs || now - s.created > maxMs) sessions.delete(id);
  };
  setInterval(sweep, 10 * 60 * 1000).unref();
  return {
    create(user) {
      const id = randomBytes(32).toString('base64url');
      sessions.set(id, { user, created: Date.now(), last: Date.now() });
      return id;
    },
    get(id) {
      if (!id) return null;
      const s = sessions.get(id);
      if (!s) return null;
      const now = Date.now();
      if (now - s.last > idleMs || now - s.created > maxMs) { sessions.delete(id); return null; }
      s.last = now;
      return s;
    },
    destroy(id) { sessions.delete(id); }
  };
}

/** Sliding-Window-Rate-Limit je Schlüssel (z. B. IP) */
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, arr] of hits) {
      const kept = arr.filter((t) => now - t < windowMs);
      kept.length ? hits.set(k, kept) : hits.delete(k);
    }
  }, 60 * 1000).unref();
  return {
    check(key) {
      const now = Date.now();
      const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return { ok: false, retryAfter: Math.ceil((windowMs - (now - arr[0])) / 1000) }; }
      arr.push(now);
      hits.set(key, arr);
      return { ok: true };
    },
    reset(key) { hits.delete(key); }
  };
}

/** Signiertes Zeit-Token gegen automatisierte Formularübermittlungen (Mindest-Ausfüllzeit) */
export function createFormTokens(secret, { minAgeMs = 3000, maxAgeMs = 24 * 60 * 60 * 1000 } = {}) {
  const sign = (payload) => createHmac('sha256', secret).update(payload).digest('base64url');
  return {
    issue() {
      const payload = `${Date.now()}.${randomBytes(8).toString('base64url')}`;
      return `${payload}.${sign(payload)}`;
    },
    verify(token) {
      if (typeof token !== 'string') return { ok: false, reason: 'missing' };
      const parts = token.split('.');
      if (parts.length !== 3) return { ok: false, reason: 'format' };
      const payload = `${parts[0]}.${parts[1]}`;
      if (!safeEqual(sign(payload), parts[2])) return { ok: false, reason: 'signature' };
      const age = Date.now() - Number(parts[0]);
      if (!Number.isFinite(age) || age < 0) return { ok: false, reason: 'time' };
      if (age < minAgeMs) return { ok: false, reason: 'too-fast' };
      if (age > maxAgeMs) return { ok: false, reason: 'expired' };
      return { ok: true };
    }
  };
}
