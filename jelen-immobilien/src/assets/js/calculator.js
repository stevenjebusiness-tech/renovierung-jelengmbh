// DOM-Anbindung des Immobilien- und Potenzialrechners. Alle Berechnungen laufen lokal im Browser.
import { compute, fmtEur, fmtNum, FACTORS } from './calc-core.js';

const form = document.querySelector('[data-calc]');
if (form) init(form);

function init(form) {
  const root = document.getElementById('rechner');
  const out = (k) => root.querySelector(`[data-out="${k}"]`);
  const bar = (k) => root.querySelector(`[data-bar="${k}"]`);
  const costInput = form.elements.cost;
  const upliftInput = form.elements.uplift;
  const upliftRange = root.querySelector('[data-uplift-range]');
  const costMode = root.querySelector('[data-cost-mode]');
  const costReset = root.querySelector('[data-cost-reset]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let costManual = false;
  let upliftTouched = false;
  const shown = new Map(); // aktuell angezeigte Zahlenwerte für Animation

  const read = () => ({
    type: form.elements.type.value,
    lage: form.elements.lage.value,
    ausstattung: form.elements.ausstattung.value,
    zustand: form.elements.zustand.value,
    reno: form.elements.reno.value,
    area: form.elements.area.value,
    year: form.elements.year.value,
    base: form.elements.base.value,
    rent: form.elements.rent.value,
    factor: form.elements.factor.value,
    uplift: upliftInput.value,
    cost: costManual ? costInput.value : ''
  });

  function animateNumber(el, to, format = fmtEur) {
    if (!el) return;
    const from = shown.has(el) ? shown.get(el) : to;
    shown.set(el, to);
    if (reduce.matches || from === to) { el.textContent = format(to); return; }
    const start = performance.now();
    const dur = 480;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      el.textContent = format(from + (to - from) * e);
      if (t < 1 && shown.get(el) === to) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function toggleTypeFields(type) {
    root.querySelectorAll('[data-show-for]').forEach((el) => {
      const show = el.dataset.showFor.split(' ').includes(type);
      el.hidden = !show;
    });
  }

  function validate() {
    let ok = true;
    for (const name of ['area', 'year', 'base', 'rent', 'factor', 'uplift']) {
      const el = form.elements[name];
      if (el.closest('[hidden]')) { el.removeAttribute('aria-invalid'); continue; }
      const v = Number(el.value);
      const bad = el.value === '' || !Number.isFinite(v) || (el.min !== '' && v < Number(el.min)) || (el.max !== '' && v > Number(el.max));
      if (bad) { el.setAttribute('aria-invalid', 'true'); ok = false; } else el.removeAttribute('aria-invalid');
    }
    return ok;
  }

  function update() {
    const input = read();
    toggleTypeFields(input.type);
    validate();
    const r = compute(input);

    if (!costManual) costInput.value = Math.round(r.autoCost);
    costMode.textContent = costManual ? 'Eigene Angabe.' : `Automatisch: Fläche × Beispielsatz ${fmtNum(r.rate)} €/m².`;
    costReset.hidden = !costManual;

    const zip = form.elements.zip.value.trim();
    const city = form.elements.city.value.trim();
    out('place').textContent = [zip, city].filter(Boolean).join(' ');

    animateNumber(out('value'), r.value);
    out('range').textContent = `${fmtEur(r.low)} – ${fmtEur(r.high)}`;
    animateNumber(out('cost'), r.cost);
    animateNumber(out('after'), r.valueAfter);
    const netEl = out('net');
    animateNumber(netEl, r.net);
    netEl.classList.toggle('is-negative', r.net < 0);

    // Balken relativ zum größten Wert
    const max = Math.max(r.value, r.valueAfter, r.cost, r.saleAfterNet, 1);
    const set = (k, v) => { bar(k).style.transform = `scaleX(${Math.max(0, v) / max})`; };
    set('now', r.value); set('after', r.valueAfter); set('cost', r.cost); set('net', r.saleAfterNet);
    animateNumber(out('barNow'), r.value);
    animateNumber(out('barAfter'), r.valueAfter);
    animateNumber(out('barCost'), r.cost);
    animateNumber(out('barNet'), r.saleAfterNet);
    root.querySelector('[data-bars-label]').setAttribute('aria-label',
      `Vergleich: Verkauf im aktuellen Zustand ${fmtEur(r.value)}, Wert nach Renovierung ${fmtEur(r.valueAfter)}, Renovierungskosten ${fmtEur(r.cost)}, Verkauf nach Renovierung abzüglich Kosten ${fmtEur(r.saleAfterNet)}.`);

    const diff = r.saleAfterNet - r.value;
    let verdict;
    if (r.value <= 0) verdict = 'Bitte geben Sie Werte für die Berechnung ein.';
    else if (r.cost === 0 && r.uplift === 0) verdict = 'Ohne Renovierung: Das Szenario entspricht dem Verkauf im aktuellen Zustand.';
    else if (Math.abs(diff) < 1) verdict = 'In diesem Szenario gleichen sich Kosten und Wertveränderung aus.';
    else if (diff > 0) verdict = `Im Szenario liegt der Verkauf nach Renovierung rechnerisch um ${fmtEur(diff)} über dem Verkauf im aktuellen Zustand.`;
    else verdict = `Im Szenario liegt der Verkauf nach Renovierung rechnerisch um ${fmtEur(-diff)} unter dem Verkauf im aktuellen Zustand.`;
    out('verdict').textContent = verdict;
    out('breakeven').textContent = r.breakEven !== null && r.cost > 0
      ? `Die Renovierungskosten wären ab einer Wertveränderung von ${fmtNum(r.breakEven, 1)} % gedeckt. Angenommen sind ${fmtNum(r.uplift, 1)} %.`
      : 'Ohne Renovierungskosten gibt es keine Schwelle zur Kostendeckung.';

    const stepsEl = out('steps');
    stepsEl.replaceChildren(...r.steps.map((s) => Object.assign(document.createElement('li'), { textContent: s })));

    upliftRange.value = Math.max(Number(upliftRange.min), Math.min(Number(upliftRange.max), r.uplift));
    upliftRange.style.setProperty('--fill', `${((upliftRange.value - upliftRange.min) / (upliftRange.max - upliftRange.min)) * 100}%`);
  }

  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t === costInput) costManual = costInput.value !== '';
    if (t === upliftInput) upliftTouched = true;
    if (t.name === 'reno' && !upliftTouched) upliftInput.value = FACTORS.reno[t.value].uplift;
    if (t.name === 'reno' && !costManual) costInput.value = '';
    update();
  });
  form.addEventListener('change', (e) => { if (e.target.name === 'reno' || e.target.type === 'radio') update(); });
  upliftRange.addEventListener('input', () => { upliftTouched = true; upliftInput.value = upliftRange.value; update(); });
  costReset.addEventListener('click', () => { costManual = false; update(); costInput.focus(); });
  form.addEventListener('reset', () => {
    costManual = false; upliftTouched = false;
    requestAnimationFrame(update); // nach dem Zurücksetzen der Felder
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  // Zahlen beim ersten Sichtkontakt einmal hochzählen
  update();
  const io = 'IntersectionObserver' in window && new IntersectionObserver((entries) => {
    if (entries.some((en) => en.isIntersecting)) {
      shown.clear();
      root.querySelectorAll('[data-out="value"],[data-out="cost"],[data-out="after"],[data-out="net"]').forEach((el) => shown.set(el, 0));
      root.querySelectorAll('.bars__fill').forEach((b) => { b.style.transform = 'scaleX(0)'; });
      requestAnimationFrame(() => requestAnimationFrame(update));
      io.disconnect();
    }
  }, { threshold: 0.25 });
  if (io) io.observe(root.querySelector('[data-result]'));
}
