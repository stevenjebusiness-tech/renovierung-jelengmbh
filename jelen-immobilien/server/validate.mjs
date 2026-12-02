// Serverseitige Validierung und Normalisierung der Kontaktanfragen.
export const ANLIEGEN = Object.freeze([
  'Immobilie verkaufen',
  'Immobilienverkauf vorbereiten',
  'Unterstützung bei Unterlagen und Organisation',
  'Renovierungspotenzial prüfen',
  'Allgemeine Beratung'
]);
export const OBJEKTTYPEN = Object.freeze([
  'Eigentumswohnung', 'Einfamilienhaus', 'Doppelhaushälfte / Reihenhaus', 'Mehrfamilienhaus', 'Grundstück', 'Sonstiges'
]);

// Steuerzeichen (außer Zeilenumbruch/Tab) entfernen, Unicode normalisieren, trimmen
const clean = (v, max, multiline = false) => {
  if (v == null) return '';
  let s = String(v).normalize('NFC');
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') : s.replace(/[\u0000-\u001F\u007F]/g, ' ');
  s = s.trim();
  if (!multiline) s = s.replace(/\s{2,}/g, ' ');
  return s.slice(0, max + 1); // +1, damit Überlänge erkannt wird
};

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const PHONE_RE = /^[+()\d\s/-]{6,40}$/;
const NAME_RE = /^[\p{L}\p{M}' .-]+$/u;

export function validateInquiry(body) {
  const errors = {};
  const data = {
    vorname: clean(body.vorname, 80),
    nachname: clean(body.nachname, 80),
    email: clean(body.email, 160).toLowerCase(),
    telefon: clean(body.telefon, 40),
    objekttyp: clean(body.objekttyp, 60),
    ort: clean(body.ort, 120),
    anliegen: clean(body.anliegen, 80),
    nachricht: clean(body.nachricht, 3000, true),
    datenschutz: body.datenschutz === 'ja' || body.datenschutz === true || body.datenschutz === 'on'
  };

  if (!data.vorname) errors.vorname = 'Bitte geben Sie Ihren Vornamen an.';
  else if (data.vorname.length > 80 || !NAME_RE.test(data.vorname)) errors.vorname = 'Bitte prüfen Sie Ihren Vornamen.';
  if (!data.nachname) errors.nachname = 'Bitte geben Sie Ihren Nachnamen an.';
  else if (data.nachname.length > 80 || !NAME_RE.test(data.nachname)) errors.nachname = 'Bitte prüfen Sie Ihren Nachnamen.';
  if (!data.email) errors.email = 'Bitte geben Sie Ihre E-Mail-Adresse an.';
  else if (data.email.length > 160 || !EMAIL_RE.test(data.email)) errors.email = 'Bitte prüfen Sie die E-Mail-Adresse.';
  if (data.telefon && !PHONE_RE.test(data.telefon)) errors.telefon = 'Bitte prüfen Sie die Telefonnummer.';
  if (data.objekttyp && !OBJEKTTYPEN.includes(data.objekttyp)) errors.objekttyp = 'Bitte wählen Sie einen gültigen Immobilientyp.';
  if (data.ort.length > 120) errors.ort = 'Bitte kürzen Sie die Ortsangabe.';
  if (!ANLIEGEN.includes(data.anliegen)) errors.anliegen = 'Bitte wählen Sie ein Anliegen.';
  if (data.nachricht.length < 10) errors.nachricht = 'Bitte schreiben Sie uns ein paar Worte (mindestens 10 Zeichen).';
  else if (data.nachricht.length > 3000) errors.nachricht = 'Die Nachricht ist zu lang (maximal 3.000 Zeichen).';
  if (!data.datenschutz) errors.datenschutz = 'Bitte bestätigen Sie die Kenntnisnahme der Datenschutzerklärung.';

  return { ok: Object.keys(errors).length === 0, errors, data };
}

/** Einfache Inhaltsheuristik gegen Spam: viele Links oder typische Muster */
export function looksLikeSpam(data) {
  const text = `${data.nachricht} ${data.ort}`;
  const links = (text.match(/https?:\/\/|www\./gi) || []).length;
  if (links > 2) return true;
  if (/\[url=|<a\s+href|\bviagra\b|\bcasino\b|\bcrypto(?:currency)?\s+invest/i.test(text)) return true;
  return false;
}
