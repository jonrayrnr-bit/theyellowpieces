// Data layer. Talks to Supabase when it's set up; otherwise runs a demo
// mode with sample pieces kept in memory (handy for previews).
import { SUPABASE_URL, SUPABASE_KEY, SUPABASE_LIB } from './config.js';
import { demoSeed } from './demo.js';

let sb = null;
let mode = 'demo';
const listeners = new Set();

export async function init() {
  const forceDemo = new URLSearchParams(location.search).has('demo');
  if (!forceDemo && SUPABASE_URL && SUPABASE_KEY) {
    try {
      const { createClient } = await import(SUPABASE_LIB);
      sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
      });
      mode = 'live';
      sb.auth.onAuthStateChange(() => listeners.forEach((fn) => fn()));
    } catch (e) {
      console.warn('Supabase unavailable, running demo mode', e);
    }
  }
  if (mode === 'demo') demo.load();
  return mode;
}
export const getMode = () => mode;
export const onAuth = (fn) => listeners.add(fn);

const PIECE_SELECT =
  'id,kind,title,body,said_by,source_slug,writeup,started_at,aiming_for,color,backdrop,visibility,status,stuck_count,created_at,author_id,' +
  'photo_path,photo_has_text,photo_alt,image_svg,featured,featured_at,comment_count,from_title,passage,from_piece_id,' +
  'author:profiles!pieces_author_id_fkey(username),source:sources!pieces_source_slug_fkey(name,slug)';

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}
const fire = () => listeners.forEach((fn) => fn());

// ---------- Auth (same sign-in-by-emailed-code as YellowChecklist) ----------
export async function currentUser() {
  if (mode === 'demo') return demo.user;
  const { data } = await sb.auth.getSession();
  return data.session ? data.session.user : null;
}
export async function signInEmail(email) {
  if (mode === 'demo') { demo.signIn(email); fire(); return; }
  check(await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + '/' } }));
}
// The emailed code works in any browser or in the installed phone app,
// unlike the link, which only works in the browser that asked for it.
export async function verifyCode(email, token) {
  if (mode === 'demo') return;
  check(await sb.auth.verifyOtp({ email, token, type: 'email' }));
  fire();
}
export function authErrorFromUrl() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  return q.get('error_description') || h.get('error_description') || null;
}
export async function signOut() {
  if (mode === 'demo') { demo.user = null; fire(); return; }
  await sb.auth.signOut();
}
export async function myProfile() {
  const u = await currentUser();
  if (!u) return null;
  if (mode === 'demo') return demo.profiles.find((p) => p.id === u.id) || null;
  return check(await sb.from('profiles').select('*').eq('id', u.id).maybeSingle());
}
export async function createProfile(username) {
  const u = await currentUser();
  if (mode === 'demo') {
    if (demo.profiles.some((p) => p.username === username)) throw new Error('That username is taken.');
    demo.profiles.push({ id: u.id, username, bio: '' });
    return;
  }
  const res = await sb.from('profiles').insert({ id: u.id, username });
  if (res.error && res.error.code === '23505') throw new Error('That username is taken.');
  check(res);
}
export async function updateBio(bio) {
  const u = await currentUser();
  if (mode === 'demo') { demo.profiles.find((p) => p.id === u.id).bio = bio; return; }
  check(await sb.from('profiles').update({ bio }).eq('id', u.id));
}
export async function profileByUsername(username) {
  if (mode === 'demo') return demo.profiles.find((p) => p.username === username) || null;
  return check(await sb.from('profiles').select('*').eq('username', username).maybeSingle());
}

// ---------- Colors & sources ----------
let colorCache = null;
export async function colors() {
  if (!colorCache) colorCache = mode === 'demo' ? demo.colors : check(await sb.from('colors').select('*').order('sort'));
  return colorCache;
}
let sourceCache = null;
export async function sources() {
  if (!sourceCache) sourceCache = mode === 'demo' ? demo.sources : check(await sb.from('sources').select('*').order('sort'));
  return sourceCache;
}

// ---------- Pieces ----------
// Trending weighs conversation (replies) a little more than "stuck with me".
function hotScore(p) {
  const hours = (Date.now() - new Date(p.created_at).getTime()) / 3600000;
  return (p.stuck_count + 2 * (p.comment_count || 0) + 1) / Math.pow(hours + 2, 1.2);
}
// color: pieces the author marked with that color OR that readers highlighted with it.
export async function feed({ kind, color, authorId, sort = 'new', q, limit = 30, offset = 0, includePrivate = false } = {}) {
  let rows;
  if (mode === 'demo') {
    rows = demo.pieces.filter((p) => p.status !== 'draft' && (includePrivate || (p.visibility || 'public') === 'public'));
    if (kind) rows = rows.filter((p) => p.kind === kind);
    if (authorId) rows = rows.filter((p) => p.author_id === authorId);
    if (color) {
      const hl = new Set(demo.highlights.filter((h) => h.color === color).map((h) => h.piece_id));
      rows = rows.filter((p) => p.color === color || hl.has(p.id));
    }
    if (q) { const s = q.toLowerCase(); rows = rows.filter((p) => (p.title + ' ' + p.body + ' ' + p.said_by).toLowerCase().includes(s)); }
    rows = rows.map(demo.hydrate);
  } else {
    let query = sb.from('pieces').select(PIECE_SELECT).eq('status', 'published');
    if (!includePrivate) query = query.eq('visibility', 'public');
    if (kind) query = query.eq('kind', kind);
    if (authorId) query = query.eq('author_id', authorId);
    if (color) {
      const hl = check(await sb.from('highlights').select('piece_id').eq('color', color).limit(500));
      const ids = [...new Set(hl.map((h) => h.piece_id))];
      query = ids.length ? query.or(`color.eq.${color},id.in.(${ids.join(',')})`) : query.eq('color', color);
    }
    if (q) {
      const s = q.replace(/[%_,()]/g, '');
      query = query.or(`title.ilike.%${s}%,body.ilike.%${s}%,said_by.ilike.%${s}%`);
    }
    query = sort === 'top' ? query.order('stuck_count', { ascending: false }).order('created_at', { ascending: false }) : query.order('created_at', { ascending: false });
    // 'hot' is ranked here in the browser, so it pulls a pool first; 'new' and 'top' page on the server.
    rows = check(sort === 'hot' ? await query.limit(Math.max(200, offset + limit)) : await query.range(offset, offset + limit - 1));
  }
  if (sort === 'hot') rows.sort((a, b) => hotScore(b) - hotScore(a));
  else if (sort === 'top') rows.sort((a, b) => b.stuck_count - a.stuck_count);
  else rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return (mode === 'demo' || sort === 'hot') ? rows.slice(offset, offset + limit) : rows;
}
export async function drafts() {
  const u = await currentUser();
  if (!u) return [];
  if (mode === 'demo') return demo.pieces.filter((p) => p.author_id === u.id && p.status === 'draft').map(demo.hydrate);
  return check(await sb.from('pieces').select(PIECE_SELECT).eq('author_id', u.id).eq('status', 'draft').order('created_at', { ascending: false }));
}
export async function getPiece(id) {
  if (mode === 'demo') {
    const p = demo.pieces.find((x) => x.id === id);
    return p ? demo.hydrate(p) : null;
  }
  return check(await sb.from('pieces').select(PIECE_SELECT).eq('id', id).maybeSingle());
}
// Teacher's margin note on a piece: { note, pen } (pen: green, red or blue). Quietly empty if it isn't set up yet.
export async function marginNote(id) {
  if (mode === 'demo') { const x = demo.pieces.find((q) => q.id === id); return { note: x?.margin_note || '', pen: x?.margin_pen || 'green' }; }
  try {
    const r = await sb.rpc('piece_margin', { p_id: id });
    if (!r.error) return { note: r.data?.[0]?.note || '', pen: r.data?.[0]?.pen || 'green' };
    const o = await sb.rpc('piece_margin_note', { p_id: id });   // before the pen-color update was run
    return { note: o.error ? '' : (o.data || ''), pen: 'green' };
  } catch { return { note: '', pen: 'green' }; }
}
export async function setMarginNote(id, note, pen = 'green') {
  if (mode === 'demo') { Object.assign(demo.pieces.find((p) => p.id === id), { margin_note: note, margin_pen: pen }); return; }
  check(await sb.rpc('admin_set_margin_note', { p_id: id, p_note: note, p_pen: pen }));
}
// Newest pieces that carry a margin note (the homepage "From the margins" row).
export async function marginNotesRecent(limit = 4) {
  if (mode === 'demo') return demo.pieces.filter((p) => p.margin_note).slice(0, limit).map((p) => ({ id: p.id, note: p.margin_note, pen: p.margin_pen || 'green', kind: p.kind, title: p.title, body: p.body, photo_path: p.photo_path, photo_has_text: p.photo_has_text }));
  try { const r = await sb.rpc('margin_notes_recent', { p_limit: limit }); return r.error ? [] : (r.data || []); } catch { return []; }
}

// ---------- Phrase highlights (words a reader marked inside a piece) ----------
// Counts of phrases that 2+ readers marked: [{ a, b, t, n }].
export async function phraseCounts(pieceId) {
  if (mode === 'demo') return [];
  try { const r = await sb.rpc('phrase_highlight_counts', { p_piece: pieceId }); return r.error ? [] : (r.data || []).map((x) => ({ ...x, n: Number(x.n) })); } catch { return []; }
}
// The signed-in reader's own saved highlights (one piece, or all of them), newest first.
export async function myPhrases(pieceId = null) {
  const u = await currentUser(); if (!u || mode === 'demo') return [];
  try {
    let q = sb.from('phrase_highlights').select('piece_id,a,b,t,color,created_at').order('created_at', { ascending: false }).limit(400);
    if (pieceId) q = q.eq('piece_id', pieceId);
    const r = await q; return r.error ? [] : r.data;
  } catch { return []; }
}
export async function addPhrase(pieceId, h) {
  const u = await currentUser(); if (!u || mode === 'demo') return;
  try { await sb.from('phrase_highlights').upsert({ piece_id: pieceId, user_id: u.id, a: h.a, b: h.b, t: h.t, color: h.c || 'yellow' }, { onConflict: 'user_id,piece_id,a,b', ignoreDuplicates: true }); } catch {}
}
export async function clearPhrases(pieceId) {
  const u = await currentUser(); if (!u || mode === 'demo') return;
  try { await sb.from('phrase_highlights').delete().eq('piece_id', pieceId).eq('user_id', u.id); } catch {}
}
// Email list signup from the homepage (anyone can add an address; only admins can read the list).
export async function subscribe(email) {
  if (mode === 'demo') return;
  const { error } = await sb.from('subscribers').insert({ email: email.toLowerCase() });
  if (error && error.code !== '23505') throw new Error(error.message); // already subscribed counts as success
}
export async function createPiece(piece) {
  const u = await currentUser();
  if (mode === 'demo') {
    const id = 'demo-' + Math.random().toString(36).slice(2, 10);
    demo.pieces.unshift({ said_by: '', writeup: '', started_at: '', aiming_for: '', title: '', ...piece,
      id, author_id: u.id, stuck_count: 0, created_at: new Date().toISOString() });
    return id;
  }
  const { spoke_to_me, ...base } = piece;
  if (spoke_to_me) {   // saved when the database has the column; otherwise the post still goes through without it
    const r = await sb.from('pieces').insert({ ...base, spoke_to_me, author_id: u.id }).select('id').single();
    if (!r.error) return r.data.id;
  }
  return check(await sb.from('pieces').insert({ ...base, author_id: u.id }).select('id').single()).id;
}
// The part of a shared line the sharer said spoke to them ('' if none, or if the column isn't there yet).
export async function spokeTo(id) {
  if (mode === 'demo') return demo.pieces.find((p) => p.id === id)?.spoke_to_me || '';
  try { const r = await sb.from('pieces').select('spoke_to_me').eq('id', id).maybeSingle(); return r.error ? '' : (r.data?.spoke_to_me || ''); } catch { return ''; }
}
// Admin edit of a piece's words and settings (photo and featured go through setPieceMedia).
export async function updatePiece(id, fields) {
  if (mode === 'demo') { Object.assign(demo.pieces.find((p) => p.id === id), fields); return; }
  check(await sb.rpc('admin_update_piece', {
    p_id: id, p_title: fields.title ?? null, p_body: fields.body ?? null, p_said_by: fields.said_by ?? null,
    p_writeup: fields.writeup ?? null, p_aiming_for: fields.aiming_for ?? null, p_started_at: fields.started_at ?? null,
    p_color: fields.color ?? null, p_source_slug: fields.source_slug ?? null,
  }));
}
// Admin: set which piece a line is an excerpt from, the passage around it, and (optionally) the full piece's id.
export async function setPassage(id, { from_title = '', passage = '', from_piece_id = null } = {}) {
  if (mode === 'demo') { Object.assign(demo.pieces.find((p) => p.id === id), { from_title, passage, from_piece_id }); return; }
  check(await sb.rpc('admin_set_passage', { p_id: id, p_from_title: from_title, p_passage: passage, p_from_piece: from_piece_id }));
}
// Admin: move a piece to another section (quote, piece, poem, line, story, humor, sketch, photo).
export async function setPieceKind(id, kind) {
  if (mode === 'demo') { demo.pieces.find((p) => p.id === id).kind = kind; return; }
  check(await sb.rpc('admin_set_piece_kind', { p_id: id, p_kind: kind }));
}
export async function publishDraft(id) {
  if (mode === 'demo') { demo.pieces.find((p) => p.id === id).status = 'published'; return; }
  check(await sb.from('pieces').update({ status: 'published', updated_at: new Date().toISOString() }).eq('id', id));
}
export async function deletePiece(id) {
  if (mode === 'demo') { demo.pieces = demo.pieces.filter((p) => p.id !== id); return; }
  check(await sb.from('pieces').delete().eq('id', id));
}

// ---------- "This stuck with me" ----------
export async function myStuck(ids) {
  const u = await currentUser();
  if (!u || !ids.length) return new Set();
  if (mode === 'demo') return new Set(demo.stuck.filter((s) => s.user_id === u.id).map((s) => s.piece_id));
  const rows = check(await sb.from('stuck').select('piece_id').eq('user_id', u.id).in('piece_id', ids));
  return new Set(rows.map((r) => r.piece_id));
}
export async function setStuck(id, on) {
  const u = await currentUser();
  if (mode === 'demo') {
    const p = demo.pieces.find((x) => x.id === id);
    if (on) { demo.stuck.push({ user_id: u.id, piece_id: id }); p.stuck_count++; }
    else { demo.stuck = demo.stuck.filter((s) => !(s.user_id === u.id && s.piece_id === id)); p.stuck_count--; }
    return;
  }
  if (on) check(await sb.from('stuck').insert({ piece_id: id, user_id: u.id }));
  else check(await sb.from('stuck').delete().eq('piece_id', id).eq('user_id', u.id));
}

// ---------- Emoji reactions ----------
// One reaction per person per piece. If the reactions table isn't set up yet, these quietly report "unavailable".
export async function reactionsFor(ids) {
  const out = { ok: true, counts: {}, mine: {} };
  if (!ids.length) return out;
  const u = await currentUser();
  if (mode === 'demo') {
    demo.reactions.filter((r) => ids.includes(r.piece_id)).forEach((r) => {
      (out.counts[r.piece_id] ||= {})[r.emoji] = (out.counts[r.piece_id][r.emoji] || 0) + 1;
      if (u && r.user_id === u.id) out.mine[r.piece_id] = r.emoji; });
    return out;
  }
  try {
    const rows = check(await sb.rpc('reaction_counts', { ids }));
    rows.forEach((r) => { (out.counts[r.piece_id] ||= {})[r.emoji] = Number(r.n); });
    if (u) check(await sb.from('reactions').select('piece_id,emoji').eq('user_id', u.id).in('piece_id', ids)).forEach((r) => { out.mine[r.piece_id] = r.emoji; });
  } catch { out.ok = false; }
  return out;
}
export async function setReaction(id, emoji) {   // emoji = null removes it
  const u = await currentUser();
  if (mode === 'demo') {
    demo.reactions = demo.reactions.filter((r) => !(r.user_id === u.id && r.piece_id === id));
    if (emoji) demo.reactions.push({ user_id: u.id, piece_id: id, emoji });
    return;
  }
  if (emoji) check(await sb.from('reactions').upsert({ piece_id: id, user_id: u.id, emoji }, { onConflict: 'user_id,piece_id' }));
  else check(await sb.from('reactions').delete().eq('piece_id', id).eq('user_id', u.id));
}

// ---------- Readers' highlights ----------
// Returns { counts: {color: n}, mine: Set(color) } for one piece.
export async function highlightsFor(pieceId) {
  const u = await currentUser();
  const rows = mode === 'demo'
    ? demo.highlights.filter((h) => h.piece_id === pieceId)
    : check(await sb.from('highlights').select('color,user_id').eq('piece_id', pieceId));
  const counts = {};
  rows.forEach((r) => { counts[r.color] = (counts[r.color] || 0) + 1; });
  const mine = new Set(u ? rows.filter((r) => r.user_id === u.id).map((r) => r.color) : []);
  return { counts, mine };
}
export async function setHighlight(pieceId, color, on) {
  const u = await currentUser();
  if (mode === 'demo') {
    if (on) demo.highlights.push({ user_id: u.id, piece_id: pieceId, color });
    else demo.highlights = demo.highlights.filter((h) => !(h.user_id === u.id && h.piece_id === pieceId && h.color === color));
    return;
  }
  if (on) check(await sb.from('highlights').insert({ piece_id: pieceId, color, user_id: u.id }));
  else check(await sb.from('highlights').delete().eq('piece_id', pieceId).eq('color', color).eq('user_id', u.id));
}

// ---------- Comments & reports ----------
export async function comments(pieceId) {
  if (mode === 'demo') return demo.comments.filter((c) => c.piece_id === pieceId).map(demo.hydrateComment);
  return check(await sb.from('comments').select('id,body,created_at,author_id,author:profiles!comments_author_id_fkey(username)').eq('piece_id', pieceId).order('created_at'));
}
export async function addComment(pieceId, body) {
  const u = await currentUser();
  if (mode === 'demo') { demo.comments.push({ id: Date.now(), piece_id: pieceId, author_id: u.id, body, created_at: new Date().toISOString() }); return; }
  check(await sb.from('comments').insert({ piece_id: pieceId, body, author_id: u.id }));
}
export async function deleteComment(id) {
  if (mode === 'demo') { demo.comments = demo.comments.filter((c) => c.id !== id); return; }
  check(await sb.from('comments').delete().eq('id', id));
}
export async function report({ pieceId = null, commentId = null, reason = '' }) {
  const u = await currentUser();
  if (mode === 'demo') return;
  check(await sb.from('reports').insert({ piece_id: pieceId, comment_id: commentId, reason, reporter_id: u.id }));
}

// ---------- Photos ----------
// Photos live in the Supabase "photos" bucket (public to view, admins upload).
export function photoUrl(path) {
  if (!path) return '';
  if (/^(blob:|data:|https?:)/.test(path)) return path;
  if (mode === 'demo') return 'demo/photos/' + path;
  return `${SUPABASE_URL}/storage/v1/object/public/photos/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// The downsizer: shrinks a photo to web size (WebP) before it's stored.
// The full-size original stays on your computer.
// Returns { blob, width, height, origWidth, origHeight }.
export async function resizePhoto(file, maxEdge = 1600, quality = 0.82) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  let blob = await new Promise((r) => c.toBlob(r, 'image/webp', quality));
  if (!blob || blob.type !== 'image/webp') blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  // Already small enough? Keep the original rather than a bigger re-encode.
  if (s === 1 && /^image\/(jpeg|webp)$/.test(file.type) && file.size <= blob.size) blob = file;
  return { blob, width: c.width, height: c.height, origWidth: bmp.width, origHeight: bmp.height };
}
// Stores an already-downsized photo; returns its path in the photos bucket.
export async function uploadBlob(blob) {
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const d = new Date();
  const path = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.${ext}`;
  if (mode === 'demo') return URL.createObjectURL(blob);
  check(await sb.storage.from('photos').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false }));
  return path;
}
export async function uploadPhoto(file, maxEdge = 1600) {
  return uploadBlob((await resizePhoto(file, maxEdge)).blob);
}
// Removes a photo file from storage (only files this site stored, not outside links).
export async function removePhotoFile(path) {
  if (!path || mode === 'demo' || /^(blob:|data:|https?:)/.test(path)) return;
  await sb.storage.from('photos').remove([path]);
}

// ---------- Admin ----------
export async function isAdmin() {
  const u = await currentUser();
  if (!u) return false;
  if (mode === 'demo') return true; // so the preview can show the admin page
  const rows = check(await sb.from('admins').select('user_id').eq('user_id', u.id));
  return rows.length > 0;
}
// fields: { photo_path, photo_has_text, photo_alt, featured } (leave any out to keep it as is)
export async function setPieceMedia(id, fields) {
  if (mode === 'demo') {
    const p = demo.pieces.find((x) => x.id === id);
    if (fields.featured === true && !p.featured) p.featured_at = new Date().toISOString();
    Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null) p[k] = v; });
    return;
  }
  check(await sb.rpc('admin_set_piece_media', {
    p_id: id, p_photo_path: fields.photo_path ?? null, p_photo_has_text: fields.photo_has_text ?? null,
    p_photo_alt: fields.photo_alt ?? null, p_featured: fields.featured ?? null,
  }));
}

// Attach (or remove, with '') a Writing Desk image. Admins only.
export async function setPieceImage(id, svg) {
  if (mode === 'demo') { const p = demo.pieces.find((x) => x.id === id); if (p) p.image_svg = svg || ''; return; }
  check(await sb.rpc('admin_set_piece_image', { p_id: id, p_svg: svg || '' }));
}

// ---------- Featured ----------
export async function featured(limit = 3) {
  let rows;
  if (mode === 'demo') rows = demo.pieces.filter((p) => p.featured && p.status !== 'draft').map(demo.hydrate);
  else rows = check(await sb.from('pieces').select(PIECE_SELECT).eq('featured', true).eq('status', 'published').order('featured_at', { ascending: false }).limit(limit));
  rows.sort((a, b) => new Date(b.featured_at || 0) - new Date(a.featured_at || 0));
  return rows.slice(0, limit);
}

// ---------- Pick-one pairs ----------
const VOTE_KEY = 'yp-voter';
const VOTES_KEY = 'yp-votes';
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return null; }
function voterKey() {
  let k = store(VOTE_KEY);
  if (!k) { k = crypto.randomUUID().replace(/-/g, ''); store(VOTE_KEY, k); }
  return k;
}
export function myVotes() { try { return JSON.parse(store(VOTES_KEY) || '{}'); } catch { return {}; } }

async function piecesByIds(ids) {
  if (!ids.length) return [];
  if (mode === 'demo') return demo.pieces.filter((p) => ids.includes(p.id)).map(demo.hydrate);
  return check(await sb.from('pieces').select(PIECE_SELECT).in('id', ids));
}
export async function pairs({ includeInactive = false } = {}) {
  let rows;
  if (mode === 'demo') rows = demo.pairs.filter((x) => includeInactive || x.active);
  else {
    let q = sb.from('pairs').select('id,a_piece,b_piece,active,created_at').order('created_at', { ascending: false });
    if (!includeInactive) q = q.eq('active', true);
    rows = check(await q);
  }
  const ps = await piecesByIds([...new Set(rows.flatMap((r) => [r.a_piece, r.b_piece]))]);
  const byId = Object.fromEntries(ps.map((p) => [p.id, p]));
  return rows.filter((r) => byId[r.a_piece] && byId[r.b_piece]).map((r) => ({ ...r, a: byId[r.a_piece], b: byId[r.b_piece] }));
}
export async function vote(pairId, choice) {
  const votes = myVotes();
  if (!votes[pairId]) {
    if (mode === 'demo') demo.votes.push({ pair_id: pairId, choice });
    else {
      const res = await sb.from('pair_votes').insert({ pair_id: pairId, voter_key: voterKey(), choice });
      if (res.error && res.error.code !== '23505') throw new Error(res.error.message);
    }
    votes[pairId] = choice;
    store(VOTES_KEY, JSON.stringify(votes));
  }
  return pairResults(pairId);
}
export async function pairResults(pairId) {
  if (mode === 'demo') {
    const v = demo.votes.filter((x) => x.pair_id === pairId);
    return { a: v.filter((x) => x.choice === 'a').length, b: v.filter((x) => x.choice === 'b').length };
  }
  const rows = check(await sb.rpc('pair_results', { p_pair: pairId }));
  const r = rows[0] || { a_votes: 0, b_votes: 0 };
  return { a: Number(r.a_votes), b: Number(r.b_votes) };
}
export async function addPair(aId, bId) {
  if (mode === 'demo') { demo.pairs.unshift({ id: Date.now(), a_piece: aId, b_piece: bId, active: true, created_at: new Date().toISOString() }); return; }
  check(await sb.from('pairs').insert({ a_piece: aId, b_piece: bId }));
}
export async function setPairActive(id, active) {
  if (mode === 'demo') { demo.pairs.find((x) => x.id === id).active = active; return; }
  check(await sb.from('pairs').update({ active }).eq('id', id));
}
export async function removePair(id) {
  if (mode === 'demo') { demo.pairs = demo.pairs.filter((x) => x.id !== id); return; }
  check(await sb.from('pairs').delete().eq('id', id));
}

// ---------- Demo store ----------
const demo = {
  user: null, profiles: [], colors: [], sources: [], pieces: [], stuck: [], reactions: [], highlights: [], comments: [], pairs: [], votes: [],
  load() { Object.assign(this, structuredClone(demoSeed)); this.pieces.forEach((p) => { p.status ||= 'published'; p.visibility ||= 'public'; p.started_at ||= ''; p.aiming_for ||= ''; }); },
  signIn(email) { this.user = { id: 'demo-user-' + email.toLowerCase(), email }; },
  hydrate(p) {
    const src = demo.sources.find((s) => s.slug === p.source_slug);
    return {
      photo_path: '', photo_has_text: false, photo_alt: '', featured: false, from_title: '', passage: '', from_piece_id: null,
      ...p,
      comment_count: demo.comments.filter((c) => c.piece_id === p.id).length,
      author: { username: (demo.profiles.find((x) => x.id === p.author_id) || {}).username || 'someone' },
      source: src ? { name: src.name, slug: src.slug } : null,
    };
  },
  hydrateComment(c) {
    return { ...c, author: { username: (demo.profiles.find((p) => p.id === c.author_id) || {}).username || 'someone' } };
  },
};
