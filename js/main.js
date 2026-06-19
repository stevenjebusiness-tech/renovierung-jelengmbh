/* ============================================================
   JELEN GMBH — Main JavaScript
   ============================================================ */

const WA_NUMBER = '4915118512200';
const WA_BASE   = `https://wa.me/${WA_NUMBER}`;
const WA_MSG    = encodeURIComponent('Hallo Jelen GmbH, ich möchte eine kostenlose Preiseinschätzung für mein Renovierungsprojekt erhalten. Könnten Sie mir weiterhelfen?');

// ─── Nav Scroll ───
(function () {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const onScroll = () => nav.classList.toggle('nav--scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

// ─── Mobile Nav ───
(function () {
  const hamburger = document.querySelector('.nav__hamburger');
  const mobileNav = document.querySelector('.nav__mobile');
  if (!hamburger || !mobileNav) return;
  hamburger.addEventListener('click', () => {
    hamburger.classList.toggle('is-active');
    mobileNav.classList.toggle('is-open');
    document.body.style.overflow = mobileNav.classList.contains('is-open') ? 'hidden' : '';
  });
  mobileNav.querySelectorAll('a').forEach(a =>
    a.addEventListener('click', () => {
      hamburger.classList.remove('is-active');
      mobileNav.classList.remove('is-open');
      document.body.style.overflow = '';
    })
  );
})();

// ─── Scroll Reveal ───
(function () {
  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.reveal').forEach(el => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
})();

// ─── FAQ Accordion ───
(function () {
  document.querySelectorAll('.faq-item').forEach(item => {
    const q = item.querySelector('.faq-question');
    if (!q) return;
    q.addEventListener('click', () => {
      const isOpen = item.classList.contains('is-open');
      document.querySelectorAll('.faq-item.is-open').forEach(o => o.classList.remove('is-open'));
      if (!isOpen) item.classList.add('is-open');
    });
  });
})();

// ─── Counter Animation ───
(function () {
  const counters = document.querySelectorAll('[data-count]');
  if (!counters.length) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target;
      const target = parseInt(el.dataset.count, 10);
      const suffix = el.dataset.suffix || '';
      const duration = 1800;
      const start = performance.now();
      const tick = (now) => {
        const p = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(ease * target) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      io.unobserve(el);
    });
  }, { threshold: 0.5 });
  counters.forEach(el => io.observe(el));
})();

// ─── WhatsApp Links ───
(function () {
  document.querySelectorAll('[data-wa]').forEach(el => {
    const msg = el.dataset.wa || WA_MSG;
    el.href = `${WA_BASE}?text=${msg}`;
    el.target = '_blank';
    el.rel = 'noopener noreferrer';
  });
  document.querySelectorAll('[data-wa-btn]').forEach(btn => {
    btn.addEventListener('click', () => {
      const msg = btn.dataset.waBtn || WA_MSG;
      window.open(`${WA_BASE}?text=${msg}`, '_blank', 'noopener');
    });
  });
})();

// ─── Contact Form (Simulation) ───
(function () {
  const form = document.getElementById('contactForm');
  if (!form) return;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    const name = form.querySelector('[name="name"]')?.value || '';
    const service = form.querySelector('[name="service"]')?.value || 'Renovierung';
    const msg = encodeURIComponent(`Hallo Jelen GmbH,\n\nmein Name ist ${name} und ich interessiere mich für: ${service}.\n\nIch freue mich auf Ihre Rückmeldung!`);
    window.open(`${WA_BASE}?text=${msg}`, '_blank', 'noopener');
    btn.textContent = '✓ Anfrage gesendet!';
    btn.style.background = '#25D366';
    setTimeout(() => { btn.textContent = 'Kostenlos anfragen'; btn.style.background = ''; form.reset(); }, 3500);
  });
})();

// ─── Video Fallback ───
(function () {
  const vid = document.querySelector('.hero__video');
  if (!vid) return;
  vid.addEventListener('error', () => vid.parentElement.style.display = 'none');
})();
