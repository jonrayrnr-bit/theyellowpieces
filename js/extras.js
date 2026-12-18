// Small touches: time-of-day mood, "Keep this" (saved on this device), swipe to the next piece,
// the line of the day, and the phone-wallpaper maker. No accounts and nothing sent anywhere.
import { quoteCardPng } from './card.js';

// ---------- time-of-day mood ----------
export function moodNow(d = new Date()) {
  const h = d.getHours();
  if (h >= 5 && h < 10) return { id: 'dawn', hello: 'Good morning' };
  if (h >= 10 && h < 17) return { id: 'day', hello: 'Good afternoon' };
  if (h >= 17 && h < 21) return { id: 'dusk', hello: 'Good evening' };
  return { id: 'night', hello: 'Still up?' };
}
export function applyMood() {
  const m = moodNow();
  document.documentElement.dataset.mood = m.id;
  return m;
}

// ---------- Keep this (localStorage only) ----------
const KEEP = 'yp-kept';
const read = () => { try { const a = JSON.parse(localStorage.getItem(KEEP) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
export const keptIds = () => read();
export const isKept = (id) => read().includes(id);
export function toggleKept(id) {
  const a = read();
  const next = a.includes(id) ? a.filter((x) => x !== id) : [id, ...a];
  try { localStorage.setItem(KEEP, JSON.stringify(next.slice(0, 500))); } catch {}
  paintKeptCount();
  return next.includes(id);
}
export function paintKeptCount() {
  const el = document.getElementById('kept-link');
  if (!el) return;
  const n = read().length;
  el.hidden = n === 0;
  el.textContent = `♥ Kept ${n}`;
}

// ---------- swipe (phones) and arrow keys ----------
let swipeOff = null;
export function bindSwipe(el, { next, prev }) {
  if (swipeOff) swipeOff();
  let x0 = 0, y0 = 0, t0 = 0, track = false;
  const typing = (t) => t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  const down = (e) => {
    if (e.touches.length !== 1 || typing(e.target)) { track = false; return; }
    track = true; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  };
  const up = (e) => {
    if (!track) return; track = false;
    const t = e.changedTouches[0]; const dx = t.clientX - x0, dy = t.clientY - y0;
    if (Date.now() - t0 > 700 || Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    (dx < 0 ? next : prev)();
  };
  const key = (e) => {
    if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev();
  };
  el.addEventListener('touchstart', down, { passive: true });
  el.addEventListener('touchend', up, { passive: true });
  document.addEventListener('keydown', key);
  swipeOff = () => { el.removeEventListener('touchstart', down); el.removeEventListener('touchend', up); document.removeEventListener('keydown', key); swipeOff = null; };
}
export const unbindSwipe = () => swipeOff && swipeOff();
export function swipeHintOnce(toast) {
  if (!matchMedia('(pointer: coarse)').matches) return;
  try { if (localStorage.getItem('yp-swipe-hint')) return; localStorage.setItem('yp-swipe-hint', '1'); } catch {}
  toast('Swipe left for more words');
}

// ---------- line of the day ----------
// Same line for everyone on a given calendar day, drawn from the quotes on the site.
export function lineOfTheDay(quotes, d = new Date()) {
  const pool = quotes.filter((p) => p.kind === 'quote' && (p.photo_path || (p.body || '').trim())).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!pool.length) return null;
  const day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
  return pool[(day * 7919) % pool.length];
}

// ---------- phone wallpaper ----------
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
export async function wallpaperPng(p, photoUrl) {
  const W = 1179, H = 2556; // a modern phone screen
  let src;
  if (p.photo_has_text && photoUrl) src = photoUrl;
  else { const blob = await quoteCardPng(p, { photo: photoUrl }); src = URL.createObjectURL(blob); }
  const img = await loadImg(src);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  // background: the card's own top and bottom colours, so it melts into the screen
  const s = document.createElement('canvas'); s.width = img.width; s.height = img.height;
  const sx = s.getContext('2d'); sx.drawImage(img, 0, 0);
  const px = (xx, yy) => { const d = sx.getImageData(xx, yy, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
  const top = px(Math.floor(img.width * 0.5), 2), bot = px(Math.floor(img.width * 0.5), img.height - 3);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bot);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const cw = W - 140, ch = cw * (img.height / img.width), cy = Math.round(H * 0.5 - ch / 2 + 60);
  x.save(); x.beginPath(); x.roundRect(70, cy, cw, ch, 44); x.clip(); x.drawImage(img, 70, cy, cw, ch); x.restore();
  x.fillStyle = 'rgba(246,236,216,0.55)'; x.font = '600 34px "Instrument Sans", system-ui, sans-serif'; x.textAlign = 'center';
  x.fillText('theyellowpieces.com', W / 2, H - 150);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));
}
