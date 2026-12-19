// Paint-in: a quote-card photo appears on a blank paper card as soft, blotchy patches that
// spread out while the picture comes into focus, then the words fade in. Once per card per
// visit, when it scrolls into view. Pure CSS animation; this file only switches it on.
// Skipped for visitors who ask for reduced motion and on browsers that can't animate it
// (the card then just shows, as before).
const ok = typeof CSS !== 'undefined' && !!CSS.registerProperty && !matchMedia('(prefers-reduced-motion: reduce)').matches
  && 'IntersectionObserver' in window;
let io = null;

function host(el) { return el.matches('.qcard.photo') ? el : el.parentElement; }

export function paintIn(root = document) {
  if (!ok) return;
  const els = [...root.querySelectorAll('.qcard.photo, .media.fit')]
    .filter((el) => !el.closest('.pair-opt') && !el.dataset.rv);
  if (!els.length) return;
  io = io || new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    const h = host(e.target);
    h.classList.add('rv-go');
    const done = () => h.classList.remove('rv-wait', 'rv-go');
    h.addEventListener('animationend', (ev) => { if (ev.animationName === 'rv-paint') done(); }, { once: false });
    setTimeout(done, 6000); // safety: never leave a card hidden
  }), { threshold: 0.35 });
  els.forEach((el) => {
    el.dataset.rv = '1';
    host(el).classList.add('rv-host', 'rv-wait');
    io.observe(el);
  });
}
