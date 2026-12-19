// Quote cards: the quote over a background, as HTML for the page and as a
// 1080x1350 PNG people can save and share (Instagram portrait size).
// The words are live text, so they rewrap to fit whatever frame they land in.

export const BACKDROPS = {
  aged:      { name: 'Aged paper', bg: ['#F6ECCF', '#E9D9AC'], ink: '#2E2618', soft: '#6E5F3E' },
  highlight: { name: 'Highlighter', bg: ['#FFF3A6', '#F8E06A'], ink: '#26221A', soft: '#5E5428' },
  parchment: { name: 'Parchment', bg: ['#EAD8B4', '#D2B98A'], ink: '#2F2416', soft: '#5F4C2E' },
  ink:       { name: 'Lemon Dusk', bg: ['#242A33', '#15181C'], ink: '#F4F0E6', soft: '#F2D24A' },
  dusk:      { name: 'Dusk', bg: ['#F7C873', '#B76E79'], ink: '#2A1B20', soft: '#4A2E35' },
};
import { moodFor } from './music.js';
// Each card takes a quiet look from the loop its words would play: a tint (also used on the saved image) and, for a few, a paper.
// tint: [top glow, bottom wash] as rgba strings; paper: 'ruled' or 'grid' draws faint lines.
const MOODS = {
  'new-recording-3':          { tint: ['rgba(150,170,215,0.20)', 'rgba(120,140,200,0.10)'], paper: 'ruled' },   // soothing, contemplative
  'what-we-learned':          { tint: ['rgba(255,190,120,0.22)', 'rgba(255,170,100,0.08)'] },                   // light, lightening
  'whisper-walk-9':           { tint: ['rgba(60,70,95,0.26)', 'rgba(40,50,75,0.18)'] },                         // somber
  'these-streets-are-heaven': { tint: ['rgba(255,225,120,0.38)', 'rgba(255,205,90,0.06)'] },                    // uplifting
  'suncoast-pkwy':            { tint: ['rgba(120,150,130,0.16)', 'rgba(100,130,110,0.08)'], paper: 'grid' },    // thinkers
  'they-meet-in-the-melody':  { tint: ['rgba(240,150,160,0.26)', 'rgba(235,130,150,0.10)'] },                   // celebration
  'whisper-walk-10-majestic': { tint: ['rgba(190,140,70,0.28)', 'rgba(110,70,120,0.16)'] },                     // majestic, waltzing
};
// The kind of words (where the line came from) picks the paper it is written on.
const PAPERS = new Set(['wisdom-passed-down', 'family-motto', 'people-in-my-life', 'helpful-words', 'surprising-time', 'highlights', 'old-words-young-mouths']);
const paperOf = (p) => (p?.source_slug && PAPERS.has(p.source_slug) ? p.source_slug : '');
const moodOf = (p) => MOODS[moodFor(p)] || null;
const moodId = (p) => (MOODS[moodFor(p)] ? moodFor(p) : '');
// How "yellowed" a card looks: it deepens as more readers keep a line, and slowly with time on the site.
// 0 = fresh, 1 = well-loved. A quiet touch: most cards sit under 0.1.
export function patina(p) {
  const days = Math.max(0, (Date.now() - new Date(p?.created_at || Date.now()).getTime()) / 86400000);
  return Math.min(1, Math.round(((Number(p?.stuck_count) || 0) / 30 * 0.7 + Math.min(days, 365) / 365 * 0.3) * 100) / 100);
}
// Your own pictures, faintly behind some plain cards. The app hands over their web addresses once at start.
let BG = [];
export const setCardPhotos = (urls) => { BG = (urls || []).filter(Boolean); };
const hash = (str) => { let h = 5381; for (const ch of String(str || '')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0; return h; };
// About one plain card in four gets a picture, always the same one for the same card.
const bgOf = (p) => { if (!BG.length) return ''; const h = hash(p.id || p.body); return h % 4 === 0 ? BG[(h >> 3) % BG.length] : ''; };
const PHOTO_INK = { ink: '#F4F0E6', soft: '#E8D98A' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// photo: the photo's web address, when the quote sits over a photo.
export function quoteCardHtml(p, { large = false, photo = '' } = {}) {
  const b = BACKDROPS[p.backdrop] || BACKDROPS.aged;
  const long = (p.body || '').length > 140;
  const pt = photo ? 0 : patina(p);
  const short = (p.body || '').length < 60;
  const mood = photo ? '' : moodId(p);
  const bg = photo ? '' : bgOf(p);
  return `<figure class="qcard ${photo ? 'photo' : ''} ${large ? 'qcard-lg' : ''} ${long ? 'qcard-long' : ''} ${short ? 'qcard-short' : ''} ${bg ? 'qcard-bg' : ''} ${pt > 0.04 ? 'patina' : ''}" ${mood ? `data-mood="${mood}"` : ''} ${!photo && paperOf(p) ? `data-paper="${paperOf(p)}"` : ''} style="--qa:${b.bg[0]};--qb:${b.bg[1]};--qi:${b.ink};--qs:${b.soft};--pt:${pt}">
    ${photo ? `<img src="${esc(photo)}" alt="" loading="lazy">` : ''}${bg ? `<img class="bgphoto" src="${esc(bg)}" alt="" loading="lazy" decoding="async">` : ''}
    <blockquote>${esc(p.body)}</blockquote>
    ${p.said_by ? `<figcaption>— ${esc(p.said_by)}</figcaption>` : ''}
  </figure>`;
}

function wrap(ctx, text, maxWidth) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = word; } else line = test;
    }
    out.push(line);
  }
  return out;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// The saved image gets the same paper, drawn with plain shapes.
function paperPng(ctx, W, H, paper) {
  if (!paper) return;
  ctx.save();
  if (paper === 'wisdom-passed-down') {                       // old book page: gutter shadow and a few age spots
    const g = ctx.createLinearGradient(0, 0, 90, 0); g.addColorStop(0, 'rgba(60,40,10,0.30)'); g.addColorStop(1, 'rgba(60,40,10,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 90, H);
    ctx.fillStyle = 'rgba(140,95,30,0.16)';
    for (let i = 0; i < 26; i++) { const x = (i * 397 % 1000) + 40, y = (i * 613 % 1250) + 50; ctx.beginPath(); ctx.arc(x, y, 3 + (i % 4) * 2, 0, 7); ctx.fill(); }
  } else if (paper === 'family-motto') {                      // stitched border
    ctx.strokeStyle = 'rgba(110,80,40,0.38)'; ctx.lineWidth = 4; ctx.setLineDash([22, 14]);
    ctx.strokeRect(44, 44, W - 88, H - 88);
  } else if (paper === 'people-in-my-life') {                 // index card: red header line
    ctx.fillStyle = 'rgba(200,70,70,0.34)'; ctx.fillRect(0, H * 0.125, W, 5);
  } else if (paper === 'helpful-words') {                     // sticky note: curled corner
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.moveTo(W, H - 90); ctx.lineTo(W - 90, H); ctx.lineTo(W, H); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.moveTo(W, H - 80); ctx.lineTo(W - 80, H); ctx.lineTo(W, H); ctx.fill();
  } else if (paper === 'surprising-time') {                   // found note: two folds
    ctx.fillStyle = 'rgba(80,50,10,0.10)';
    for (const f of [H / 3, (2 * H) / 3]) { ctx.fillRect(0, f - 2, W, 3); const g = ctx.createLinearGradient(0, f, 0, f + 40); g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, f + 1, W, 40); ctx.fillStyle = 'rgba(80,50,10,0.10)'; }
  } else if (paper === 'highlights') {                        // notebook binder holes
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    for (let y = H * 0.0625; y < H; y += H * 0.125) { ctx.beginPath(); ctx.arc(W * 0.04, y, 12, 0, 7); ctx.fill(); }
  } else if (paper === 'old-words-young-mouths') {            // handwriting-practice lines
    ctx.fillStyle = 'rgba(90,140,200,0.26)';
    for (let y = 280; y < H - 200; y += 150) ctx.fillRect(0, y, W, 4);
  }
  ctx.restore();
}

export async function quoteCardPng(p, { photo = '' } = {}) {
  const W = 1080, H = 1350, pad = 120;
  const b = photo ? { ...BACKDROPS.ink, ...PHOTO_INK } : (BACKDROPS[p.backdrop] || BACKDROPS.aged);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  try { await document.fonts.load('italic 60px "Newsreader"'); await document.fonts.load('700 30px "Instrument Sans"'); } catch {}

  let drewPhoto = false;
  if (photo) {
    try {
      const img = await loadImage(photo);
      const s = Math.max(W / img.width, H / img.height);
      const w = img.width * s, h = img.height * s;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      const shade = ctx.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, 'rgba(21,24,28,0.35)'); shade.addColorStop(1, 'rgba(21,24,28,0.75)');
      ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
      drewPhoto = true;
    } catch { /* fall back to the plain backdrop */ }
  }
  if (!drewPhoto) {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, b.bg[0]); g.addColorStop(1, b.bg[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }

  if (!drewPhoto) {
    const m = moodOf(p);
    if (m) {
      const tg = ctx.createLinearGradient(0, 0, 0, H);
      tg.addColorStop(0, m.tint[0]); tg.addColorStop(1, m.tint[1]);
      ctx.fillStyle = tg; ctx.fillRect(0, 0, W, H);
    }
  }
  if (!drewPhoto) {
    const bg = bgOf(p);
    if (bg) {
      try {
        const img = await loadImage(bg);
        const k = Math.max(W / img.width, H / img.height), w = img.width * k, h = img.height * k;
        const off = document.createElement('canvas'); off.width = W; off.height = H;
        const o = off.getContext('2d');
        o.filter = 'sepia(0.6) grayscale(0.3)'; o.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); o.filter = 'none';
        o.globalCompositeOperation = 'destination-in';      // clearer behind the words, stronger at the edges
        const m = o.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, H * 0.75);
        m.addColorStop(0, 'rgba(0,0,0,0.3)'); m.addColorStop(1, 'rgba(0,0,0,1)');
        o.fillStyle = m; o.fillRect(0, 0, W, H);
        ctx.save(); ctx.globalAlpha = 0.17; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(off, 0, 0); ctx.restore();
      } catch { /* the plain card is fine */ }
    }
  }
  if (!drewPhoto) paperPng(ctx, W, H, paperOf(p));
  if (!drewPhoto) {
    const pt = patina(p);
    if (pt > 0.04) {
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      const y = ctx.createRadialGradient(W / 2, H / 2, H * (0.7 - pt * 0.35), W / 2, H / 2, H * 0.85);
      y.addColorStop(0, 'rgba(156,104,18,0)'); y.addColorStop(1, `rgba(156,104,18,${(pt * 0.36).toFixed(3)})`);
      ctx.fillStyle = y; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(214,168,54,${(pt * 0.1).toFixed(3)})`; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }
  // big opening quote mark
  ctx.fillStyle = b.soft; ctx.globalAlpha = 0.35;
  ctx.font = 'italic 300px "Newsreader", Georgia, serif';
  ctx.fillText('“', pad - 20, 330);
  ctx.globalAlpha = 1;

  // fit the quote: shrink until it fits the middle of the card
  let size = (p.body || '').length < 60 ? 92 : 72, lines;
  for (; size >= 34; size -= 4) {
    ctx.font = `italic ${size}px "Newsreader", Georgia, serif`;
    lines = wrap(ctx, p.body, W - pad * 2);
    if (lines.length * size * 1.35 < H - 560) break;
  }
  const lh = size * 1.35;
  let y = (H - lines.length * lh) / 2 + size * 0.2;
  ctx.fillStyle = b.ink; ctx.textBaseline = 'top';
  if (drewPhoto) { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 16; }
  for (const line of lines) { ctx.fillText(line, pad, y); y += lh; }

  if (p.said_by) {
    ctx.font = '700 38px "Instrument Sans", Arial, sans-serif';
    ctx.fillStyle = b.soft;
    ctx.fillText('— ' + p.said_by, pad, y + 30);
  }
  ctx.shadowBlur = 0;
  // footer mark: a lemon highlighter swipe behind the site name
  ctx.font = '700 30px "Instrument Sans", Arial, sans-serif';
  const label = 'theyellowpieces.com';
  const lw = ctx.measureText(label).width;
  ctx.fillStyle = '#F2D24A';
  ctx.fillRect(pad - 10, H - 150, lw + 20, 42);
  ctx.fillStyle = '#15181C';
  ctx.fillText(label, pad, H - 144);

  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}
