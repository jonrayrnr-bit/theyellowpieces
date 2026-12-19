// Reader highlighting: select words in a piece, tap Highlight (a yellow marker stroke, remembered
// on this device), or tap "Share this line" to turn just those words into a card.
// No account needed and nothing is sent anywhere.
const KEY = (id) => 'yp-hl:' + id;
const read = (id) => { try { const a = JSON.parse(localStorage.getItem(KEY(id)) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const write = (id, a) => { try { localStorage.setItem(KEY(id), JSON.stringify(a.slice(0, 40))); } catch {} };

const textNodes = (root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const out = []; for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n); return out; };
const flat = (root) => textNodes(root).map((n) => n.nodeValue).join('');

// Wrap characters [a, b) of the scope's flat text in <mark class="rh">.
function mark(root, a, b) {
  let pos = 0;
  for (const n of textNodes(root)) {
    const len = n.nodeValue.length, s = Math.max(a, pos), e = Math.min(b, pos + len);
    if (s < e) {
      const r = document.createRange(); r.setStart(n, s - pos); r.setEnd(n, e - pos);
      const m = document.createElement('mark'); m.className = 'rh'; r.surroundContents(m);
      pos += len; continue;
    }
    pos += len;
  }
}
function unmark(root) {
  root.querySelectorAll('mark.rh').forEach((m) => { m.replaceWith(...m.childNodes); });
  root.normalize();
}

export function enableHighlights(scope, piece, { onShare } = {}) {
  if (!scope) return;
  const id = piece.id;
  const apply = () => { unmark(scope); const t = flat(scope); for (const h of read(id)) if (t.slice(h.a, h.b) === h.t) mark(scope, h.a, h.b); };
  apply();

  let bar = document.getElementById('hl-bar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'hl-bar'; bar.hidden = true; bar.setAttribute('role', 'toolbar');
    bar.innerHTML = '<button type="button" data-a="hl"><mark class="rh">Highlight</mark></button><button type="button" data-a="clear">Clear</button><button type="button" data-a="share">Share this line</button>';
    document.body.appendChild(bar);
    bar.addEventListener('mousedown', (e) => e.preventDefault());
  }
  const current = () => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!scope.contains(r.commonAncestorContainer)) return null;
    const pre = document.createRange(); pre.selectNodeContents(scope); pre.setEnd(r.startContainer, r.startOffset);
    const clean = (s) => s; const a = pre.toString().length, t = r.toString();
    // trim stray whitespace at the ends
    const lead = t.length - t.trimStart().length, trail = t.length - t.trimEnd().length;
    const text = t.trim();
    if (text.length < 3 || text.length > 400) return null;
    return { a: a + lead, b: a + t.length - trail, t: text, rect: r.getBoundingClientRect() };
  };
  const show = () => {
    const c = current();
    if (!c) { bar.hidden = true; return; }
    bar.hidden = false;
    const w = bar.offsetWidth || 280;
    const x = Math.min(Math.max(8, c.rect.left + c.rect.width / 2 - w / 2), innerWidth - w - 8);
    const y = c.rect.top - 52 < 8 ? c.rect.bottom + 10 : c.rect.top - 52;
    bar.style.left = x + 'px'; bar.style.top = y + 'px';
  };
  const onSel = () => { clearTimeout(onSel.t); onSel.t = setTimeout(show, 120); };
  document.addEventListener('selectionchange', onSel);
  // remove our listener when the page changes (the scope leaves the document)
  const watch = new MutationObserver(() => { if (!document.contains(scope)) { document.removeEventListener('selectionchange', onSel); bar.hidden = true; watch.disconnect(); } });
  watch.observe(document.body, { childList: true, subtree: true });

  bar.onclick = (e) => {
    const act = e.target.closest('button')?.dataset.a; if (!act) return;
    const c = current();
    if (act === 'clear') { write(id, []); apply(); bar.hidden = true; getSelection().removeAllRanges(); return; }
    if (!c) return;
    if (act === 'hl') {
      const list = read(id).filter((h) => h.b <= c.a || h.a >= c.b);   // replace overlaps
      list.push({ a: c.a, b: c.b, t: c.t }); write(id, list);
      getSelection().removeAllRanges(); bar.hidden = true; apply();
    } else if (act === 'share') { onShare && onShare(c.t); getSelection().removeAllRanges(); bar.hidden = true; }
  };
}
