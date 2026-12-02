// Dateibasierter Speicher für Kundenanfragen (JSON, atomare Schreibvorgänge, serialisierte Zugriffe).
// Für ein kleines Unternehmen ausreichend; kann später durch eine Datenbank ersetzt werden.
import { readFile, writeFile, rename, mkdir, chmod } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export const STATUSES = Object.freeze(['neu', 'in Bearbeitung', 'erledigt', 'archiviert']);

export function createStore(dir) {
  const file = path.join(dir, 'inquiries.json');
  let cache = null;
  let queue = Promise.resolve();

  async function load() {
    if (cache) return cache;
    await mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      cache = JSON.parse(await readFile(file, 'utf8'));
      if (!Array.isArray(cache)) cache = [];
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      cache = [];
    }
    return cache;
  }
  async function persist() {
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(cache, null, 2), { mode: 0o600 });
    await rename(tmp, file);
    await chmod(file, 0o600).catch(() => {});
  }
  // Alle Schreibvorgänge nacheinander ausführen
  const serial = (fn) => (queue = queue.then(fn, fn));

  return {
    async list() { return [...(await load())].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
    async get(id) { return (await load()).find((x) => x.id === id) || null; },
    add(data) {
      return serial(async () => {
        await load();
        const item = { id: randomUUID(), createdAt: new Date().toISOString(), status: 'neu', note: '', ...data };
        cache.push(item);
        await persist();
        return item;
      });
    },
    update(id, patch) {
      return serial(async () => {
        await load();
        const item = cache.find((x) => x.id === id);
        if (!item) return null;
        if (patch.status !== undefined) item.status = patch.status;
        if (patch.note !== undefined) item.note = patch.note;
        if (patch.mail !== undefined) item.mail = patch.mail;
        item.updatedAt = new Date().toISOString();
        await persist();
        return item;
      });
    },
    remove(id) {
      return serial(async () => {
        await load();
        const before = cache.length;
        cache = cache.filter((x) => x.id !== id);
        if (cache.length === before) return false;
        await persist();
        return true;
      });
    }
  };
}
