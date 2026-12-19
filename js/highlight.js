// Reader highlighting: select words in a piece, pick a marker color, tap Highlight (a marker stroke,
// remembered on this device, and on the reader's account when signed in), or tap "Share this line"
// to turn just those words into a card. Phrases that two or more readers marked get a faint dotted
// underline with the count. Nothing here needs an account.
const KEY = (id) => 'yp-hl:' + id;
const read = (id) => { try { const a = JSON.parse(localStorage.getItem(KEY(id)) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const write = (id, a) => { try { localStorage.setItem(KEY(id), JSON.stringify(a.slice(0, 40))); } catch {} document.dispatchEvent(new Event('yp-hl-change')); };
const COLOR_KEY = 'yp-hl-color';
const FALLBACK = { yellow: '#F2D24A' };

// Everything saved on this device: { pieceId: [{ a, b, t, c }] }
export function allHighlights() {
  const out = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('yp-hl:')) { const v = read(k.slice(6)); if (v.length) out[k.slice(6)] = v; } } } catch {}
  return out;
}
export const highlightCount = () => Object.values(allHighlights()).reduce((n, a) => n + a.length, 0);
// Merge highlights saved on the account into this device (union).
export function mergeLocal(pieceId, remote) {
  const have = read(pieceId); const seen = new Set(have.map((h) => `${h.a}|${h.b}|${h.t}`));
  let added = false;
  for (const r of remote || []) { const k = `${r.a}|${r.b}|${r.t}`; if (!seen.has(k)) { have.push({ a: r.a, b: r.b, t: r.t, c: r.color || 'yellow' }); seen.add(k); added = true; } }
  if (added) write(pieceId, have);
  return have;
}

const textNodes = (root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const out = []; for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n); return out; };
const flat = (root) => textNodes(root).map((n) => n.nodeValue).join('');

// Wrap characters [a, b) of the scope's flat text, one wrapper per text node touched.
function wrapRange(root, a, b, make) {
  let pos = 0;
  for (const n of textNodes(root)) {
    const len = n.nodeValue.length, s = Math.max(a, pos), e = Math.min(b, pos + len);
    if (s < e) { const r = document.createRange(); r.setStart(n, s - pos); r.setEnd(n, e - pos); r.surroundContents(make()); }
    pos += len;
  }
}
function unwrapAll(root) {
  root.querySelectorAll('mark.rh, span.rc').forEach((m) => { m.replaceWith(...m.childNodes); });
  root.normalize();
}

export function enableHighlights(scope, piece, { onShare, colors = [], counts = [], remote = [], remoteApi = null, onCount, fixed = [] } = {}) {
  if (!scope) return;
  const id = piece.id;
  const hexOf = (slug) => (colors.find((c) => c.slug === slug)?.hex) || FALLBACK[slug] || FALLBACK.yellow;
  mergeLocal(id, remote);
  const apply = () => {
    unwrapAll(scope);
    const t = flat(scope);
    for (const f of fixed) { const i = t.indexOf(f.t); if (i >= 0) wrapRange(scope, i, i + f.t.length, () => { const m = document.createElement('mark'); m.className = 'rh sharer'; m.style.setProperty('--hc', hexOf(f.c)); m.title = 'The part that spoke to the person who shared this'; return m; }); }
    for (const c of counts) if (t.slice(c.a, c.b) === c.t) wrapRange(scope, c.a, c.b, () => { const s = document.createElement('span'); s.className = 'rc'; s.dataset.n = c.n; s.title = `${c.n} readers highlighted this`; return s; });
    for (const h of read(id)) if (t.slice(h.a, h.b) === h.t) wrapRange(scope, h.a, h.b, () => { const m = document.createElement('mark'); m.className = 'rh'; m.style.setProperty('--hc', hexOf(h.c)); return m; });
  };
  apply();
  scope.addEventListener('click', (e) => { const rc = e.target.closest('span.rc'); if (rc && onCount) onCount(`${rc.dataset.n} readers highlighted this`); });

  let pick = (() => { try { return localStorage.getItem(COLOR_KEY) || 'yellow'; } catch { return 'yellow'; } })();
  if (!colors.some((c) => c.slug === pick)) pick = colors[0]?.slug || 'yellow';
  let bar = document.getElementById('hl-bar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'hl-bar'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); document.body.appendChild(bar); bar.addEventListener('mousedown', (e) => e.preventDefault()); }
  const paintBar = () => {
    bar.innerHTML = (colors.length ? `<span class="hl-dots">${colors.map((c) => `<button type="button" data-c="${c.slug}" class="hl-dot" style="--c:${c.hex}" aria-label="${c.name} marker" aria-pressed="${c.slug === pick}" title="${c.name}"></button>`).join('')}</span>` : '')
      + '<button type="button" data-a="hl">Highlight</button><button type="button" data-a="clear">Clear</button><button type="button" data-a="share">Share this line</button>';
  };
  paintBar();

  const current = () => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!scope.contains(r.commonAncestorContainer)) return null;
    const pre = document.createRange(); pre.selectNodeContents(scope); pre.setEnd(r.startContainer, r.startOffset);
    const a = pre.toString().length, t = r.toString();
    const lead = t.length - t.trimStart().length, trail = t.length - t.trimEnd().length, text = t.trim();
    if (text.length < 3 || text.length > 400) return null;
    return { a: a + lead, b: a + t.length - trail, t: text, rect: r.getBoundingClientRect() };
  };
  const show = () => {
    const c = current();
    if (!c) { bar.hidden = true; return; }
    bar.hidden = false;
    const w = bar.offsetWidth || 320;
    const x = Math.min(Math.max(8, c.rect.left + c.rect.width / 2 - w / 2), innerWidth - w - 8);
    const y = c.rect.top - 58 < 8 ? c.rect.bottom + 10 : c.rect.top - 58;
    bar.style.left = x + 'px'; bar.style.top = y + 'px';
  };
  const onSel = () => { clearTimeout(onSel.t); onSel.t = setTimeout(show, 120); };
  document.addEventListener('selectionchange', onSel);
  const watch = new MutationObserver(() => { if (!document.contains(scope)) { document.removeEventListener('selectionchange', onSel); bar.hidden = true; watch.disconnect(); } });
  watch.observe(document.body, { childList: true, subtree: true });

  bar.onclick = (e) => {
    const dot = e.target.closest('[data-c]');
    if (dot) { pick = dot.dataset.c; try { localStorage.setItem(COLOR_KEY, pick); } catch {} paintBar(); return; }
    const act = e.target.closest('button')?.dataset.a; if (!act) return;
    if (act === 'clear') { write(id, []); remoteApi?.clear(); apply(); bar.hidden = true; getSelection().removeAllRanges(); return; }
    const c = current(); if (!c) return;
    if (act === 'hl') {
      const list = read(id).filter((h) => h.b <= c.a || h.a >= c.b);
      const h = { a: c.a, b: c.b, t: c.t, c: pick };
      list.push(h); write(id, list); remoteApi?.add(h);
      getSelection().removeAllRanges(); bar.hidden = true; apply();
    } else if (act === 'share') { onShare && onShare(c.t); getSelection().removeAllRanges(); bar.hidden = true; }
  };
}
