import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateInquiry, looksLikeSpam } from '../server/validate.mjs';

const ok = { vorname: 'Anna', nachname: 'Müller-Lüdenscheidt', email: 'anna@example.org', anliegen: 'Immobilie verkaufen', nachricht: 'Ich möchte meine Wohnung verkaufen.', datenschutz: 'ja' };

test('gültige Anfrage', () => {
  const r = validateInquiry(ok);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});
test('Pflichtfelder', () => {
  const r = validateInquiry({});
  assert.deepEqual(Object.keys(r.errors).sort(), ['anliegen', 'datenschutz', 'email', 'nachname', 'nachricht', 'vorname']);
});
test('ungültige Werte', () => {
  const r = validateInquiry({ ...ok, email: 'kein@', telefon: 'abc', anliegen: 'Hack', objekttyp: 'Schloss', vorname: '<script>' });
  assert.ok(r.errors.email && r.errors.telefon && r.errors.anliegen && r.errors.objekttyp && r.errors.vorname);
});
test('Überlänge', () => {
  const r = validateInquiry({ ...ok, nachricht: 'x'.repeat(3001) });
  assert.ok(r.errors.nachricht);
});
test('Steuerzeichen werden entfernt', () => {
  const r = validateInquiry({ ...ok, nachricht: 'Hallo\u0000 Welt, ich verkaufe.' });
  assert.equal(r.data.nachricht.includes('\u0000'), false);
});
test('Spam-Heuristik', () => {
  assert.equal(looksLikeSpam({ nachricht: 'http://a http://b http://c', ort: '' }), true);
  assert.equal(looksLikeSpam({ nachricht: 'Normale Anfrage zu meinem Haus.', ort: 'Bochum' }), false);
});
