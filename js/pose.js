// Runs MediaPipe Pose over a swing video, on the device, and hands the landmarks to the analysis engine.
import { PoseLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';
import { analyzeFrames, PHASES, quickLooks, findSwings, closerLooks, ENGINE_VERSION } from './swing-analysis.js';

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL = new URL('../models/pose_landmarker_full.task', import.meta.url).href;
let landmarkerP = null, tracker = null, ts = 0;

function getLandmarker() {
  if (!landmarkerP) landmarkerP = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const make = delegate => {
      // A phone can take back an app's graphics memory when its screen goes dark or another app opens. From then on the tracker
      // sees nobody, without any error. So forget it when that happens: whatever needs it next makes a new one.
      const canvas = document.createElement('canvas');
      canvas.addEventListener('webglcontextlost', () => { landmarkerP = tracker = null; });
      return PoseLandmarker.createFromOptions(fileset, {
        canvas, baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4
      });
    };
    try { tracker = await make('GPU'); } catch (e) { console.warn('GPU pose failed, using CPU', e); tracker = await make('CPU'); }
    return tracker;
  })().catch(e => { landmarkerP = null; throw e; });
  return landmarkerP;
}

// The tracker follows a body from one frame to the next, so two videos fed to it at once corrupt each other's
// results. Every job that uses it takes its turn.
let queueTail = Promise.resolve(), busy = 0;
function exclusive(fn, progress) {
  if (busy && progress) progress(0, 'Waiting for the other breakdown to finish…');
  busy++;
  const run = queueTail.then(fn);
  queueTail = run.catch(() => {}).finally(() => busy--);
  return run;
}

// Small still pictures of the swing, kept beside the tracking. Some phones show a paused video as a black box;
// the player falls back to these so there is always a picture under the body lines.
function stillMaker(v) {
  const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  const x = c.getContext('2d'), out = [];
  return {
    async add(t) {
      x.drawImage(v, 0, 0, c.width, c.height);
      // toDataURL, not toBlob: toBlob waits for an idle moment, which made each picture take ~90 ms instead of ~5.
      const b = atob(c.toDataURL('image/jpeg', 0.75).split(',')[1]), u = new Uint8Array(b.length);
      for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
      const blob = new Blob([u], { type: 'image/jpeg' });
      const s = { t, blob }; out.push(s); return s;
    },
    list: () => out.sort((a, b) => a.t - b.t)
  };
}

/** Which way the shoulders and hips face, in degrees, from the tracker's 3-D points (seen from above). */
function headings(world) {
  const heading = (l, r) => +(Math.atan2(world[l].z - world[r].z, world[l].x - world[r].x) * 180 / Math.PI).toFixed(1);
  return [heading(11, 12), heading(23, 24)];
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
function once(el, ev, ms = 8000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { el.removeEventListener(ev, h); rej(new Error(`Timed out waiting for video (${ev})`)); }, ms);
    const h = () => { clearTimeout(t); res(); };
    el.addEventListener(ev, h, { once: true });
  });
}
/** Seek and wait for the frame. Returns the decoded frame's own timestamp when the browser reports it, else null. */
async function seek(v, t) {
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return null;
  // Listen for the new frame before jumping: it is often on screen before 'seeked' fires, and then listening afterwards waits for nothing.
  const shown = v.requestVideoFrameCallback && new Promise(r => v.requestVideoFrameCallback((now, md) => r(md.mediaTime)));
  const p = once(v, 'seeked');
  v.currentTime = t;
  await p;
  if (!shown) return null;
  const at = await Promise.race([shown, sleep(60).then(() => null)]);
  if (at == null || Math.abs(at - t) < 0.3) return at;
  await sleep(60); return null; // that was a late frame from before the jump: give the right one time to be decoded
}

/**
 * Analyze a swing video.
 * opts: { fps, view ('auto'|'faceon'|'dtl'), club, mirrored, hand (picked by the user), clip:{start,end} (part of a longer video), maxFrames (fewer = faster),
 *   stills:false (skip the step-through pictures; they are made when the swing is opened), onProgress(fraction, label), signal }
 * returns analysis object to store on the swing record.
 */
export function analyzeSwing(blob, opts = {}) { return exclusive(() => analyzeSwingNow(blob, opts), opts.onProgress); }
async function analyzeSwingNow(blob, opts) {
  const progress = opts.onProgress || (() => {});
  const check = () => { if (opts.signal && opts.signal.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  progress(0, 'Loading body tracking…');
  const lm = await getLandmarker();
  check();

  // A hidden, on-page video element (iOS decodes frames more reliably when it is in the document).
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  const url = URL.createObjectURL(blob);
  try {
    v.src = url;
    await once(v, 'loadeddata', 15000);
    if (v.duration === Infinity) { v.currentTime = 1e101; await once(v, 'durationchange').catch(() => {}); }
    const full = v.duration, W = v.videoWidth, H = v.videoHeight;
    if (!isFinite(full) || !W) throw new Error("This video couldn't be read.");
    const c0 = opts.clip ? Math.max(0, opts.clip.start) : 0, dur = opts.clip ? Math.min(full, opts.clip.end) : full;
    const fps = opts.fps || 30;
    const frames = new Map();
    let done = 0, total = 1;
    const stills = stillMaker(v);

    const sample = async (t, still) => {
      t = Math.max(c0, Math.min(dur - 0.001, t));
      if (frames.has('q' + Math.round(t * 1000))) return;
      check();
      const mt = await seek(v, t);
      frames.set('q' + Math.round(t * 1000), null);
      done++;
      // Sampling faster than the video's frame rate lands on the same frame twice; a repeated frame looks like
      // the golfer standing still, which would confuse the swing timing. Keep one sample per real frame.
      const ft = mt != null && isFinite(mt) ? mt : v.currentTime;
      if (mt != null && frames.has(Math.round(ft * 1000))) return;
      if (still && opts.stills !== false) await stills.add(ft);
      ts += 40; // VIDEO mode needs increasing timestamps
      const r = lm.detectForVideo(v, ts);
      const pts = r && r.landmarks && r.landmarks[0];
      frames.set(Math.round(ft * 1000), pts ? { t: ft, lm: pts.map(p => [+p.x.toFixed(4), +p.y.toFixed(4), +(p.visibility ?? 1).toFixed(2)]), turn: headings(r.worldLandmarks[0]) } : { t: ft, lm: null });
    };
    const list = () => [...frames.values()].filter(f => f && f.lm).sort((a, b) => a.t - b.t);

    // Pass 1: quick scan of the whole clip to find the swing, and a closer look wherever the hands moved fast.
    const coarse = quickLooks(c0, dur);
    total = coarse.length;
    const keep = Math.max(2, Math.ceil(total / 60)); // enough pictures of the rest of the video
    for (const [k, t] of coarse.entries()) { await sample(t, k % keep === 0); progress(0.05 + 0.35 * done / total, 'Finding your swing…'); }
    if (list().length < 5) throw new Error('No golfer found in this video. Make sure your whole body is in frame.');
    for (const t of closerLooks(list(), W, H)) await sample(t, true);

    // Pass 2: every frame (up to a limit) through the swing itself.
    const rough = analyzeFrames(list(), W, H);
    let a0 = c0, a1 = dur;
    if (!rough.error) {
      const span = Math.max(0.3, rough.phases.finish - rough.phases.address);
      a0 = rough.phases.address - 0.35 * span; a1 = rough.phases.finish + 0.25 * span;
    }
    a0 = Math.max(c0, a0); a1 = Math.min(dur, a1);
    const step = Math.max(1 / fps, (a1 - a0) / (opts.maxFrames || 200));
    const dense = []; for (let t = a0; t <= a1; t += step) dense.push(t);
    done = 0; total = dense.length;
    const every = Math.ceil(dense.length / 100);
    for (const [k, t] of dense.entries()) { await sample(t, k % every === 0); progress(0.4 + 0.5 * done / total, 'Tracking your body through the swing…'); }

    const all = list();
    const result = analyzeFrames(all, W, H, opts.view || 'auto', { club: opts.club, mirrored: opts.mirrored, hand: opts.hand });
    if (result.error) throw new Error(result.error);

    progress(0.92, 'Building your report…');
    const thumbs = await thumbsFrom(v, all, result.phases, W, H);
    progress(1, 'Done');
    return { v: 1, createdAt: Date.now(), W, H, fps, viewChoice: opts.view || 'auto', frames: all, thumbs, clean: true, ...result, stills: stills.list() };
  } finally {
    URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); v.remove();
  }
}

/** Pictures of each position (no body lines: they hide the golfer). */
async function thumbsFrom(v, frames, phases, W, H) {
  const thumbs = {};
  const th = 220, tw = Math.round(th * W / H);
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const x = c.getContext('2d');
  for (const ph of PHASES) {
    const t = phases[ph.id];
    await seek(v, t);
    x.drawImage(v, 0, 0, tw, th);
    thumbs[ph.id] = c.toDataURL('image/jpeg', 0.72);
  }
  return thumbs;
}

/** Rebuild the position pictures after re-scoring moved a position (no tracking needed). */
export async function rebuildThumbs(blob, analysis) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  const url = URL.createObjectURL(blob);
  try {
    v.src = url;
    await once(v, 'loadeddata', 15000);
    if (v.duration === Infinity) { v.currentTime = 1e101; await once(v, 'durationchange').catch(() => {}); }
    return await thumbsFrom(v, analysis.frames, analysis.phases, analysis.W, analysis.H);
  } finally {
    URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); v.remove();
  }
}

/** Still pictures for a swing that was broken down before they were kept (no tracking needed). */
export async function buildStills(blob, analysis, onStill) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  const url = URL.createObjectURL(blob);
  try {
    v.src = url;
    await once(v, 'loadeddata', 15000);
    if (v.duration === Infinity) { v.currentTime = 1e101; await once(v, 'durationchange').catch(() => {}); }
    // The swing positions first, then the gaps between them, coarse to fine, so the pictures are useful right away.
    const f = analysis.frames, n = Math.ceil(f.length / 100), stills = stillMaker(v), seen = new Set(), order = [];
    const want = t => { const k = Math.round(t * 1000); if (!seen.has(k)) { seen.add(k); order.push(t); } };
    Object.values(analysis.phases).forEach(want);
    for (const step of [16, 8, 4, 2, 1]) for (let k = 0; k < f.length; k += n * step) want(f[k].t);
    for (const t of order) { await seek(v, t); const s = await stills.add(t); if (s && onStill) onStill(s); }
    return stills.list();
  } finally {
    URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); v.remove();
  }
}

/** Re-grade stored frames (new camera view, club, mirrored video, hand, or a newer engine) — no re-tracking needed. */
export function regrade(analysis, view, club = analysis.club, mirrored = analysis.mirrored, hand = analysis.handChoice) {
  const r = analyzeFrames(analysis.frames, analysis.W, analysis.H, view, { club, mirrored, hand });
  if (r.error) return { ...analysis, engine: ENGINE_VERSION };
  return { ...analysis, ...r, viewChoice: view };
}

/**
 * Range session: scan a long recording and return each full swing as {start, end, impact}.
 * Looks about 7 times a second (a 5-minute session is ~2000 looks), then again more closely wherever the hands moved fast.
 */
export function scanSession(blob, opts = {}) { return exclusive(() => scanSessionNow(blob, opts), opts.onProgress); }
async function scanSessionNow(blob, opts) {
  const progress = opts.onProgress || (() => {});
  const check = () => { if (opts.signal && opts.signal.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  progress(0, 'Loading body tracking…');
  const lm = await getLandmarker();
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  const url = URL.createObjectURL(blob);
  try {
    v.src = url;
    await once(v, 'loadeddata', 15000);
    if (v.duration === Infinity) { v.currentTime = 1e101; await once(v, 'durationchange').catch(() => {}); }
    const dur = v.duration, W = v.videoWidth, H = v.videoHeight;
    if (!isFinite(dur) || !W) throw new Error("This video couldn't be read.");
    const step = Math.max(0.14, dur / 3000), frames = [];
    const look = async t => {
      check();
      await seek(v, t);
      ts += 40;
      const r = lm.detectForVideo(v, ts), pts = r && r.landmarks && r.landmarks[0];
      if (pts) frames.push({ t: v.currentTime, lm: pts.map(p => [p.x, p.y, p.visibility ?? 1]) });
    };
    for (let t = 0, k = 0, n = Math.ceil(dur / step); t < dur; t += step, k++) {
      await look(t);
      if (k % 5 === 0) progress(0.8 * k / n, `Looking for swings… ${Math.round(t)}s of ${Math.round(dur)}s`);
    }
    const closer = closerLooks(frames, W, H);
    for (const [k, t] of closer.entries()) {
      await look(t);
      if (k % 5 === 0) progress(0.8 + 0.2 * k / closer.length, 'Taking a closer look at the swings…');
    }
    frames.sort((a, b) => a.t - b.t);
    progress(1, 'Done');
    return { duration: dur, W, H, frames, swings: findSwings(frames, W, H) };
  } finally {
    URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); v.remove();
  }
}

/** One look at a playing <video>: the landmarks of the person in it, null when nobody is there, or undefined when it can't look right now
 *  (a recorded swing is being read, or the tracker was lost and is being made again). */
function look(v) {
  if (!tracker) { getLandmarker().catch(() => {}); return undefined; }
  if (busy || !v.videoWidth || v.readyState < 2) return undefined;
  let r; ts += 40;
  try { r = tracker.detectForVideo(v, ts); } catch (e) { console.warn('live tracking', e); landmarkerP = tracker = null; return undefined; } // broken: the next look makes a new one
  const p = r && r.landmarks && r.landmarks[0]; return p ? p.map(q => [q.x, q.y, q.visibility ?? 1]) : null;
}
/** For the live camera: loads the tracker, then hands back the function that looks. */
export async function liveTracker() { await getLandmarker(); return look; }
