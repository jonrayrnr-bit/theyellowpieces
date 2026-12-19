// Opens a .zip in the browser (no library): returns its pictures and .csv list as File objects.
// Handles the usual "stored" and "deflate" zips that Windows, Mac and Claude make.
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', csv: 'text/csv' };

export async function unzip(file) {
  const buf = await file.arrayBuffer();
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip');
  const n = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out = [];
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const full = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    const name = full.split('/').pop();
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (!name || full.endsWith('/') || full.startsWith('__MACOSX') || name.startsWith('.') || !MIME[ext]) continue;
    const lh = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const data = u8.subarray(lh, lh + csize);
    let bytes = data;
    if (method === 8) bytes = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else if (method !== 0) continue;
    out.push(new File([bytes], name, { type: MIME[ext] }));
  }
  return out;
}
