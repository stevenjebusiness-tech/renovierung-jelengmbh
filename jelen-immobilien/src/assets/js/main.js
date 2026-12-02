// JELEN Immobilien – Interaktionen (ohne Abhängigkeiten)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- Header: transparent → fest, beim Runterscrollen ausblenden ---------- */
const header = $('[data-header]');
if (header) {
  let lastY = window.scrollY;
  let ticking = false;
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 24);
    const goingDown = y > lastY && y > 480;
    header.classList.toggle('is-hidden', goingDown && !document.body.classList.contains('menu-open') && !header.contains(document.activeElement));
    lastY = y;
    ticking = false;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
}

/* ---------- Mobile Navigation ---------- */
const toggle = $('[data-menu-toggle]');
const menu = $('[data-mobile-menu]');
if (toggle && menu) {
  const label = $('[data-menu-label]', toggle);
  const focusables = () => [toggle, ...$$('a, button', menu)];
  const open = () => {
    menu.hidden = false;
    requestAnimationFrame(() => menu.classList.add('is-open'));
    toggle.setAttribute('aria-expanded', 'true');
    label.textContent = 'Menü schließen';
    document.body.classList.add('menu-open');
    header.classList.remove('is-hidden');
  };
  const close = (returnFocus = true) => {
    menu.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    label.textContent = 'Menü öffnen';
    document.body.classList.remove('menu-open');
    const done = () => { if (!menu.classList.contains('is-open')) menu.hidden = true; };
    reduceMotion.matches ? done() : setTimeout(done, 700);
    if (returnFocus) toggle.focus();
  };
  toggle.addEventListener('click', () => (toggle.getAttribute('aria-expanded') === 'true' ? close() : open()));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) close(false); });
  document.addEventListener('keydown', (e) => {
    if (toggle.getAttribute('aria-expanded') !== 'true') return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { // Fokus im geöffneten Menü halten
      const f = focusables();
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  window.matchMedia('(min-width: 1081px)').addEventListener('change', (m) => { if (m.matches && toggle.getAttribute('aria-expanded') === 'true') close(false); });
}

/* ---------- Aktiver Menüpunkt (Startseite) ---------- */
const navLinks = $$('.nav__link[href^="#"]');
if (navLinks.length && 'IntersectionObserver' in window) {
  const map = new Map(navLinks.map((a) => [a.getAttribute('href').slice(1), a]));
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      navLinks.forEach((a) => a.removeAttribute('aria-current'));
      const id = en.target.id === 'ablauf' || en.target.id === 'potenziale' ? 'leistungen' : en.target.id;
      map.get(id)?.setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['top', 'ansatz', 'leistungen', 'ablauf', 'potenziale', 'rechner', 'ueber-uns', 'kontakt'].forEach((id) => { const el = document.getElementById(id); if (el) spy.observe(el); });
}

/* ---------- Scroll-Reveal ---------- */
if ('IntersectionObserver' in window && !reduceMotion.matches) {
  document.documentElement.classList.add('js-reveal');
  // gestaffelte Verzögerung für Geschwister innerhalb eines Containers
  const groups = new Map();
  $$('[data-reveal]').forEach((el) => {
    const parent = el.parentElement;
    const i = groups.get(parent) || 0;
    groups.set(parent, i + 1);
    if (i) el.style.setProperty('--d', `${Math.min(i, 6) * 80}ms`);
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-visible'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  $$('[data-reveal]').forEach((el) => io.observe(el));
}

/* ---------- Dezente Parallaxe (nur Desktop) ---------- */
const parallaxEls = $$('[data-parallax]');
if (parallaxEls.length && !reduceMotion.matches && isFinePointer.matches) {
  let raf = 0;
  const run = () => {
    raf = 0;
    const y = window.scrollY;
    parallaxEls.forEach((el) => {
      if (y > window.innerHeight * 1.2) return;
      el.style.transform = `translate3d(0, ${y * Number(el.dataset.parallax)}px, 0)`;
    });
  };
  window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(run); }, { passive: true });
}

/* ---------- Belastung → Lösung ---------- */
const shift = $('[data-shift]');
if (shift) {
  const rows = $$('[data-shift-row]', shift);
  const btn = $('[data-shift-toggle]', shift);
  let manual = false;
  const timers = new WeakMap();
  const setAll = (solved) => {
    rows.forEach((r) => { r.classList.add('is-in'); r.classList.toggle('is-solved', solved); r.classList.toggle('is-crossing', solved); });
    shift.classList.toggle('is-all-solved', solved);
    btn.setAttribute('aria-pressed', String(solved));
    $('.switch__text', btn).textContent = solved ? 'Belastungen zeigen' : 'Lösungen zeigen';
  };
  const updateAllState = () => {
    const all = rows.every((r) => r.classList.contains('is-solved'));
    shift.classList.toggle('is-all-solved', all);
    btn.setAttribute('aria-pressed', String(all));
    $('.switch__text', btn).textContent = all ? 'Belastungen zeigen' : 'Lösungen zeigen';
  };
  btn.addEventListener('click', () => { manual = true; setAll(btn.getAttribute('aria-pressed') !== 'true'); });

  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    rows.forEach((r) => r.classList.add('is-in'));
  } else {
    // 1) Zeile erscheint als Belastung, 2) wird durchgestrichen, 3) geht in die Lösung über
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        const row = en.target;
        if (!en.isIntersecting || manual) return;
        const idx = rows.indexOf(row);
        row.classList.add('is-in');
        if (timers.has(row)) return;
        const t1 = setTimeout(() => row.classList.add('is-crossing'), 650 + idx * 120);
        const t2 = setTimeout(() => { if (!manual) { row.classList.add('is-solved'); updateAllState(); } }, 1250 + idx * 160);
        timers.set(row, [t1, t2]);
        io.unobserve(row);
      });
    }, { rootMargin: '0px 0px -25% 0px', threshold: 0.6 });
    rows.forEach((r) => io.observe(r));
  }
}

/* ---------- Timeline: Linie baut sich beim Scrollen auf ---------- */
const timeline = $('[data-timeline]');
if (timeline) {
  const steps = $$('[data-step]', timeline);
  const vertical = window.matchMedia('(max-width: 960px)');
  let raf = 0;
  const update = () => {
    raf = 0;
    const rect = timeline.getBoundingClientRect();
    const vh = window.innerHeight;
    let p;
    if (vertical.matches) {
      p = (vh * 0.6 - rect.top) / rect.height;
    } else {
      // horizontal: Fortschritt über die Strecke, in der die Timeline den mittleren Viewport passiert
      p = (vh * 0.85 - rect.top) / (vh * 0.55);
    }
    p = Math.max(0, Math.min(1, p));
    timeline.style.setProperty('--p', p.toFixed(4));
    steps.forEach((s, i) => {
      const threshold = vertical.matches ? (s.offsetTop + 8) / rect.height : i / (steps.length - 1 || 1);
      s.classList.toggle('is-active', p >= threshold - 0.001 && p > 0);
    });
  };
  if (reduceMotion.matches) {
    timeline.style.setProperty('--p', '1');
    steps.forEach((s) => s.classList.add('is-active'));
  } else {
    window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
    window.addEventListener('resize', () => { if (!raf) raf = requestAnimationFrame(update); });
    update();
  }
}

/* ---------- Vorher-Nachher-Regler ---------- */
$$('[data-compare]').forEach((cmp) => {
  const frame = $('.compare__frame', cmp);
  const range = $('[data-compare-range]', cmp);
  const set = (v) => {
    frame.style.setProperty('--pos', `${v}%`);
    range.setAttribute('aria-valuetext', `${Math.round(v)} % Bauphase sichtbar`);
  };
  range.addEventListener('input', () => set(Number(range.value)));
  // Direktes Ziehen per Pointer (präziser als die native Range auf Touch-Geräten)
  let dragging = false;
  const fromEvent = (e) => {
    const r = frame.getBoundingClientRect();
    const v = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    range.value = v;
    set(v);
  };
  frame.addEventListener('pointerdown', (e) => { dragging = true; frame.setPointerCapture(e.pointerId); fromEvent(e); });
  frame.addEventListener('pointermove', (e) => { if (dragging) fromEvent(e); });
  frame.addEventListener('pointerup', () => { dragging = false; range.focus({ preventScroll: true }); });
  frame.addEventListener('pointercancel', () => { dragging = false; });
  set(Number(range.value));
  // Einmaliger, dezenter Hinweis auf die Interaktion
  if (!reduceMotion.matches && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const anim = (now) => {
        if (dragging) return;
        const t = Math.min(1, (now - start) / 1400);
        const v = 50 + Math.sin(t * Math.PI * 2) * 12 * (1 - t);
        range.value = v; set(v);
        if (t < 1) requestAnimationFrame(anim);
      };
      requestAnimationFrame(anim);
    }, { threshold: 0.6 });
    io.observe(frame);
  }
});

/* ---------- Kontaktformular ---------- */
const contactForm = $('[data-contact-form]');
if (contactForm) {
  const status = $('[data-form-status]', contactForm);
  const submit = $('[data-submit]', contactForm);
  const tokenInput = $('[data-form-token]', contactForm);
  const counter = $('[data-counter]', contactForm);
  const msg = contactForm.elements.nachricht;

  const refreshToken = async () => {
    try {
      const res = await fetch('/api/form-token', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (res.ok) tokenInput.value = (await res.json()).token;
    } catch { /* Server nicht erreichbar – Fehlermeldung erfolgt beim Absenden */ }
  };
  if (!tokenInput.value || tokenInput.value.startsWith('__')) refreshToken();

  msg.addEventListener('input', () => { counter.textContent = `${msg.value.length} / 3000`; });

  const rules = {
    vorname: (v) => (!v.trim() ? 'Bitte geben Sie Ihren Vornamen an.' : ''),
    nachname: (v) => (!v.trim() ? 'Bitte geben Sie Ihren Nachnamen an.' : ''),
    email: (v) => (!v.trim() ? 'Bitte geben Sie Ihre E-Mail-Adresse an.' : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? 'Bitte prüfen Sie die E-Mail-Adresse.' : ''),
    telefon: (v) => (v.trim() && !/^[+()\d\s/-]{6,40}$/.test(v.trim()) ? 'Bitte prüfen Sie die Telefonnummer.' : ''),
    anliegen: (v) => (!v ? 'Bitte wählen Sie ein Anliegen.' : ''),
    nachricht: (v) => (v.trim().length < 10 ? 'Bitte schreiben Sie uns ein paar Worte (mindestens 10 Zeichen).' : ''),
    datenschutz: (_, el) => (!el.checked ? 'Bitte bestätigen Sie die Kenntnisnahme der Datenschutzerklärung.' : '')
  };
  const showError = (name, text) => {
    const err = $(`[data-error-for="${name}"]`, contactForm);
    const field = contactForm.elements[name];
    if (err) err.textContent = text;
    const targets = field instanceof RadioNodeList ? [...field] : [field];
    targets.forEach((f) => {
      if (!f) return;
      if (text) { f.setAttribute('aria-invalid', 'true'); if (err) { err.id ||= `err-${name}`; f.setAttribute('aria-describedby', err.id); } }
      else { f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); }
    });
  };
  const check = (name) => {
    const field = contactForm.elements[name];
    const el = field instanceof RadioNodeList ? field[0] : field;
    const value = field instanceof RadioNodeList ? field.value : field.value;
    const text = rules[name](value, el);
    showError(name, text);
    return !text;
  };
  Object.keys(rules).forEach((name) => {
    const field = contactForm.elements[name];
    const els = field instanceof RadioNodeList ? [...field] : [field];
    els.forEach((el) => el.addEventListener(el.type === 'checkbox' || el.type === 'radio' ? 'change' : 'blur', () => { if (el.type !== 'radio' || field.value) check(name); }));
  });

  const alert = (type, title, text, focus = true) => {
    status.innerHTML = '';
    const box = document.createElement('div');
    box.className = `alert alert--${type}`;
    const p = document.createElement('p');
    const s = document.createElement('strong');
    s.textContent = title;
    p.append(s, document.createTextNode(text));
    box.append(p);
    status.append(box);
    if (focus) status.focus({ preventScroll: false });
  };

  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const results = Object.keys(rules).map(check);
    if (results.includes(false)) {
      const firstInvalid = $('[aria-invalid="true"]', contactForm);
      firstInvalid?.focus();
      alert('error', 'Bitte prüfen Sie Ihre Angaben.', ' Einige Felder sind noch nicht vollständig ausgefüllt.', false);
      return;
    }
    submit.disabled = true; submit.classList.add('is-loading');
    $('.btn__label', submit).textContent = 'Wird gesendet …';
    try {
      if (!tokenInput.value || tokenInput.value.startsWith('__')) await refreshToken();
      const data = Object.fromEntries(new FormData(contactForm).entries());
      const res = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        contactForm.reset();
        counter.textContent = '0 / 3000';
        alert('success', 'Vielen Dank für Ihre Anfrage.', ' Wir haben Ihre Nachricht erhalten und melden uns so bald wie möglich persönlich bei Ihnen.');
        refreshToken();
      } else if (body.errors) {
        Object.entries(body.errors).forEach(([k, v]) => showError(k, v));
        alert('error', 'Bitte prüfen Sie Ihre Angaben.', ` ${body.message || ''}`, false);
        $('[aria-invalid="true"]', contactForm)?.focus();
        if (body.refreshToken) refreshToken();
      } else {
        alert('error', 'Die Anfrage konnte nicht gesendet werden.', ` ${body.message || 'Bitte versuchen Sie es später erneut.'}`);
        refreshToken();
      }
    } catch {
      alert('error', 'Keine Verbindung zum Server.', ' Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.');
    } finally {
      submit.disabled = false; submit.classList.remove('is-loading');
      $('.btn__label', submit).textContent = 'Anfrage senden';
    }
  });
}
