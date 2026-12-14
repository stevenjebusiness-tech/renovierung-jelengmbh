// Admin-Bereich: Anmeldung, Übersicht und Verwaltung der Kundenanfragen.
// Alle Nutzerdaten werden ausschließlich per textContent eingefügt (kein innerHTML → kein XSS).
const $ = (s, r = document) => r.querySelector(s);
const views = { login: $('[data-view="login"]'), dash: $('[data-view="dash"]'), setup: $('[data-view="setup"]'), offline: $('[data-view="offline"]') };
const logoutBtn = $('[data-logout]');
let items = [];
let statuses = ['neu', 'in Bearbeitung', 'erledigt', 'archiviert'];
let selectedId = null;
let flash = '';

const api = async (path, { method = 'GET', body } = {}) => {
  const res = await fetch(`/api/admin${path}`, {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'X-Requested-With': 'jelen-admin', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { show('login'); throw new Error(data.message || 'Nicht angemeldet.'); }
  if (!res.ok) throw new Error(data.message || `Fehler ${res.status}`);
  return data;
};

function show(name) {
  Object.entries(views).forEach(([k, el]) => { el.hidden = k !== name; });
  logoutBtn.hidden = name !== 'dash';
  if (name === 'login') $('#a-user').focus();
}

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  children.flat().forEach((c) => c != null && node.append(c));
  return node;
};
const fmtDate = (iso) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

async function init() {
  try {
    const me = await api('/me');
    statuses = me.statuses || statuses;
    if (!me.configured) return show('setup');
    if (!me.authenticated) return show('login');
    $('[data-mail-status]').textContent = me.mail.enabled
      ? 'E-Mail-Benachrichtigung bei neuen Anfragen: aktiv.'
      : 'E-Mail-Benachrichtigung: nicht eingerichtet (SMTP-Zugangsdaten fehlen). Neue Anfragen erscheinen nur hier.';
    show('dash');
    await load();
  } catch (e) {
    if (!views.login.hidden) return;
    show('offline');
  }
}

async function load() {
  const data = await api('/inquiries');
  items = data.items;
  render();
}

function filtered() {
  const q = $('[data-search]').value.trim().toLowerCase();
  const f = $('[data-filter]').value;
  return items.filter((it) => {
    if (f === 'spam') { if (!it.spam) return false; }
    else if (it.spam) return false;
    if (f === 'aktiv' && !['neu', 'in Bearbeitung'].includes(it.status)) return false;
    if (f && f !== 'aktiv' && f !== 'spam' && it.status !== f) return false;
    if (!q) return true;
    return [it.vorname, it.nachname, it.email, it.ort, it.telefon, it.anliegen, it.nachricht].join(' ').toLowerCase().includes(q);
  });
}

function render() {
  const stats = $('[data-stats]');
  const real = items.filter((i) => !i.spam);
  stats.replaceChildren(
    ...[['Neu', real.filter((i) => i.status === 'neu').length], ['In Bearbeitung', real.filter((i) => i.status === 'in Bearbeitung').length], ['Gesamt', real.length]]
      .map(([label, n]) => el('div', { className: 'admin-stat' }, el('strong', { textContent: String(n) }), el('span', { textContent: label })))
  );
  const list = $('[data-list]');
  const rows = filtered();
  if (!rows.length) {
    list.replaceChildren(el('li', { className: 'admin-empty', textContent: 'Keine Anfragen in dieser Ansicht.' }));
  } else {
    list.replaceChildren(...rows.map((it) => {
      const btn = el('button', { type: 'button', className: 'admin-item' + (it.id === selectedId ? ' is-selected' : '') },
        el('span', { className: `admin-badge admin-badge--${it.status.replace(/\s/g, '-')}`, textContent: it.spam ? 'Spamverdacht' : it.status }),
        el('strong', { textContent: `${it.vorname} ${it.nachname}` }),
        el('span', { className: 'admin-item__meta', textContent: `${it.anliegen} · ${fmtDate(it.createdAt)}` }));
      btn.setAttribute('aria-current', String(it.id === selectedId));
      btn.addEventListener('click', () => { selectedId = it.id; render(); $('[data-detail]').focus?.(); });
      return el('li', {}, btn);
    }));
  }
  renderDetail();
}

function renderDetail() {
  const box = $('[data-detail]');
  const it = items.find((i) => i.id === selectedId);
  if (!it) { box.replaceChildren(el('p', { className: 'admin-muted', textContent: 'Wählen Sie links eine Anfrage aus.' })); return; }
  const row = (label, value, href) => value ? el('div', {}, el('dt', { textContent: label }), el('dd', {}, href ? el('a', { href, textContent: value }) : value)) : null;
  const select = el('select', { className: 'input', id: 'd-status' }, statuses.map((s) => el('option', { value: s, textContent: s, selected: s === it.status })));
  const note = el('textarea', { className: 'input', id: 'd-note', rows: 4, maxLength: 5000, value: it.note || '', placeholder: 'Interne Notiz (nur im Admin-Bereich sichtbar)' });
  const msg = el('p', { className: 'admin-msg', role: 'status', textContent: flash });
  flash = '';
  const save = el('button', { type: 'button', className: 'btn btn--primary btn--sm', textContent: 'Speichern' });
  const del = el('button', { type: 'button', className: 'btn btn--outline btn--sm admin-danger', textContent: 'Anfrage löschen' });
  save.addEventListener('click', async () => {
    try {
      const { item } = await api(`/inquiries/${it.id}`, { method: 'PATCH', body: { status: select.value, note: note.value } });
      Object.assign(it, item); flash = 'Gespeichert.'; render();
    } catch (e) { msg.textContent = e.message; }
  });
  del.addEventListener('click', async () => {
    if (!confirm(`Anfrage von ${it.vorname} ${it.nachname} endgültig löschen? Dies kann nicht rückgängig gemacht werden.`)) return;
    try {
      await api(`/inquiries/${it.id}`, { method: 'DELETE' });
      items = items.filter((x) => x.id !== it.id); selectedId = null; render();
    } catch (e) { msg.textContent = e.message; }
  });
  const mailSubject = encodeURIComponent('Ihre Anfrage bei JELEN Immobilien');
  box.replaceChildren(
    el('h2', { className: 'admin-detail__title', textContent: `${it.vorname} ${it.nachname}` }),
    el('p', { className: 'admin-muted', textContent: `Eingegangen am ${fmtDate(it.createdAt)}${it.mail ? ` · E-Mail-Benachrichtigung: ${it.mail}` : ''}${it.spam ? ' · Als Spamverdacht markiert' : ''}` }),
    el('dl', { className: 'admin-dl' },
      row('Anliegen', it.anliegen),
      row('E-Mail', it.email, `mailto:${it.email}?subject=${mailSubject}`),
      row('Telefon', it.telefon, it.telefon ? `tel:${it.telefon.replace(/[^+\d]/g, '')}` : null),
      row('Immobilientyp', it.objekttyp),
      row('Ort der Immobilie', it.ort),
      row('Einwilligung Datenschutz', it.consentAt ? fmtDate(it.consentAt) : '')),
    el('h3', { className: 'admin-sub', textContent: 'Nachricht' }),
    el('p', { className: 'admin-message', textContent: it.nachricht }),
    el('div', { className: 'admin-edit' },
      el('div', { className: 'field' }, el('label', { className: 'field__label', htmlFor: 'd-status', textContent: 'Status' }), select),
      el('div', { className: 'field' }, el('label', { className: 'field__label', htmlFor: 'd-note', textContent: 'Interne Notiz' }), note),
      el('div', { className: 'admin-actions' }, save, del), msg)
  );
}

$('[data-login-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const msg = $('[data-login-msg]');
  msg.textContent = '';
  const btn = form.querySelector('button');
  btn.disabled = true;
  try {
    await api('/login', { method: 'POST', body: { username: form.username.value, password: form.password.value } });
    form.reset();
    await init();
  } catch (err) {
    msg.textContent = err.message;
  } finally { btn.disabled = false; }
});
logoutBtn.addEventListener('click', async () => { try { await api('/logout', { method: 'POST' }); } finally { items = []; selectedId = null; show('login'); } });
$('[data-search]').addEventListener('input', render);
$('[data-filter]').addEventListener('change', render);
$('[data-refresh]').addEventListener('click', () => load().catch(() => {}));
init();
