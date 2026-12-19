// Background music: one soft loop under a piece, matched to its words.
// Off until a visitor taps "Sound" (browsers only allow audio after a tap).
// The loops, their tags and the matching rules come from the music bible; the hand-picked
// match for each existing quote is in audio/music/music-map.json. New pieces get a keyword
// guess, and a piece can always be forced with ?music=<loop id> on its link.

const BASE = 'audio/music/';
let cfg = null;
let ctx = null;
let master = null;
let on = false;
let cur = null;          // { id, src, gain }
let wanted = null;       // loop id the current page would like
let gen = 0;             // newest request wins when pages change fast
const buffers = new Map();
let btn = null;

// ---------- matching ----------
export const norm = (s) => String(s ?? '')
  .replace(/==([^=]+?)==/g, '$1').replace(/<[^>]+>/g, ' ').toLowerCase()
  .replace(/[’‘]/g, "'").replace(/\//g, ' ').replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim();

const TURN = /\b(but|still|anyway|yet|however|someday|though|hope)\b/;

// Keyword guess for a piece nobody has hand-matched yet. Bible rules 3, 4 and 8.
export function guess(text, tracks, fallback) {
  const t = norm(text);
  if (!t) return fallback;
  const words = new Set(t.split(' '));
  let best = fallback, bs = 0;
  for (const tr of tracks) {
    if (!tr.keywords?.length) continue;
    let s = 0;
    for (const k of tr.keywords) if (words.has(k)) s++;
    if (s > bs) { best = tr.id; bs = s; }
  }
  if (!bs) return fallback;
  if (best === 'whisper-walk-9') {            // restricted: only when clearly somber
    if (TURN.test(t)) return 'what-we-learned'; // dark but turns toward relief
    if (bs < 2) return fallback;
  }
  return best;
}

export function pickLoop(p, c = cfg) {
  if (!c) return null;
  const ids = new Set(c.tracks.map((t) => t.id));
  const forced = new URLSearchParams(location.hash.split('#')[1]?.split('?')[1] || '').get('music');
  if (forced && ids.has(forced)) return forced;
  if (p?.music && ids.has(p.music)) return p.music;      // manual choice always wins
  const body = p?.body || '';
  const title = p?.title || '';
  for (const text of [body, title, `${title} ${body}`]) {
    const hit = c.quotes[norm(text)];
    if (hit) return hit;
  }
  return guess(`${title} ${body}`.slice(0, 1500), c.tracks, c.fallback);
}

// ---------- playback ----------
async function load(id) {
  if (buffers.has(id)) return buffers.get(id);
  const t = cfg.tracks.find((x) => x.id === id);
  const res = await fetch(BASE + t.file);
  const buf = await ctx.decodeAudioData(await res.arrayBuffer());
  buffers.set(id, buf);
  return buf;
}

async function play(id) {
  if (!on || !ctx || !id) return;
  if (cur?.id === id) return;
  const mine = ++gen;
  let buf;
  try { buf = await load(id); } catch { return; }
  if (mine !== gen || !on) return;
  const now = ctx.currentTime, fade = cfg.fade_seconds;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + fade);
  src.connect(gain).connect(master);
  src.start(now);
  const old = cur;
  cur = { id, src, gain };
  if (old) {
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + fade);
    old.src.stop(now + fade + 0.1);
  }
  paint();
}

function stopAll() {
  gen++;
  if (cur && ctx) {
    const now = ctx.currentTime;
    cur.gain.gain.cancelScheduledValues(now);
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, now);
    cur.gain.gain.linearRampToValueAtTime(0, now + 0.6);
    cur.src.stop(now + 0.7);
    cur = null;
  }
}

function paint() {
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(on));
  btn.textContent = on ? '♪ Sound on' : '♪ Sound off';
  const t = cur && cfg.tracks.find((x) => x.id === cur.id);
  const by = document.getElementById('sound-by'); if (by) by.hidden = !on;
  btn.title = on && t ? `Hummed by J. Ray · ${t.label}. Tap to turn off.` : 'Tap to play soft background music.';
}

async function toggle() {
  if (!on) {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (!master) { master = ctx.createGain(); master.gain.value = cfg.level; master.connect(ctx.destination); }
    await ctx.resume();
    on = true;
    paint();
    await play(wanted || cfg.fallback);
  } else {
    on = false;
    stopAll();
    paint();
  }
}

// Called once at start. Does nothing (and shows no button) if the music files aren't there.
export async function initMusic(buttonId = 'sound') {
  btn = document.getElementById(buttonId);
  if (!btn) return;
  try {
    const res = await fetch(BASE + 'music-map.json');
    if (!res.ok) throw new Error('no map');
    cfg = await res.json();
  } catch { btn.hidden = true; return; }
  btn.hidden = false;
  btn.onclick = () => { toggle().catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
  paint();
}

// Which loop a piece would play (null until the music map has loaded). Cards use this to take on its mood.
export const moodFor = (p) => (cfg ? pickLoop(p) : null);

// A piece page: pick its loop; if sound is on, glide to it (only when it is a different loop).
export function musicForPiece(p) {
  if (!cfg) return;
  wanted = pickLoop(p);
  if (on) play(wanted);
}

// Any other page: keep whatever is playing (one loop across a feed); start the default if nothing is.
export function musicForPage() {
  if (!cfg) return;
  if (on && !cur) play(wanted || cfg.fallback);
}
