// Synthetic swing generator: produces MediaPipe-style landmark frames for a stick golfer
// with known timing and optional faults, so the analysis engine can be tested without video.
const W = 1000, H = 1000;

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const ease = x => x * x * (3 - 2 * x);

// Piecewise eased interpolation over keyframes [{t, v:[x,y]}] (or scalar v)
function track(keys, t) {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) {
      const u = ease((t - a.t) / (b.t - a.t));
      return Array.isArray(a.v) ? [a.v[0] + (b.v[0] - a.v[0]) * u, a.v[1] + (b.v[1] - a.v[1]) * u] : a.v + (b.v - a.v) * u;
    }
  }
  return keys[keys.length - 1].v;
}

/**
 * opts: view 'faceon'|'dtl', fps, tempo (backswing seconds), down (downswing seconds),
 * faults: { sway, hipImpact, headImpact, leadBend, wing, earlyExt, standUp }
 */
export function makeSwing(opts = {}) {
  const o = { view: 'faceon', fps: 60, back: 0.9, down: 0.3, noise: 1.5, seed: 1, lefty: false, ...opts };
  const f = { sway: -10, hipImpact: 40, headTop: -15, headImpact: -8, leadBendTop: 0, wing: 0, earlyExt: 0, standUp: 0, ...(opts.faults || {}) };
  const rand = rng(o.seed);
  const n = () => (rand() + rand() + rand() - 1.5) * o.noise;
  const t0 = 0.6, tTop = t0 + o.back, tImp = tTop + o.down, tThru = tImp + 0.12, tFin = tImp + 0.55;
  const tEnd = o.dropArms ? tFin + 1.6 : tFin + 0.8;
  const frames = [];
  const mir = o.lefty ? (p => [W - p[0], p[1]]) : (p => p);

  for (let k = 0; k * (1 / o.fps) <= tEnd; k++) {
    const t = k / o.fps;
    const lm = new Array(33).fill(null).map(() => [W / 2, H / 2]);
    if (o.view === 'faceon') {
      // Right-handed golfer facing the camera: target is screen right (+x), trail is screen left.
      const hands = track([{ t: 0, v: [500, 620] }, { t: t0, v: [500, 620] }, { t: t0 + o.back * 0.45, v: [400, 520] },
        { t: tTop, v: [370, 200] }, { t: tTop + o.down * 0.6, v: [420, 560] }, { t: tImp, v: [530, 620] },
        { t: tThru, v: [590, 520] }, { t: tFin, v: [630, 220] }, { t: tEnd, v: [630, 230] }], t);
      const hipX = track([{ t: 0, v: 0 }, { t: t0, v: 0 }, { t: tTop, v: f.sway }, { t: tImp, v: f.hipImpact }, { t: tFin, v: 90 }, { t: tEnd, v: 90 }], t);
      const headX = track([{ t: 0, v: 0 }, { t: t0, v: 0 }, { t: tTop, v: f.headTop }, { t: tImp, v: f.headImpact }, { t: tFin, v: 40 }, { t: tEnd, v: 40 }], t);
      const shX = (hipX + headX) / 2;
      // As the chest turns away from the camera the shoulders look narrower.
      const half = track([{ t: 0, v: 60 }, { t: t0, v: 60 }, { t: t0 + o.back * 0.45, v: 45 }, { t: tTop, v: 30 }, { t: tImp, v: 55 }, { t: tFin, v: 25 }, { t: tEnd, v: 25 }], t);
      lm[0] = [500 + headX, 280];
      lm[11] = [500 + half + shX, 350]; lm[12] = [500 - half + shX, 350];
      lm[23] = [545 + hipX, 550]; lm[24] = [455 + hipX, 550];
      lm[27] = [590 + (f.stance || 0), 900]; lm[28] = [410 - (f.stance || 0), 900];
      if (f.setupTilt) { lm[11][0] -= f.setupTilt; lm[12][0] -= f.setupTilt; lm[0][0] -= f.setupTilt; }
      lm[25] = [(lm[23][0] + lm[27][0]) / 2, 725]; lm[26] = [(lm[24][0] + lm[28][0]) / 2, 725];
      lm[26][0] += track([{ t: 0, v: 0 }, { t: tTop, v: 0 }, { t: tImp, v: 30 }, { t: tEnd, v: 30 }], t); // trail knee drives in
      lm[15] = [hands[0] + 4, hands[1]]; lm[16] = [hands[0] - 4, hands[1] + 6];
      // Lead (left, index 11/13/15) arm bend: push elbow sideways from the shoulder–wrist midpoint.
      const bendTop = track([{ t: 0, v: 0 }, { t: t0, v: 0 }, { t: tTop, v: f.leadBendTop }, { t: tImp, v: 0 }, { t: tThru, v: f.wing }, { t: tFin, v: 40 }, { t: tEnd, v: 40 }], t);
      const elbow = (sh, wr, b) => { const m = [(sh[0] + wr[0]) / 2, (sh[1] + wr[1]) / 2]; const dx = wr[0] - sh[0], dy = wr[1] - sh[1], L = Math.hypot(dx, dy) || 1; return [m[0] - dy / L * b, m[1] + dx / L * b]; };
      lm[13] = elbow(lm[11], lm[15], bendTop); lm[14] = elbow(lm[12], lm[16], 25);
    } else {
      // Down the line, right-handed: golfer faces screen right (ball is +x of the hips).
      const hands = track([{ t: 0, v: [600, 700] }, { t: t0, v: [600, 700] }, { t: t0 + o.back * 0.45, v: [575, 560] },
        { t: tTop, v: [380, 220] }, { t: tTop + o.down * 0.6, v: [590, 600] }, { t: tImp, v: [615, 700] },
        { t: tThru, v: [560, 540] }, { t: tFin, v: [420, 200] }, { t: tEnd, v: [420, 210] }], t);
      const hipX = track([{ t: 0, v: 0 }, { t: t0, v: 0 }, { t: tTop, v: -5 }, { t: tImp, v: f.earlyExt }, { t: tFin, v: f.earlyExt + 20 }, { t: tEnd, v: f.earlyExt + 20 }], t);
      const up = track([{ t: 0, v: 0 }, { t: t0, v: 0 }, { t: tTop, v: f.standUp * 0.3 }, { t: tImp, v: f.standUp }, { t: tFin, v: 60 }, { t: tEnd, v: 60 }], t);
      // standing up: shoulders move back (−x) and up (−y)
      const shx = 590 - up * 1.0 + hipX * 0.6 + (f.bendExtra || 0), shy = 340 - up * 0.35;
      lm[0] = [shx + 50, shy - 40];
      lm[11] = [shx + 5, shy]; lm[12] = [shx - 5, shy];
      lm[23] = [455 + hipX, 560]; lm[24] = [445 + hipX, 560];
      lm[25] = [505 + hipX * 0.5 + (f.kneeOut || 0), 730]; lm[26] = [500 + hipX * 0.5 + (f.kneeOut || 0), 730];
      lm[27] = [470, 900]; lm[28] = [465, 900];
      lm[15] = [hands[0] + 3, hands[1]]; lm[16] = [hands[0] - 3, hands[1] + 5];
      lm[13] = [(lm[11][0] + hands[0]) / 2, (lm[11][1] + hands[1]) / 2 + 10]; lm[14] = [(lm[12][0] + hands[0]) / 2 - 10, (lm[12][1] + hands[1]) / 2 + 15];
    }
    lm[7] = [lm[0][0] + 12, lm[0][1] - 5]; lm[8] = [lm[0][0] - 12, lm[0][1] - 5]; // ears
    if (o.dropArms && t > tFin + 0.5) {
      // After holding the finish, drop the arms fast (faster than the downswing) and stand there.
      const u = Math.min(1, (t - tFin - 0.5) / 0.15), y = lm[15][1] + (650 - lm[15][1]) * u;
      lm[15] = [lm[15][0], y]; lm[16] = [lm[16][0], y + 6];
    }
    for (const i of [29, 31]) lm[i] = [lm[27][0], lm[27][1] + 10];
    for (const i of [30, 32]) lm[i] = [lm[28][0], lm[28][1] + 10];
    lm[30][1] -= track([{ t: 0, v: 0 }, { t: tImp, v: 0 }, { t: tFin, v: 50 }, { t: tEnd, v: 50 }], t); // trail heel comes up
    const out = lm.map(p => { const q = mir(p); return [(q[0] + n()) / W, (q[1] + n()) / H, 0.95]; });
    // MediaPipe labels by the person's own left/right, so a mirrored (left-handed) golfer swaps sides.
    if (o.lefty) for (const [a, b] of [[7, 8], [11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]]) [out[a], out[b]] = [out[b], out[a]];
    frames.push({ t, lm: out });
  }
  return { frames, W, H, truth: { address: t0, top: tTop, impact: tImp, finish: tFin } };
}
