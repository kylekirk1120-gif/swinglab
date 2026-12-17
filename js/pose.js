// Runs MediaPipe Pose over a swing video, on the device, and hands the landmarks to the analysis engine.
import { PoseLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';
import { analyzeFrames, PHASES, drawPose, nearestFrame } from './swing-analysis.js';

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const MODEL = new URL('../models/pose_landmarker_full.task', import.meta.url).href;
let landmarkerP = null, ts = 0;

function getLandmarker() {
  if (!landmarkerP) landmarkerP = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    const make = delegate => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4
    });
    try { return await make('GPU'); } catch (e) { console.warn('GPU pose failed, using CPU', e); return await make('CPU'); }
  })().catch(e => { landmarkerP = null; throw e; });
  return landmarkerP;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
function once(el, ev, ms = 8000) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { el.removeEventListener(ev, h); rej(new Error(`Timed out waiting for video (${ev})`)); }, ms);
    const h = () => { clearTimeout(t); res(); };
    el.addEventListener(ev, h, { once: true });
  });
}
async function seek(v, t) {
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return;
  const p = once(v, 'seeked');
  v.currentTime = t;
  await p;
  // Make sure the new frame is actually decoded before we read it.
  if (v.requestVideoFrameCallback) await Promise.race([new Promise(r => v.requestVideoFrameCallback(() => r())), sleep(60)]);
}

/**
 * Analyze a swing video.
 * opts: { fps, view ('auto'|'faceon'|'dtl'), onProgress(fraction, label), signal }
 * returns analysis object to store on the swing record.
 */
export async function analyzeSwing(blob, opts = {}) {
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
    const dur = v.duration, W = v.videoWidth, H = v.videoHeight;
    if (!isFinite(dur) || !W) throw new Error("This video couldn't be read.");
    const fps = opts.fps || 30;
    const frames = new Map();
    let done = 0, total = 1;

    const sample = async t => {
      t = Math.max(0, Math.min(dur - 0.001, t));
      const key = Math.round(t * 1000);
      if (frames.has(key)) return;
      check();
      await seek(v, t);
      ts += 40; // VIDEO mode needs increasing timestamps
      const r = lm.detectForVideo(v, ts);
      const pts = r && r.landmarks && r.landmarks[0];
      frames.set(key, pts ? { t: v.currentTime, lm: pts.map(p => [+p.x.toFixed(4), +p.y.toFixed(4), +(p.visibility ?? 1).toFixed(2)]) } : { t: v.currentTime, lm: null });
      done++;
    };
    const list = () => [...frames.values()].filter(f => f.lm).sort((a, b) => a.t - b.t);

    // Pass 1: quick scan of the whole clip to find the swing.
    const coarseStep = Math.max(0.1, dur / 120);
    const coarse = []; for (let t = 0; t < dur; t += coarseStep) coarse.push(t);
    total = coarse.length;
    for (const t of coarse) { await sample(t); progress(0.05 + 0.35 * done / total, 'Finding your swing…'); }
    if (list().length < 5) throw new Error('No golfer found in this video. Make sure your whole body is in frame.');

    // Pass 2: every frame (up to ~200) through the swing itself.
    const rough = analyzeFrames(list(), W, H);
    let a0 = 0, a1 = dur;
    if (!rough.error) {
      const span = Math.max(0.3, rough.phases.finish - rough.phases.address);
      a0 = rough.phases.address - 0.35 * span; a1 = rough.phases.finish + 0.25 * span;
    }
    a0 = Math.max(0, a0); a1 = Math.min(dur, a1);
    const step = Math.max(1 / fps, (a1 - a0) / 200);
    const dense = []; for (let t = a0; t <= a1; t += step) dense.push(t);
    done = 0; total = dense.length;
    for (const t of dense) { await sample(t); progress(0.4 + 0.5 * done / total, 'Tracking your body through the swing…'); }

    const all = list();
    const result = analyzeFrames(all, W, H, opts.view || 'auto');
    if (result.error) throw new Error(result.error);

    // Thumbnails of each position with the skeleton drawn on.
    progress(0.92, 'Building your report…');
    const thumbs = {};
    const th = 220, tw = Math.round(th * W / H);
    const c = document.createElement('canvas'); c.width = tw; c.height = th;
    const x = c.getContext('2d');
    for (const ph of PHASES) {
      const t = result.phases[ph.id];
      await seek(v, t);
      x.drawImage(v, 0, 0, tw, th);
      const f = nearestFrame(all, t, 0.2);
      if (f) drawPose(x, f.lm, tw, th, 2);
      thumbs[ph.id] = c.toDataURL('image/jpeg', 0.72);
    }
    progress(1, 'Done');
    return { v: 1, createdAt: Date.now(), W, H, fps, viewChoice: opts.view || 'auto', frames: all, thumbs, ...result };
  } finally {
    URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); v.remove();
  }
}

/** Re-grade stored frames with a different camera view (no re-tracking needed). */
export function regrade(analysis, view) {
  const r = analyzeFrames(analysis.frames, analysis.W, analysis.H, view);
  if (r.error) return analysis;
  return { ...analysis, ...r, viewChoice: view };
}

export { drawPose, nearestFrame, PHASES };
