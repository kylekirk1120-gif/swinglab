// Library backup: one file holding every swing (with its video) and every range-session video.
// Layout: "SWLB1\n" + 10-digit header length + JSON header + the videos back to back.
// Built from Blob slices, so even a large library is never copied into memory at once.
const MAGIC = 'SWLB1\n';

export function packBackup(swings, sessions) {
  const parts = [], items = [];
  let off = 0;
  const add = (kind, rec) => {
    const { blob, ...meta } = rec;
    const entry = { kind, meta };
    if (blob) { entry.off = off; entry.size = blob.size; entry.type = blob.type || 'video/mp4'; entry.name = blob.name || ''; parts.push(blob); off += blob.size; }
    items.push(entry);
  };
  for (const s of sessions) add('session', s);
  for (const r of swings) add('swing', r);
  const header = new TextEncoder().encode(JSON.stringify({ app: 'SwingLab', made: Date.now(), items }));
  const len = String(header.length).padStart(10, '0');
  return new Blob([MAGIC, len, header, ...parts], { type: 'application/octet-stream' });
}

export async function unpackBackup(file) {
  const head = await file.slice(0, 16).text();
  if (!head.startsWith(MAGIC)) throw new Error("That isn't a SwingLab backup file.");
  const len = parseInt(head.slice(MAGIC.length, MAGIC.length + 10), 10);
  const start = MAGIC.length + 10;
  const h = JSON.parse(await file.slice(start, start + len).text());
  const base = start + len, swings = [], sessions = [];
  for (const it of h.items) {
    const rec = { ...it.meta };
    if (it.off != null) {
      const b = file.slice(base + it.off, base + it.off + it.size, it.type);
      rec.blob = it.name && typeof File !== 'undefined' ? new File([b], it.name, { type: it.type }) : b;
    }
    (it.kind === 'session' ? sessions : swings).push(rec);
  }
  return { swings, sessions, made: h.made };
}
