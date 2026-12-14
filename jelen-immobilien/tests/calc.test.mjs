import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compute, ageFactor } from '../src/assets/js/calc-core.js';

const base = { type: 'wohnung', lage: 'mittel', ausstattung: 'standard', zustand: 'gepflegt', reno: 'teil', area: 100, year: 1964, base: 2300, rent: 24000, factor: 15, uplift: 15, cost: '' };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('Baujahr-Faktor', () => {
  assert.equal(ageFactor(1964), 0.9);
  assert.equal(ageFactor(1978), 1);
  assert.equal(ageFactor(2009), 1);
  assert.equal(ageFactor(2010), 1.1);
  assert.equal(ageFactor(NaN), 1);
});

test('Eigentumswohnung entspricht dem Entwurf (Fläche × Preis × Faktoren)', () => {
  const r = compute(base);
  close(r.value, 100 * 2300 * 0.9); // 207.000
  close(r.low, r.value * 0.85);
  close(r.high, r.value * 1.15);
  close(r.cost, 100 * 300);
  close(r.valueAfter, r.value * 1.15);
  close(r.net, r.value * 0.15 - 30000); // identisch zur Formel im Entwurf
  close(r.saleAfterNet, r.valueAfter - r.cost);
  close(r.breakEven, (30000 / r.value) * 100);
});

test('Einfamilienhaus mit Faktoren', () => {
  const r = compute({ ...base, type: 'haus', lage: 'gut', ausstattung: 'gehoben', zustand: 'modernisiert', year: 2015 });
  close(r.value, 100 * 2300 * 1.15 * 1.12 * 1.1 * 1.1 * 1.05);
});

test('Mehrfamilienhaus: Mietmultiplikator, Vergleichspreis ignoriert', () => {
  const r = compute({ ...base, type: 'mfh', base: 999999 });
  close(r.value, 24000 * 15);
});

test('Manuelle Renovierungskosten haben Vorrang', () => {
  const r = compute({ ...base, cost: '12345' });
  assert.equal(r.costIsManual, true);
  close(r.cost, 12345);
});

test('Keine Maßnahmen ohne Wertveränderung → kein Mehrerlös', () => {
  const r = compute({ ...base, reno: 'keine', uplift: 0 });
  close(r.cost, 0); close(r.net, 0); close(r.saleAfterNet, r.value);
});

test('Ungültige und negative Eingaben werden abgefangen', () => {
  const r = compute({ ...base, area: -50, base: 'abc', uplift: '' });
  close(r.value, 0); close(r.cost, 0);
  assert.equal(r.breakEven, null);
});

test('Dezimalkomma wird akzeptiert', () => {
  const r = compute({ ...base, type: 'mfh', factor: '14,5' });
  close(r.value, 24000 * 14.5);
});
