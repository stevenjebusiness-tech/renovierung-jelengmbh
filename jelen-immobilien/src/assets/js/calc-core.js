// Reine Rechenlogik des Immobilien- und Potenzialrechners (ohne DOM) – im Browser und in Tests nutzbar.
// Alle Faktoren sind frei gewählte Demonstrationswerte aus dem ursprünglichen Entwurf, keine Marktdaten.

export const FACTORS = Object.freeze({
  type: { wohnung: { label: 'Eigentumswohnung', f: 1 }, haus: { label: 'Einfamilienhaus', f: 1.05 }, mfh: { label: 'Mehrfamilienhaus', f: 1 } },
  lage: { einfach: { label: 'Einfach', f: 0.85 }, mittel: { label: 'Mittel', f: 1 }, gut: { label: 'Gut', f: 1.15 } },
  ausstattung: { einfach: { label: 'Einfach', f: 0.9 }, standard: { label: 'Standard', f: 1 }, gehoben: { label: 'Gehoben', f: 1.12 } },
  zustand: { renovierungsbeduerftig: { label: 'Renovierungsbedürftig', f: 0.85 }, gepflegt: { label: 'Gepflegt', f: 1 }, modernisiert: { label: 'Modernisiert', f: 1.1 } },
  // Renovierungsumfang: Beispielkosten je m² und vorgeschlagene (frei änderbare) Wertveränderung in %
  reno: {
    keine: { label: 'Keine Maßnahmen', rate: 0, uplift: 0 },
    oberflaechen: { label: 'Oberflächen', rate: 100, uplift: 5 },
    teil: { label: 'Teilrenovierung', rate: 300, uplift: 15 },
    umfangreich: { label: 'Umfangreich', rate: 700, uplift: 25 }
  },
  rangePct: 0.15
});

/** Baujahr-Faktor (vereinfachte Modellannahme): vor 1978 → 0,90; ab 2010 → 1,10; sonst 1,00 */
export function ageFactor(year) {
  if (!Number.isFinite(year) || year <= 0) return 1;
  if (year < 1978) return 0.9;
  if (year >= 2010) return 1.1;
  return 1;
}

const num = (v, fallback = 0) => {
  if (typeof v === 'string') v = v.replace(/\s/g, '').replace(',', '.');
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const pick = (table, key, fallback) => table[key] || table[fallback];

/**
 * @param {object} input – Rohwerte aus dem Formular
 * @returns {object} Ergebnis inkl. Rechenweg
 */
export function compute(input) {
  const type = FACTORS.type[input.type] ? input.type : 'wohnung';
  const lage = pick(FACTORS.lage, input.lage, 'mittel');
  const aus = pick(FACTORS.ausstattung, input.ausstattung, 'standard');
  const zust = pick(FACTORS.zustand, input.zustand, 'gepflegt');
  const reno = pick(FACTORS.reno, input.reno, 'teil');

  const area = Math.max(0, num(input.area));
  const year = num(input.year);
  const base = Math.max(0, num(input.base));
  const rent = Math.max(0, num(input.rent));
  const factor = Math.max(0, num(input.factor));
  const uplift = num(input.uplift);
  const age = ageFactor(year);
  const typeF = FACTORS.type[type].f;

  const steps = [];
  let value;
  if (type === 'mfh') {
    value = rent * factor;
    steps.push(`Mietmultiplikator: ${fmtNum(rent)} € Jahresnettokaltmiete × ${fmtNum(factor, 1)} = ${fmtEur(value)}`);
  } else {
    const raw = area * base;
    const combined = lage.f * aus.f * zust.f * age * typeF;
    value = raw * combined;
    steps.push(`Ausgangswert: ${fmtNum(area)} m² × ${fmtNum(base)} €/m² = ${fmtEur(raw)}`);
    steps.push(`Faktoren: Lage ${fmtNum(lage.f, 2)} × Ausstattung ${fmtNum(aus.f, 2)} × Zustand ${fmtNum(zust.f, 2)} × Baujahr ${fmtNum(age, 2)} × Objekttyp ${fmtNum(typeF, 2)} = ${fmtNum(combined, 4)}`);
    steps.push(`Rechnerischer Wert: ${fmtEur(raw)} × ${fmtNum(combined, 4)} = ${fmtEur(value)}`);
  }
  const low = value * (1 - FACTORS.rangePct);
  const high = value * (1 + FACTORS.rangePct);
  steps.push(`Spanne ±${FACTORS.rangePct * 100} %: ${fmtEur(low)} bis ${fmtEur(high)}`);

  const autoCost = area * reno.rate;
  const manualCost = input.cost === '' || input.cost == null ? null : Math.max(0, num(input.cost, NaN));
  const costIsManual = manualCost !== null && Number.isFinite(manualCost);
  const cost = costIsManual ? manualCost : autoCost;
  steps.push(costIsManual
    ? `Renovierungskosten (eigene Angabe): ${fmtEur(cost)}`
    : `Renovierungskosten: ${fmtNum(area)} m² × ${fmtNum(reno.rate)} €/m² (${reno.label}, Beispielsatz) = ${fmtEur(cost)}`);

  const valueAfter = value * (1 + uplift / 100);
  const added = valueAfter - value;
  const net = added - cost;               // rechnerischer Mehrerlös nach Renovierungskosten
  const saleAfterNet = valueAfter - cost; // Verkauf nach Renovierung, abzüglich Kosten
  const breakEven = value > 0 ? (cost / value) * 100 : null;
  steps.push(`Wert nach Renovierung: ${fmtEur(value)} × (1 + ${fmtNum(uplift, 1)} %) = ${fmtEur(valueAfter)}`);
  steps.push(`Mehrerlös: ${fmtEur(valueAfter)} − ${fmtEur(value)} − ${fmtEur(cost)} = ${fmtEur(net)}`);
  if (breakEven !== null) steps.push(`Kostendeckung ab einer Wertveränderung von ${fmtNum(breakEven, 1)} %`);

  return { type, area, year, value, low, high, cost, autoCost, costIsManual, uplift, suggestedUplift: reno.uplift, rate: reno.rate, valueAfter, added, net, saleAfterNet, breakEven, steps };
}

export function fmtEur(x) {
  const v = Math.round(Number(x) || 0);
  return v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
}
export function fmtNum(x, digits = 0) {
  return (Number(x) || 0).toLocaleString('de-DE', { minimumFractionDigits: digits ? Math.min(digits, 2) : 0, maximumFractionDigits: digits });
}
