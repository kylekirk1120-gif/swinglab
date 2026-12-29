// SwingLab swing analysis engine.
// Input: body landmarks per video frame (MediaPipe Pose, 33 points, normalized 0..1).
// Output: swing positions (address → finish), measurements with target ranges, and coaching fixes.
// Pure functions only (no DOM), so it can be tested in Node.

import { LM, sidesOf, mid, dist, median, medianNear, deg, clamp, jointAngle } from './geometry.js';
import { computeMetrics, diagnose, postureScore } from './checks.js';
import { sided } from './faults.js';
export { LM, jointAngle };

// Bump when measurements or thresholds change: stored swings are re-scored from their saved tracking data.
export const ENGINE_VERSION = 6;

export const PHASES = [
  { id: 'address', label: 'Address' },
  { id: 'takeaway', label: 'Takeaway' },
  { id: 'backswing', label: 'Backswing' },
  { id: 'top', label: 'Top' },
  { id: 'downswing', label: 'Downswing' },
  { id: 'impact', label: 'Impact' },
  { id: 'through', label: 'Follow-through' },
  { id: 'finish', label: 'Finish' }
];

export const POSE_LINES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30]
];

/** Turn raw frames into pixel-space, lightly smoothed series.
 *  frames: [{t, lm:[[x,y,vis],...33], turn:[shoulders, hips]}]; turn = 3-D headings in degrees, missing in older recordings. */
export function prepare(frames, W, H) {
  const fr = frames.filter(f => f && f.lm && f.lm.length >= 29).sort((a, b) => a.t - b.t);
  const n = fr.length;
  const raw = fr.map(f => f.lm.map(l => [l[0] * W, l[1] * H]));
  const vis = fr.map(f => f.lm.map(l => l[2] ?? 1));
  const t = fr.map(f => f.t);
  const dts = []; for (let i = 1; i < n; i++) dts.push(t[i] - t[i - 1]);
  const step = median(dts) || 0.033, gap = step * 3;
  // 1-2-1 smoothing between neighbours that are close in time (removes tracking jitter).
  const P = raw.map((pts, i) => pts.map((p, k) => {
    const prev = i > 0 && t[i] - t[i - 1] <= gap ? raw[i - 1][k] : null;
    const next = i < n - 1 && t[i + 1] - t[i] <= gap ? raw[i + 1][k] : null;
    if (!prev || !next) return p;
    return [(prev[0] + 2 * p[0] + next[0]) / 4, (prev[1] + 2 * p[1] + next[1]) / 4];
  }));
  // Both hands are on the grip, so when one wrist is hidden (common for the far hand) follow the one the tracker is sure of.
  const hands = P.map((p, i) => {
    const wl = vis[i][LM.lWr] ** 4 + 1e-6, wr = vis[i][LM.rWr] ** 4 + 1e-6;
    return [0, 1].map(k => (p[LM.lWr][k] * wl + p[LM.rWr][k] * wr) / (wl + wr));
  });
  const sh = P.map(p => mid(p[LM.lSh], p[LM.rSh]));
  const hip = P.map(p => mid(p[LM.lHip], p[LM.rHip]));
  const head = P.map(p => mid(p[LM.lEar], p[LM.rEar])); // the ears, not the nose: turning the head isn't moving it
  const L = median(sh.map((s, i) => dist(s, hip[i]))) || 1; // torso length: the body's own ruler
  return { n, t, P, vis, hands, sh, hip, head, turn: fr.map(f => f.turn), gap: step, L, W, H };
}

// Heights below are in torso lengths above the hips. Hands no higher than this count as "down at the ball"
// (a driver is struck with the hands a little above the hip line, seen from the front).
const HANDS_DOWN = 0.3;
const handHeight = (S, i) => (S.hip[i][1] - S.hands[i][1]) / S.L;

/** Find the eight swing positions. Returns {idx:{address,...}, times:{...}, cutStart} or {error}. */
export function detectPhases(S) {
  const { n, t, hands } = S;
  if (n < 10) return { error: 'Not enough frames with a person in them.' };
  const drop = new Array(n).fill(0); // how fast the hands are moving down the screen
  for (let i = 1; i < n - 1; i++) drop[i] = (hands[i + 1][1] - hands[i - 1][1]) / (t[i + 1] - t[i - 1] || 1e-3);

  // The downswing is where the hands drop fastest — but dropping the arms after the finish can be fast too,
  // so a real downswing must be followed by the hands getting down to the ball and rising high again (the follow-through).
  const peaks = [];
  for (let i = 1; i < n - 1; i++) if (drop[i] > 0 && drop[i] >= drop[i - 1] && drop[i] >= drop[i + 1]) peaks.push(i);
  peaks.sort((a, b) => drop[b] - drop[a]);
  const followedThrough = i => {
    let low = false;
    for (let j = i; j < n; j++) {
      if (handHeight(S, j) < HANDS_DOWN) low = true;
      else if (low && handHeight(S, j) > 0.5) return true;
    }
    return false;
  };
  if (!peaks.length) return { error: 'No downswing found.' };
  // Try the fastest drops that lead into a follow-through first; keep the first that makes a complete, sane swing.
  // (A fast arm-drop after the finish, a waggle, or a jump cut in the video fails the checks and is skipped.)
  const cands = [...peaks.filter(followedThrough), ...peaks.filter(i => !followedThrough(i))];
  let firstErr = null;
  for (const iDown of cands) {
    const r = phasesFrom(S, iDown);
    if (!r.error) return r;
    firstErr = firstErr || r;
  }
  return firstErr;
}

/** The start of the swing: going back from the backswing, the last moment the hands were still.
 *  Speeds are judged against this swing's own backswing, so slow motion and real time work the same. */
function findAddress(S, high) {
  const { n, t, hands, L } = S;
  let low = high;
  for (let i = high; i >= 0; i--) {
    if (hands[i][1] > hands[low][1]) low = i; else if (hands[i][1] < hands[low][1] - 0.3 * L) break;
  }
  const lowEnough = hands[high][1] + 0.7 * (hands[low][1] - hands[high][1]);
  let rise = high; while (rise > 0 && hands[rise][1] < lowEnough) rise--;
  const lift = (t[high] - t[rise]) || 1e-3, still = 0.2 * dist(hands[rise], hands[high]) / lift;
  const speedAt = i => {
    let a = i, b = i;
    while (a > 0 && t[i] - t[a] < 0.06 * lift) a--;
    while (b < n - 1 && t[b] - t[i] < 0.06 * lift) b++;
    return dist(hands[a], hands[b]) / (t[b] - t[a] || 1e-3);
  };
  // The latest still moment wins, unless the hands were clearly lower in an earlier one (then it was a pause partway back).
  const limit = t[rise] - 1.5 * lift;
  let address = -1, first = rise;
  for (let i = rise; i >= 0 && t[i] >= limit; i--) {
    first = i;
    if (speedAt(i) <= still && (address < 0 || hands[i][1] > hands[address][1] + 0.15 * L)) address = i;
  }
  if (address >= 0) return { address, cutStart: false };
  if (first === 0) return { address: 0, cutStart: true }; // the clip starts after the club is already moving
  // Never quite still (a waggle that flows into the swing): take the quietest moment.
  address = first;
  for (let i = first; i <= rise; i++) if (speedAt(i) < speedAt(address)) address = i;
  return { address, cutStart: false };
}

/** Impact, from the hands' path: seen from the front they are at their lowest; seen from behind they also reach
 *  their farthest point out toward the ball. (Checked against frame-by-frame video of a tour pro.) Also gives the lowest point itself. */
function findImpact(S, top, iDown, address) {
  const { n, t, hands, hip, L } = S;
  const height = i => handHeight(S, i);
  let end = n - 1, wentLow = false;
  for (let i = iDown; i < n; i++) {
    if (height(i) < HANDS_DOWN) wentLow = true;
    else if (wentLow && height(i) > 0.5) { end = i; break; }
  }
  let lowest = Math.min(top + 1, n - 1);
  for (let i = lowest; i <= end; i++) if (height(i) < height(lowest)) lowest = i;
  if (detectView(S, address).view === 'faceon') return { impact: lowest, lowest };
  const ballDir = Math.sign(hands[address][0] - hip[address][0]) || 1;
  const reach = i => (hands[i][0] - hip[i][0]) * ballDir / L;
  let farthest = lowest;
  for (let i = top + 1; i <= end && (i <= lowest || height(i) < height(lowest) + 0.15); i++) if (reach(i) > reach(farthest)) farthest = i;
  return { impact: nearestIdx(S, (t[lowest] + t[farthest]) / 2), lowest };
}

function phasesFrom(S, iDown) {
  const { n, t, hands, P, L } = S;
  const height = i => handHeight(S, i);
  let high = iDown;
  for (let i = iDown; i >= 0; i--) {
    if (hands[i][1] < hands[high][1]) high = i; else if (hands[i][1] > hands[high][1] + 0.3 * L) break;
  }
  if (height(high) < 0.5)
    return { error: 'No full swing found: the hands never got above the chest. (Chips and putts are not analyzed.)' };
  // Good players' hands hang near their highest point for a moment; the top is when they leave it to come down.
  const atTheTop = i => hands[i][1] < hands[high][1] + 0.08 * L;
  let top = high, arrive = high;
  for (let i = high; i < iDown; i++) if (atTheTop(i)) top = i;
  while (arrive > 0 && atTheTop(arrive - 1)) arrive--;

  const { address, cutStart } = findAddress(S, high);
  const { impact, lowest } = findImpact(S, top, iDown, address);
  // Sanity check: at address and impact a golfer's hands are always down near the belt. If not, tracking lost the hands.
  if (height(address) > HANDS_DOWN || height(lowest) > HANDS_DOWN)
    return { error: "Couldn't follow your hands clearly through the swing, so the positions would be guesses. Make sure your hands and club aren't hidden behind your body, or try the other camera angle." };

  const firstWhere = (a, b, fn, fb) => { for (let i = a; i <= b; i++) if (fn(i)) return i; return fb; };
  const through = firstWhere(impact + 1, n - 1, i => height(i) >= HANDS_DOWN, Math.min(n - 1, impact + 2));
  // Finish: highest hand point after impact, before the arms come back down.
  let finish = through;
  for (let i = through; i < n; i++) {
    if (hands[i][1] < hands[finish][1]) finish = i; else if (hands[i][1] > hands[finish][1] + 0.3 * L) break;
  }
  const seenAs = handSeen(S, { address, top, finish }), leadShoulder = sidesOf(seenAs).lead.sh;
  const armLevel = i => hands[i][1] <= P[i][leadShoulder][1];
  const beltHigh = Math.max(0, height(address) + 0.12);
  const takeaway = firstWhere(address + 1, top - 1, i => height(i) >= beltHigh, Math.round(address + (top - address) * 0.4));
  const backswing = firstWhere(takeaway + 1, top - 1, armLevel, Math.round((takeaway + top) / 2));
  const downswing = firstWhere(top + 1, impact - 1, i => !armLevel(i), Math.round((top + impact) / 2));
  const idx = { address, takeaway, backswing, top, downswing, impact, through, finish };
  const order = PHASES.map(p => p.id);
  for (let k = 1; k < order.length; k++) idx[order[k]] = Math.max(idx[order[k]], idx[order[k - 1]]);
  const times = {}; for (const k in idx) times[k] = t[idx[k]];
  return { idx, times, pause: t[top] - t[Math.max(arrive, backswing)], cutStart, seenAs };
}

/** When to look for the swing in a video: ten times a second, as a downswing takes about a quarter of a second. With fewer looks, a long video's scan
 *  skips past the strike and takes walking back to the phone for the swing. (After 40 seconds of video the looks do get further apart.) */
export function quickLooks(from, to) {
  const step = Math.max(0.1, (to - from) / 400), times = [];
  for (let t = from; t < to; t += step) times.push(t);
  return times;
}

const otherHand = hand => hand === 'left' ? 'right' : 'left';

/** Which hand the video shows the golfer playing with, read from their body. The screen can't tell: a left-hander filmed from the target
 *  side, or from behind their back, moves across the picture just like a right-hander filmed from the usual side.
 *  Three clues, each plus for right-handed and minus for left-handed: the way the chest turns (counts double), the back heel coming up
 *  at the finish, and the back arm folding at the top. When they don't settle it, the hand picked by the user does. */
function handSeen(S, { address, top, finish }) {
  const { n, P, hands, hip, L } = S, near = (k, reach, fn) => medianNear(n, k, reach, fn), { lead, trail } = sidesOf('right');
  const chest = j => (P[j][lead.sh][0] - P[j][trail.sh][0]) / L; // plus = facing the camera
  const ballSide = near(address, 1, j => (hands[j][0] - hip[j][0]) / L);
  const handsBack = near(Math.round((address + 3 * top) / 4), (top - address) >> 2, j => (hands[j][0] - hands[address][0]) / L);
  // Away from the target at the top, toward it at the finish (which counts half: by then some golfers have relaxed or turned to the camera).
  const turn = ballSide * (near(top, 2, chest) - near(finish, 2, chest) / 2) - handsBack * near(address, 1, chest);
  const heelRise = side => (near(address, 1, j => P[j][side.heel][1]) - near(finish, 1, j => P[j][side.heel][1])) / L;
  const armAngle = side => near(top, 2, j => jointAngle(P[j][side.sh], P[j][side.el], P[j][side.wr]));
  const fromTheSide = clamp((Math.abs(ballSide) - 0.25) / 0.2, 0, 1); // from the front, how far an arm folds doesn't show
  const vote = 2 * clamp(turn / 0.4, -1, 1) + clamp((heelRise(trail) - heelRise(lead)) / 0.12, -1, 1) + fromTheSide * clamp((armAngle(lead) - armAngle(trail)) / 45, -1, 1);
  return S.pickedHand && Math.abs(vote) < 1 ? S.pickedHand : vote > 0 ? 'right' : 'left';
}

/** Face-on vs down-the-line: in face-on the shoulders are spread across the frame. */
export function detectView(S, address) {
  const p = S.P[address];
  const ratio = Math.abs(p[LM.lSh][0] - p[LM.rSh][0]) / S.L;
  return { view: ratio > 0.45 ? 'faceon' : 'dtl', ratio, confident: Math.abs(ratio - 0.45) > 0.12 };
}

/** Which way things go on the screen. view = the angle seen in the picture, even if another was picked by hand. Nothing is ever mirrored.
 *  farSide: the camera stands opposite the usual spot (on the target side, or behind the golfer's back), so everything goes the other way. */
export function directions(S, idx, view, seenAs) {
  const ballDir = Math.sign(S.hands[idx.address][0] - S.hip[idx.address][0]) || 1;
  // From the side, the hands hang out toward the ball at address (usually screen-right for a right-hander). From the front, they go to the trail side on the way back (usually screen-left).
  const trailDir = view === 'dtl' ? -ballDir : Math.sign(S.hands[idx.backswing ?? idx.top][0] - S.hands[idx.address][0]) || -1;
  return { trailDir, tgt: -trailDir, ballDir, seenAs, farSide: (trailDir < 0 ? 'right' : 'left') !== seenAs };
}

/** Seconds in each part of the swing. slow = how many times slower than life the clip plays (a real downswing takes about a quarter second). */
function rhythmOf({ times, pause, cutStart }) {
  const down = times.impact - times.top, back = times.top - times.address;
  return { back: back - pause, pause, down, ratio: cutStart || down <= 0 ? null : back / down, slow: down > 0.6 ? Math.round(down / 0.25) : 1 };
}

/** The same object with "lead"/"trail" in its texts turned into the golfer's own left/right. */
const inWords = (o, handed) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? sided(v, handed) : v]));

/** Full analysis from frames, exactly as filmed. view: 'auto' | 'faceon' | 'dtl'. opts: { club, mirrored, hand }.
 *  mirrored: the camera saved the video flipped (some selfie apps do), so a left-hander looks right-handed in it.
 *  hand: the golfer's hand when the user has picked it. seenAs = the hand the video shows; handed = the golfer's real hand, used in every text. */
export function analyzeFrames(frames, W, H, view = 'auto', opts = {}) {
  const S = prepare(frames, W, H);
  S.pickedHand = opts.hand && opts.mirrored ? otherHand(opts.hand) : opts.hand; // the way it shows in the video
  const ph = detectPhases(S);
  if (ph.error) return { error: ph.error };
  S.cutStart = ph.cutStart;
  const v = detectView(S, ph.idx.address), useView = view === 'auto' ? v.view : view;
  const D = directions(S, ph.idx, v.view, ph.seenAs), metrics = computeMetrics(S, ph.idx, D, useView, opts.club);
  const handed = opts.hand || (opts.mirrored ? otherHand(ph.seenAs) : ph.seenAs);
  const warnings = [], atImpact = S.vis[ph.idx.impact];
  if (Math.min(atImpact[LM.lWr], atImpact[LM.rWr], atImpact[LM.lHip], atImpact[LM.rHip]) < 0.5) warnings.push('Body tracking was unsure around impact (often motion blur). Filming in slow motion gives better results.');
  const otherView = v.confident && useView !== v.view ? v.view : ''; // the golfer picked one angle, the video clearly shows the other
  if (!v.confident && view === 'auto') warnings.push('Camera angle was hard to tell — check the view below is right.');
  if (ph.idx.impact - ph.idx.top < 4) warnings.push('Few frames were captured in the downswing; impact timing is approximate. Slow-motion video helps.');
  if (useView === 'dtl' && S.turn.every(Boolean) && !metrics.some(m => m.id === 'shoulderTurn')) warnings.push('Your shoulder and hip turn aren’t graded this time. The tracker lost sight of a shoulder near the top, so the numbers would be guesses. Short sleeves and more light can help.');
  if (ph.cutStart) warnings.push('The clip starts after the club is already moving, so tempo can’t be measured. Leave a second before the swing.');
  return { engine: ENGINE_VERSION, view: useView, autoView: v.view, otherView, viewRatio: v.ratio, handed, seenAs: ph.seenAs, trailDir: D.trailDir, handChoice: opts.hand || '', mirrored: !!opts.mirrored, club: opts.club || '', phases: ph.times, idx: ph.idx,
    metrics: metrics.map(m => inWords(m, handed)), issues: diagnose(metrics).map(i => inWords(i, handed)), score: postureScore(metrics), rhythm: rhythmOf(ph), warnings };
}

// ---------------------------------------------------------------------------------------------
// Comparing with a model (pro) swing
// ---------------------------------------------------------------------------------------------
/** Body angles at frame k, named from the golfer's own lead/trail side so lefties and righties compare directly. */
export function bodyAngles(S, k, handed, view, D) {
  const p = S.P[k], { lead, trail } = sidesOf(handed);
  const sh = S.sh[k], hp = S.hip[k];
  const out = [
    { id: 'leadArm', label: 'lead arm', v: jointAngle(p[lead.sh], p[lead.el], p[lead.wr]), j: [lead.el, lead.wr], tol: 25, more: 'straighter', less: 'more bent' },
    { id: 'trailArm', label: 'trail arm', v: jointAngle(p[trail.sh], p[trail.el], p[trail.wr]), j: [trail.el, trail.wr], tol: 25, more: 'straighter', less: 'more bent' },
    { id: 'leadKnee', label: 'lead knee', v: jointAngle(p[lead.hip], p[lead.kn], p[lead.an]), j: [lead.kn, lead.an], tol: 16, more: 'straighter', less: 'more flexed' },
    { id: 'trailKnee', label: 'trail knee', v: jointAngle(p[trail.hip], p[trail.kn], p[trail.an]), j: [trail.kn, trail.an], tol: 16, more: 'straighter', less: 'more flexed' },
    { id: 'handHeight', label: 'hand height', unit: '%', v: (sh[1] - S.hands[k][1]) / S.L * 100, tol: 20,
      more: 'higher', less: 'lower' }
  ];
  if (view === 'dtl') {
    out.push({ id: 'bend', label: 'forward bend', v: deg(Math.atan2((sh[0] - hp[0]) * D.ballDir, hp[1] - sh[1])), tol: 6, more: 'more bent over', less: 'more upright' });
  } else {
    out.push({ id: 'tilt', label: 'upper-body tilt (away from target)', v: deg(Math.atan2((sh[0] - hp[0]) * D.trailDir, hp[1] - sh[1])), tol: 6, more: 'tilted further back', less: 'more toward the target' });
    const line = (a, b) => deg(Math.atan2(p[b][1] - p[a][1], Math.abs(p[b][0] - p[a][0]) || 1e-6));
    out.push({ id: 'shoulders', label: 'shoulder line', v: line(lead.sh, trail.sh), tol: 8, more: 'steeper (trail shoulder lower)', less: 'flatter (trail shoulder higher)' });
    out.push({ id: 'hips', label: 'hip line', v: line(lead.hip, trail.hip), tol: 9, more: 'steeper (trail hip lower)', less: 'flatter (trail hip higher)' });
  }
  return out;
}

// A flat picture can't show an arm's bend while the arm points at the camera, or the shoulder line while the body is turning fast.
// So these are only compared where they can be measured well. The limits (tol) sit just above what the same swing shows when it is
// filmed and tracked again, so a difference on screen is a real one.
const COMPARE_AT = { leadArm: ['address', 'takeaway', 'top'], trailArm: ['address', 'takeaway', 'top'], shoulders: ['address', 'takeaway', 'top', 'impact'], handHeight: ['top'] };
/** Body angles around frame k: median of k±2 (tracking jitter), with the tracker's lowest confidence per item. */
function steadyAngles(S, k, handed, view, D) {
  const ks = [k - 2, k - 1, k, k + 1, k + 2].filter(j => j >= 0 && j < S.n);
  const sets = ks.map(j => bodyAngles(S, j, handed, view, D));
  return sets[0].map((it, n) => ({ ...it, v: median(sets.map(x => x[n].v)),
    conf: it.j ? Math.min(...ks.flatMap(j => it.j.map(q => S.vis[j][q]))) : 1 }));
}
function nearestIdx(S, t) { let b = 0; for (let i = 1; i < S.n; i++) if (Math.abs(S.t[i] - t) < Math.abs(S.t[b] - t)) b = i; return b; }

/** Compare a swing with a model swing (both analyses from analyzeFrames + frames/W/H). */
export function compareSwings(you, model) {
  const SU = prepare(you.frames, you.W, you.H), SM = prepare(model.frames, model.W, model.H);
  const view = you.view;
  const DU = directions(SU, you.idx, you.autoView, you.seenAs), DM = directions(SM, model.idx, model.autoView, model.seenAs);
  const rows = PHASES.map(ph => {
    const au = steadyAngles(SU, nearestIdx(SU, you.phases[ph.id]), you.seenAs, view, DU);
    const am = steadyAngles(SM, nearestIdx(SM, model.phases[ph.id]), model.seenAs, view, DM);
    const items = au.map((x, j) => ({ ...x, you: x.v, model: am[j].v, diff: x.v - am[j].v }))
      .filter((x, j) => x.conf >= 0.5 && am[j].conf >= 0.5 && (!COMPARE_AT[x.id] || COMPARE_AT[x.id].includes(ph.id)));
    return { phase: ph.id, label: ph.label, items };
  });
  const all = rows.flatMap(r => r.items.map(it => ({ ...it, phase: r.phase, phaseLabel: r.label, score: Math.abs(it.diff) / it.tol })));
  const top = all.filter(x => x.score > 1).sort((a, b) => b.score - a.score).slice(0, 4).map(x => {
    const u = x.unit === '%' ? '% of torso' : '°';
    return { phase: x.phase, id: x.id, score: x.score,
      text: sided(`At ${x.phaseLabel.toLowerCase()}, your ${x.label} is ${Math.round(Math.abs(x.diff))}${u} ${x.diff > 0 ? x.more : x.less} than the model's (${Math.round(x.you)}${x.unit === '%' ? '%' : '°'} vs ${Math.round(x.model)}${x.unit === '%' ? '%' : '°'}).`, you.handed) };
  });
  const metrics = you.metrics.map(m => {
    const mm = model.metrics.find(x => x.id === m.id);
    return mm ? { id: m.id, label: m.label, you: m.display, model: mm.display, status: m.status, modelStatus: mm.status, phase: m.phase } : null;
  }).filter(Boolean);
  return { sameView: you.view === model.view, mirrored: DU.trailDir !== DM.trailDir, rows, top, metrics };
}

const LR_PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
/** The moment in the model's video that matches time t in yours: the same swing position, or the same way between two positions. */
export function matchTime(you, model, t) {
  const ids = PHASES.map(p => p.id), tu = ids.map(k => you.phases[k]), tm = ids.map(k => model.phases[k]);
  if (t <= tu[0]) return tm[0] - (tu[0] - t);
  const last = ids.length - 1;
  for (let j = 0; j < last; j++) if (t <= tu[j + 1]) { const f = (t - tu[j]) / ((tu[j + 1] - tu[j]) || 1); return tm[j] + f * (tm[j + 1] - tm[j]); }
  return tm[last] + (t - tu[last]);
}
/**
 * The model's skeleton placed over your video at your time t: same swing position (timed to your phases),
 * mirrored if the two swing opposite ways on screen, scaled to your torso and anchored at your hips at address.
 * Returns normalized landmarks for your video, or null.
 */
export function ghostPose(you, model, t) {
  const f = nearestFrame(model.frames, matchTime(you, model, t), 0.25);
  const fa = nearestFrame(model.frames, model.phases.address, 0.25), ua = nearestFrame(you.frames, you.phases.address, 0.25);
  if (!f || !fa || !ua) return null;
  const mirror = you.trailDir !== model.trailDir;
  const toPx = lm => {
    let pts = lm.map(l => [l[0] * model.W, l[1] * model.H]);
    if (mirror) { pts = pts.map(p => [model.W - p[0], p[1]]); for (const [a, b] of LR_PAIRS) [pts[a], pts[b]] = [pts[b], pts[a]]; }
    return pts;
  };
  const hipMid = pts => mid(pts[23], pts[24]), torso = pts => dist(mid(pts[11], pts[12]), hipMid(pts));
  const mA = toPx(fa.lm), uA = ua.lm.map(l => [l[0] * you.W, l[1] * you.H]);
  const s = torso(uA) / (torso(mA) || 1), hm = hipMid(mA), hu = hipMid(uA);
  return toPx(f.lm).map(p => [((p[0] - hm[0]) * s + hu[0]) / you.W, ((p[1] - hm[1]) * s + hu[1]) / you.H, 1]);
}

/** Where the hands went, as [x, y, part] in 0..1 of the picture; part 0 = going back, 1 = coming down, 2 = after impact. */
export function handPath(a) {
  const S = prepare(a.frames, a.W, a.H), { address, top, impact, finish } = a.phases;
  return S.t.map((t, i) => ({ t, at: [S.hands[i][0] / a.W, S.hands[i][1] / a.H, t <= top ? 0 : t <= impact ? 1 : 2] }))
    .filter(x => x.t >= address && x.t <= finish).map(x => x.at);
}

/**
 * A clip whose playback speed changes partway (normal speed, then slow motion near impact — common on YouTube)
 * makes the swing's timing meaningless. Good players' tempo is almost always close to 3 : 1, so a model swing far
 * outside that is far more likely a speed change than the real thing. Returns a warning or null.
 */
export function clipSpeedWarning(a) {
  const back = a.phases.top - a.phases.address, down = a.phases.impact - a.phases.top;
  if (!(back > 0 && down > 0)) return null;
  const r = back / down;
  if (r >= 1.8 && r <= 4.8) return null;
  return `This clip's speed seems to change partway through: the swing measures ${r.toFixed(1)} : 1 backswing to downswing, ` +
    `and good players are almost always near 3 : 1. That usually means the video switches between normal speed and slow motion. ` +
    `Positions and body angles still compare fine, but its timing doesn't — a clip that's all real-time or all slow-motion is better.`;
}

// ---------------------------------------------------------------------------------------------
// Camera helper: is the golfer framed well enough for a good breakdown? (one live frame)
// ---------------------------------------------------------------------------------------------
/** lm: normalized landmarks of a single frame (or null). Returns {ok, view, tips:[{ok, text, big, say}]}, the most important first.
 *  big and say are for a golfer over at the ball: words to read from there, and words to say out loud. */
export function checkFraming(lm, W, H) {
  if (!lm) return { ok: false, view: null, tips: [{ ok: false, text: 'Step into the frame — nobody found yet', big: 'Can’t see you', say: 'I can’t see you. Step in front of the phone.' }] };
  const y = k => lm[k][1], x = k => lm[k][0], vis = k => lm[k][2] ?? 1;
  const tips = [];
  const headTop = y(0) - 0.6 * Math.abs(y(0) - (y(11) + y(12)) / 2);
  const feet = Math.max(y(27), y(28), y(31) ?? 0, y(32) ?? 0);
  const feetSeen = Math.min(vis(27), vis(28)) > 0.5 && feet < 0.97;
  // Room above the head for the hands at the top of the swing (about one head-to-hip length).
  const torso = Math.abs((y(23) + y(24)) / 2 - (y(11) + y(12)) / 2);
  const roomUp = headTop > Math.max(0.04, 0.55 * torso);
  const tooClose = !feetSeen && !roomUp && 'You’re too close. Move away from the phone.';
  tips.push({ ok: feetSeen, text: feetSeen ? 'Feet in frame' : 'Feet are cut off — tilt down or step back', big: 'Move away', say: tooClose || 'I can’t see your feet. Move away from the phone, or tilt it down.' });
  tips.push({ ok: roomUp, text: roomUp ? 'Room above your head for the top of the swing' : 'Leave more room above your head — step back or tilt up', big: 'Move away', say: tooClose || 'I need more room above your head. Move away from the phone, or tilt it up.' });
  const cx = (x(23) + x(24)) / 2, chest = (x(11) + x(12)) / 2;
  const L = Math.hypot((chest - cx) * W, torso * H) || 1;
  const ratio = Math.abs(x(11) - x(12)) * W / L;
  const view = ratio > 0.45 ? 'faceon' : 'dtl';
  const centred = cx > 0.25 && cx < 0.75;
  // Which way to move, in the golfer's own words. Facing the phone, their left is on the right of the picture. Side-on, the nose points
  // forward: about 0.36 torso lengths over the ball. Half turned away (0.13 or less, measured) it doesn't tell, so then don't guess.
  const toRight = cx < 0.5, nose = (x(0) - chest) * W / L;
  const way = view === 'faceon' ? (toRight === x(11) > x(12) ? 'left' : 'right') : Math.abs(nose) < 0.2 ? 'over' : toRight === nose > 0 ? 'forward' : 'back';
  tips.push({ ok: centred, text: centred ? 'Centred' : 'Move so you\'re nearer the middle of the frame', big: 'Move ' + way,
    say: { left: 'Move to your left.', right: 'Move to your right.', forward: 'Move forward.', back: 'Move back.', over: 'You’re off to one side. Stand right in front of the phone.' }[way] });
  // Measured: someone walking into the picture is noticed from 20% of its height up, and the score of a swing is the same at that size. 25% leaves some room.
  const h = feet - headTop, small = h <= 0.25, sizeOk = !small && h < 0.85;
  tips.push({ ok: sizeOk, text: small ? 'You look small — move the phone closer' : sizeOk ? 'Good size in the frame' : 'Too close — move the phone back a step',
    big: small ? 'Move closer' : 'Move away', say: small ? 'Move closer to the phone.' : 'Move away from the phone.' });
  return { ok: tips.every(t => t.ok), view, tips };
}

// ---------------------------------------------------------------------------------------------
// Range sessions: find every full swing in one long recording
// ---------------------------------------------------------------------------------------------
/**
 * The first pass over a session only looks a few times a second, which can skip right past the strike.
 * Returns the moments in between that need a closer look: around every fast move of the hands.
 */
export function closerLooks(frames, W, H, every = 0.035) {
  const { n, t, hands, L, gap } = prepare(frames, W, H), times = [];
  const jump = i => i > 0 && i < n ? dist(hands[i], hands[i - 1]) / L : 0;
  for (let i = 1; i < n; i++) if (Math.max(jump(i - 1), jump(i), jump(i + 1)) > 0.3 && t[i] - t[i - 1] <= 3 * gap)
    for (let at = t[i - 1] + every; at < t[i] - every / 2; at += every) times.push(at);
  return times;
}
/** frames: landmarks over a whole session (first pass plus closer looks). Returns [{start, end, impact}] in video time. */
export function findSwings(frames, W, H) {
  const fr = frames.filter(f => f && f.lm).sort((a, b) => a.t - b.t);
  const S = prepare(fr, W, H);
  if (S.n < 10) return [];
  const { t, hands, hip, L } = S, n = S.n;
  // Hand height relative to the hips, in torso lengths (+ = below the hips). Sparse sampling can miss the exact
  // low point at impact, so "low" here is generous; each cut clip gets the full, strict analysis afterwards.
  const rel = i => (hands[i][1] - hip[i][1]) / L;
  const vy = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) vy[i] = (hands[i + 1][1] - hands[i - 1][1]) / ((t[i + 1] - t[i - 1]) || 1e-3);
  const peaks = [];
  for (let i = 1; i < n - 1; i++) if (vy[i] > 0 && vy[i] >= vy[i - 1] && vy[i] >= vy[i + 1]) peaks.push(i);
  const shape = c => {
    // top: highest hands before the drop; must be a full backswing
    // Limits follow the swing's shape (and generous caps), not fixed seconds, so slow-motion clips work too.
    let top = c; for (let i = c; i >= 0 && t[c] - t[i] < 8; i--) { if (hands[i][1] < hands[top][1]) top = i; else if (hands[i][1] > hands[top][1] + 0.3 * L) break; }
    if (rel(top) > -0.5) return null;
    // impact: lowest hands within a second after the drop; must get back down near the hips
    let imp = c; for (let i = c; i < n && t[i] - t[c] < 4; i++) { if (hands[i][1] > hands[imp][1]) imp = i; else if (hands[i][1] < hands[imp][1] - 0.3 * L) break; }
    if (rel(imp) < -0.45) return null;
    // follow-through: hands rise high again after impact
    let fin = imp; for (let i = imp; i < n && t[i] - t[imp] < 10; i++) { if (hands[i][1] < hands[fin][1]) fin = i; else if (hands[i][1] > hands[fin][1] + 0.3 * L) break; }
    if (rel(fin) > -0.5) return null;
    // address: going back from the top, where the hands were down at the hips again
    let adr = top; for (let i = top; i >= 0 && t[top] - t[i] < 14; i--) { adr = i; if (rel(i) > -0.15) break; }
    // A swing goes straight through the ball. If the hands stay down there, it was the arms dropping after a finish, before the next swing.
    // "Stay" is judged against how fast the hands were moving, so slow motion works too (real swings: 1 to 7, dropped arms: 14 and up).
    const speed = Math.max(...vy.slice(top, imp + 1));
    let down = imp, up = imp; while (down > 0 && rel(down) > -0.5) down--; while (up < n - 1 && rel(up) > -0.5) up++;
    if ((t[up] - t[down]) * speed / L > 8) return null;
    // The hands leave the ball well before they reach hip height, and longer before it in slow motion.
    return { start: Math.max(0, t[adr] - Math.max(0.8, 1.5 * (t[imp] - t[top]))), end: t[fin] + 0.8, impact: t[imp], speed };
  };
  const cands = peaks.map(shape).filter(Boolean);
  if (!cands.length) return [];
  const maxV = Math.max(...cands.map(x => x.speed));
  const picked = [];
  for (const x of cands.filter(x => x.speed > 0.3 * maxV).sort((a, b) => b.speed - a.speed))
    if (picked.every(p => Math.abs(p.impact - x.impact) > 1.5)) picked.push(x);
  picked.sort((a, b) => a.impact - b.impact);
  const out = [];
  for (const x of picked) {
    const seg = { start: x.start, end: x.end, impact: x.impact }, prev = out[out.length - 1];
    if (prev && seg.start < prev.end) { const m = (prev.impact + seg.impact) / 2; seg.start = Math.max(seg.start, m); prev.end = Math.min(prev.end, seg.start); }
    out.push(seg);
  }
  return out;
}

/** Frame nearest to time t (frames sorted by t). */
export function nearestFrame(frames, t, tol = 0.08) {
  let lo = 0, hi = frames.length - 1;
  if (hi < 0) return null;
  while (lo < hi) { const m = (lo + hi) >> 1; if (frames[m].t < t) lo = m + 1; else hi = m; }
  let best = frames[lo];
  if (lo > 0 && Math.abs(frames[lo - 1].t - t) < Math.abs(best.t - t)) best = frames[lo - 1];
  return Math.abs(best.t - t) <= tol ? best : null;
}

/** Draw a skeleton. lm normalized; W,H canvas size; flip mirrors x. */
export function drawPose(ctx, lm, W, H, lw = 2, flip = false, ghost = false) {
  const X = l => (flip ? 1 - l[0] : l[0]) * W, Y = l => l[1] * H;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(76,195,138,.95)';
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = lw * 1.5;
  if (ghost) {
    // The model swing: a thick translucent white outline, so it reads apart from your green skeleton.
    ctx.lineWidth = lw * 2.2; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.setLineDash([lw * 3, lw * 2]);
    ctx.beginPath();
    for (const [a, b] of POSE_LINES) { if (!lm[a] || !lm[b]) continue; ctx.moveTo(X(lm[a]), Y(lm[a])); ctx.lineTo(X(lm[b]), Y(lm[b])); }
    const sm = [(lm[11][0] + lm[12][0]) / 2, (lm[11][1] + lm[12][1]) / 2], hm = [(lm[23][0] + lm[24][0]) / 2, (lm[23][1] + lm[24][1]) / 2];
    ctx.moveTo(X(hm), Y(hm)); ctx.lineTo(X(sm), Y(sm));
    ctx.stroke();
    ctx.setLineDash([]); ctx.beginPath(); ctx.arc(X(lm[0]), Y(lm[0]), lw * 5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  for (const [a, b] of POSE_LINES) {
    if (!lm[a] || !lm[b]) continue;
    ctx.moveTo(X(lm[a]), Y(lm[a])); ctx.lineTo(X(lm[b]), Y(lm[b]));
  }
  ctx.stroke();
  // spine + head
  const sm = [(lm[11][0] + lm[12][0]) / 2, (lm[11][1] + lm[12][1]) / 2], hm = [(lm[23][0] + lm[24][0]) / 2, (lm[23][1] + lm[24][1]) / 2];
  ctx.strokeStyle = 'rgba(255,212,0,.95)'; ctx.beginPath(); ctx.moveTo(X(hm), Y(hm)); ctx.lineTo(X(sm), Y(sm)); ctx.stroke();
  ctx.fillStyle = '#fff';
  for (const k of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (!lm[k]) continue; ctx.beginPath(); ctx.arc(X(lm[k]), Y(lm[k]), lw * 1.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
