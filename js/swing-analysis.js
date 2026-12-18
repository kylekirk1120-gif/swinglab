// SwingLab swing analysis engine.
// Input: body landmarks per video frame (MediaPipe Pose, 33 points, normalized 0..1).
// Output: swing positions (address → finish), measurements with target ranges, and coaching fixes.
// Pure functions only (no DOM), so it can be tested in Node.

// Bump when measurements or thresholds change: stored swings are re-scored from their saved tracking data.
export const ENGINE_VERSION = 3;

export const LM = {
  nose: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28
};

export const PHASES = [
  { id: 'address', label: 'Address' },
  { id: 'takeaway', label: 'Takeaway' },
  { id: 'top', label: 'Top' },
  { id: 'downswing', label: 'Downswing' },
  { id: 'impact', label: 'Impact' },
  { id: 'finish', label: 'Finish' }
];

export const POSE_LINES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30]
];

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const median = arr => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const deg = r => r * 180 / Math.PI;
export function jointAngle(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  const d = Math.hypot(...u) * Math.hypot(...v);
  return d ? deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / d)))) : 180;
}

/** Turn raw frames into pixel-space, lightly smoothed series. frames: [{t, lm:[[x,y,vis],...33]}] */
export function prepare(frames, W, H) {
  const fr = frames.filter(f => f && f.lm && f.lm.length >= 29).sort((a, b) => a.t - b.t);
  const n = fr.length;
  const raw = fr.map(f => f.lm.map(l => [l[0] * W, l[1] * H]));
  const vis = fr.map(f => f.lm.map(l => l[2] ?? 1));
  const t = fr.map(f => f.t);
  const dts = []; for (let i = 1; i < n; i++) dts.push(t[i] - t[i - 1]);
  const gap = (median(dts) || 0.033) * 3;
  // 1-2-1 smoothing between neighbours that are close in time (removes tracking jitter).
  const P = raw.map((pts, i) => pts.map((p, k) => {
    const prev = i > 0 && t[i] - t[i - 1] <= gap ? raw[i - 1][k] : null;
    const next = i < n - 1 && t[i + 1] - t[i] <= gap ? raw[i + 1][k] : null;
    if (!prev || !next) return p;
    return [(prev[0] + 2 * p[0] + next[0]) / 4, (prev[1] + 2 * p[1] + next[1]) / 4];
  }));
  // Both hands are on the grip, so if one wrist is hidden (common for the lead hand), follow the one that is visible.
  const hands = P.map((p, i) => {
    const vl = vis[i][LM.lWr], vr = vis[i][LM.rWr];
    if (vl < 0.3 && vr >= 0.3) return p[LM.rWr];
    if (vr < 0.3 && vl >= 0.3) return p[LM.lWr];
    return mid(p[LM.lWr], p[LM.rWr]);
  });
  const sh = P.map(p => mid(p[LM.lSh], p[LM.rSh]));
  const hip = P.map(p => mid(p[LM.lHip], p[LM.rHip]));
  const head = P.map(p => p[LM.nose]);
  const L = median(sh.map((s, i) => dist(s, hip[i]))) || 1; // torso length: the body's own ruler
  return { n, t, P, vis, hands, sh, hip, head, L, W, H };
}

/** Find the six swing positions. Returns {idx:{address,...}, times:{...}} or {error}. */
export function detectPhases(S) {
  const { n, t, hands, hip, L } = S;
  if (n < 10) return { error: 'Not enough frames with a person in them.' };
  const speed = new Array(n).fill(0), vy = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const dt = t[i + 1] - t[i - 1] || 1e-3;
    speed[i] = dist(hands[i + 1], hands[i - 1]) / dt;
    vy[i] = (hands[i + 1][1] - hands[i - 1][1]) / dt; // + = hands moving down the screen
  }
  const maxSp = Math.max(...speed) || 1;

  // The downswing is where the hands drop fastest — but dropping the arms after the finish can be fast too,
  // so a real downswing must be followed by the hands passing below the hips and rising high again (the follow-through).
  const peaks = [];
  for (let i = 1; i < n - 1; i++) if (vy[i] > 0 && vy[i] >= vy[i - 1] && vy[i] >= vy[i + 1]) peaks.push(i);
  peaks.sort((a, b) => vy[b] - vy[a]);
  const followedThrough = i => {
    let low = false;
    for (let j = i; j < n; j++) {
      if (hands[j][1] >= hip[j][1]) low = true;
      else if (low && hands[j][1] < hip[j][1] - 0.5 * L) return true;
    }
    return false;
  };
  if (!peaks.length) return { error: 'No downswing found.' };
  // Try the fastest drops that lead into a follow-through first; keep the first that makes a complete, sane swing.
  // (A fast arm-drop after the finish, or a waggle, fails the checks and is skipped.)
  const strong = peaks.filter(i => vy[i] > 0.25 * vy[peaks[0]]);
  const cands = [...strong.filter(followedThrough), ...strong.filter(i => !followedThrough(i))];
  let firstErr = null;
  for (const iDown of cands) {
    const r = phasesFrom(S, iDown, speed, maxSp);
    if (!r.error) return r;
    firstErr = firstErr || r;
  }
  return firstErr;
}

function phasesFrom(S, iDown, speed, maxSp) {
  const { n, t, hands, hip, L } = S;
  // Top: walk back from the downswing to the highest hand position.
  let top = iDown, minY = hands[iDown][1];
  for (let i = iDown; i >= 0; i--) {
    const y = hands[i][1];
    if (y < minY) { minY = y; top = i; } else if (y > minY + 0.3 * L) break;
  }
  if (hands[top][1] > hip[top][1] - 0.5 * L)
    return { error: 'No full swing found: the hands never got above the chest. (Chips and putts are not analyzed.)' };

  // Address: before the top, the last moment the hands were low and still.
  // "Low" is judged against the stretch just before the top only, so walking into frame or bending to tee up a
  // ball earlier in the clip doesn't count as the address. The stretch scales with the swing's own speed, so a
  // slow-motion clip (a backswing lasting several seconds) still reaches back to its address.
  const win = Math.max(2, 8 * (t[iDown] - t[top]));
  let yLow = -Infinity; for (let i = 0; i <= top; i++) if (t[top] - t[i] <= win) yLow = Math.max(yLow, hands[i][1]);
  const lowEnough = y => y >= minY + 0.9 * (yLow - minY);
  let address = -1;
  for (let i = top - 1; i >= 0; i--) if (speed[i] < 0.12 * maxSp && lowEnough(hands[i][1])) { address = i; break; }
  if (address < 0) { address = 0; for (let i = 0; i < top; i++) if (hands[i][1] > hands[address][1]) address = i; }

  // Impact: between the top and the hands rising past the hips again, the frame where the hands return closest to address.
  let end = n - 1, wentLow = false;
  for (let i = iDown; i < n; i++) {
    if (hands[i][1] >= hip[i][1]) wentLow = true;
    else if (wentLow && hands[i][1] < hip[i][1] - 0.15 * L) { end = i; break; }
  }
  let impact = iDown, best = Infinity;
  for (let i = top + 1; i <= end; i++) { const d = dist(hands[i], hands[address]); if (d < best) { best = d; impact = i; } }

  // Sanity check: at address and impact a golfer's hands are always below the belt. If not, tracking lost the hands.
  const handsLow = k => hands[k][1] > hip[k][1] - 0.1 * L;
  if (!handsLow(address) || !handsLow(impact))
    return { error: "Couldn't follow your hands clearly through the swing, so the positions would be guesses. Make sure your hands and club aren't hidden behind your body, or try the other camera angle." };

  const firstWhere = (a, b, fn, fb) => { for (let i = a; i <= b; i++) if (fn(i)) return i; return fb; };
  const takeaway = firstWhere(address + 1, top - 1, i => hands[i][1] <= hip[i][1], Math.round(address + (top - address) * 0.4));
  const downswing = firstWhere(top + 1, impact - 1, i => hands[i][1] >= hip[i][1], Math.round(top + (impact - top) * 0.6));
  const through = firstWhere(impact + 1, n - 1, i => hands[i][1] <= hip[i][1], Math.min(n - 1, impact + 2));

  // Finish: highest hand point after impact, before the arms come back down.
  let finish = through, fy = hands[through][1];
  for (let i = through; i < n; i++) {
    const y = hands[i][1];
    if (y < fy) { fy = y; finish = i; } else if (y > fy + 0.3 * L) break;
  }
  const idx = { address, takeaway, top, downswing, impact, finish, through };
  const order = ['address', 'takeaway', 'top', 'downswing', 'impact', 'finish'];
  for (let k = 1; k < order.length; k++) if (idx[order[k]] < idx[order[k - 1]]) idx[order[k]] = idx[order[k - 1]];
  const times = {}; for (const k in idx) times[k] = t[idx[k]];
  return { idx, times, maxSpeed: maxSp };
}

/** Face-on vs down-the-line: in face-on the shoulders are spread across the frame. */
export function detectView(S, address) {
  const p = S.P[address];
  const ratio = Math.abs(p[LM.lSh][0] - p[LM.rSh][0]) / S.L;
  return { view: ratio > 0.45 ? 'faceon' : 'dtl', ratio, confident: Math.abs(ratio - 0.45) > 0.12 };
}

// ---- grading helpers ----
function grade(v, good, warn) { return v <= good ? 'good' : v <= warn ? 'warn' : 'bad'; }
const pct = v => `${Math.round(v * 100)}%`;
const fmtDeg = v => `${Math.round(v)}°`;

// Good range (lo..hi, null = open-ended) and unit for each swing measurement; used by the progress charts.
const META = {
  tempo: { lo: 2.4, hi: 3.6, unit: 'ratio' }, sway: { lo: null, hi: 0, unit: 'pct' }, headTop: { lo: null, hi: 0.18, unit: 'pct' },
  hipShift: { lo: 0.05, hi: 0.32, unit: 'pct' }, headImpact: { lo: null, hi: 0.06, unit: 'pct' },
  leadArmTop: { lo: 120, hi: null, unit: 'deg' }, leadArmThrough: { lo: 150, hi: null, unit: 'deg' }, finish: { lo: null, hi: 0.25, unit: 'pct' },
  earlyExt: { lo: null, hi: 0.07, unit: 'pct' }, posture: { lo: null, hi: 5, unit: 'deg' }, postureTop: { lo: null, hi: 6, unit: 'deg' },
  headHeight: { lo: -0.06, hi: 0.08, unit: 'pct' }, headToBall: { lo: null, hi: 0.08, unit: 'pct' }
};

/** Which way the golfer swings, from the hands' path: at the top they are on the trail side. */
export function directions(S, idx) {
  const trailDir = Math.sign(S.hands[idx.top][0] - S.hands[idx.address][0]) || -1;
  const ballDir = Math.sign(S.hands[idx.address][0] - S.hip[idx.address][0]) || 1;
  // Right-handed golfers' hands go to screen-left at the top in both standard camera views.
  return { trailDir, tgt: -trailDir, ballDir, handed: trailDir < 0 ? 'right' : 'left' };
}

function clubKind(club) {
  const c = (club || '').toLowerCase();
  if (!c) return 'any';
  if (/driver|wood|hybrid/.test(c)) return 'long';
  if (/^(pw|gw|sw|lw)$|wedge/.test(c)) return 'wedge';
  if (c === 'putter') return 'putt';
  return 'iron';
}
const inBand = (v, lo, hi, wlo, whi) => v >= lo && v <= hi ? 'good' : v >= wlo && v <= whi ? 'warn' : 'bad';

/** Measurements for a swing. Returns [{id,label,value,display,status,target,phase,fault,group,lo,hi,unit}] */
export function computeMetrics(S, ph, view, opts = {}) {
  const { P, t, hands, hip, head, L } = S;
  const i = ph.idx, out = [];
  const add = (o) => out.push({ group: 'swing', ...(META[o.id] || {}), ...o });
  const D = directions(S, i);
  const kind = clubKind(opts.club), clubTxt = opts.club ? ` for ${opts.club}` : '';
  const atAddress = fn => median([i.address - 2, i.address - 1, i.address].filter(j => j >= 0).map(fn));
  const bendAt = j => deg(Math.atan2((S.sh[j][0] - hip[j][0]) * D.ballDir, hip[j][1] - S.sh[j][1]));

  // ---- Setup (address): the most reliable numbers video can give, since nothing is moving yet. ----
  if (view === 'faceon') {
    const shW = atAddress(j => Math.abs(P[j][LM.lSh][0] - P[j][LM.rSh][0])) || 1;
    const stW = atAddress(j => Math.abs(P[j][LM.lAnk][0] - P[j][LM.rAnk][0]));
    const ratio = stW / shW;
    const R = { long: [1.1, 1.8], iron: [0.9, 1.6], wedge: [0.75, 1.4] }[kind] || [0.85, 1.7];
    const st = inBand(ratio, R[0], R[1], R[0] - 0.15, R[1] + 0.25);
    add({ id: 'stance', group: 'setup', label: 'Stance width', value: ratio, display: `${ratio.toFixed(2)} × shoulder width`,
      status: st, target: `${R[0]}–${R[1]} × shoulders${clubTxt}`, phase: 'address',
      fault: st === 'good' ? null : ratio < R[0] ? 'stanceNarrow' : 'stanceWide', lo: R[0], hi: R[1], unit: 'x' });

    const tilt = atAddress(j => deg(Math.atan2((S.sh[j][0] - hip[j][0]) * D.trailDir, hip[j][1] - S.sh[j][1])));
    const T = { long: [3, 18], iron: [-3, 12], wedge: [-5, 10] }[kind] || [-3, 15];
    const ts = inBand(tilt, T[0], T[1], T[0] - 5, T[1] + 7);
    add({ id: 'setupTilt', group: 'setup', label: 'Upper-body tilt at address', value: tilt,
      display: Math.abs(tilt) < 1 ? 'level' : `${Math.round(Math.abs(tilt))}° ${tilt > 0 ? 'away from' : 'toward'} target`,
      status: ts, target: `${T[0] < 0 ? `${-T[0]}° toward` : `${T[0]}° away`} to ${T[1]}° away from target${clubTxt}`, phase: 'address',
      fault: ts === 'good' ? null : tilt < T[0] ? 'tiltToward' : 'tiltAway', lo: T[0], hi: T[1], unit: 'deg' });

    const pos = atAddress(j => {
      const ax = [P[j][LM.lAnk][0], P[j][LM.rAnk][0]];
      const trailAnk = D.trailDir > 0 ? Math.max(...ax) : Math.min(...ax);
      return (hip[j][0] - trailAnk) * D.tgt / Math.max(1, Math.abs(ax[0] - ax[1]));
    });
    const cs = inBand(pos, 0.38, 0.62, 0.3, 0.7);
    add({ id: 'setupCenter', group: 'setup', label: 'Hips over the feet at address', value: pos,
      display: Math.abs(pos - 0.5) < 0.04 ? 'centred' : `${pct(Math.abs(pos - 0.5))} of stance ${pos > 0.5 ? 'toward' : 'away from'} target`,
      status: cs, target: 'roughly centred', phase: 'address',
      fault: cs === 'good' ? null : pos > 0.5 ? 'weightForward' : 'weightBack', lo: 0.38, hi: 0.62, unit: 'pos' });
  } else {
    const b = atAddress(bendAt);
    const bs = inBand(b, 22, 48, 16, 55);
    add({ id: 'setupBend', group: 'setup', label: 'Forward bend at address', value: b, display: fmtDeg(b),
      status: bs, target: '22–48° from vertical', phase: 'address', fault: bs === 'good' ? null : b < 22 ? 'tooUpright' : 'tooBent',
      lo: 22, hi: 48, unit: 'deg' });

    const knee = atAddress(j => (jointAngle(P[j][LM.lHip], P[j][LM.lKnee], P[j][LM.lAnk]) + jointAngle(P[j][LM.rHip], P[j][LM.rKnee], P[j][LM.rAnk])) / 2);
    const ks = inBand(knee, 140, 165, 128, 172);
    add({ id: 'setupKnee', group: 'setup', label: 'Knee angle at address', value: knee, display: fmtDeg(knee),
      status: ks, target: '140–165° (soft flex)', phase: 'address', fault: ks === 'good' ? null : knee > 165 ? 'kneesStraight' : 'kneesSquat',
      lo: 140, hi: 165, unit: 'deg' });

    const reach = atAddress(j => (hands[j][0] - S.sh[j][0]) * D.ballDir / L);
    const rs = inBand(reach, -0.05, 0.32, -0.12, 0.45);
    add({ id: 'setupReach', group: 'setup', label: 'Hands vs shoulders at address', value: reach,
      display: Math.abs(reach) < 0.03 ? 'under the shoulders' : `${pct(Math.abs(reach))} of torso ${reach > 0 ? 'out in front' : 'inside'}`,
      status: rs, target: 'hanging under or just in front of the shoulders', phase: 'address',
      fault: rs === 'good' ? null : reach > 0.32 ? 'reaching' : 'crowded', lo: -0.05, hi: 0.32, unit: 'pct' });
  }

  const back = t[i.top] - t[i.address], down = t[i.impact] - t[i.top];
  if (down > 0 && back > 0) {
    const r = back / down;
    const status = r >= 2.4 && r <= 3.6 ? 'good' : r >= 1.9 && r <= 4.4 ? 'warn' : 'bad';
    add({ id: 'tempo', label: 'Tempo (backswing : downswing)', value: r, display: `${r.toFixed(1)} : 1`,
      detail: `${back.toFixed(2)}s back · ${down.toFixed(2)}s down`, status, target: 'about 3 : 1',
      phase: 'top', fault: status === 'good' ? null : r < 3 ? 'tempoQuick' : 'tempoSlow' });
  }

  if (view === 'faceon') {
    const trailDir = Math.sign(hands[i.top][0] - hands[i.address][0]) || 1, tgt = -trailDir;
    const a = P[i.address];
    const leadIsLeft = (a[LM.lSh][0] - a[LM.rSh][0]) * tgt > 0;
    const lead = leadIsLeft ? { sh: 11, el: 13, wr: 15, hip: 23, ank: 27 } : { sh: 12, el: 14, wr: 16, hip: 24, ank: 28 };
    const trail = leadIsLeft ? { sh: 12, el: 14, wr: 16, hip: 24, ank: 28 } : { sh: 11, el: 13, wr: 15, hip: 23, ank: 27 };
    const stance = Math.max(Math.abs(a[LM.lAnk][0] - a[LM.rAnk][0]), 0.3 * L);

    // Sway: trail hip drifting outside the trail foot on the backswing.
    const sway = (P[i.top][trail.hip][0] - a[trail.ank][0]) * trailDir / stance;
    add({ id: 'sway', label: 'Trail hip at the top', value: sway,
      display: sway <= 0 ? 'inside trail foot' : `${pct(sway)} of stance outside`,
      status: grade(sway, 0, 0.08), target: 'stays inside the trail foot', phase: 'top', fault: sway > 0 ? 'sway' : null });

    // Head drift away from the target on the backswing.
    const headBack = (head[i.top][0] - head[i.address][0]) * trailDir / stance;
    const hb = grade(headBack, 0.18, 0.3);
    add({ id: 'headTop', label: 'Head movement to the top', value: headBack, display: `${pct(Math.max(0, headBack))} of stance away from target`,
      status: hb, target: 'under 18% of stance', phase: 'top', fault: hb === 'good' ? null : 'headSway' });

    // Hip shift toward the target by impact.
    const shift = (hip[i.impact][0] - hip[i.address][0]) * tgt / stance;
    const sStatus = shift >= 0.05 && shift <= 0.32 ? 'good' : shift >= -0.02 && shift <= 0.42 ? 'warn' : 'bad';
    add({ id: 'hipShift', label: 'Hip shift to target at impact', value: shift,
      display: shift < 0 ? `${pct(-shift)} of stance away from target` : `${pct(shift)} of stance toward target`,
      status: sStatus, target: '5–32% of stance toward target', phase: 'impact',
      fault: sStatus === 'good' ? null : shift < 0.05 ? 'hangBack' : 'slide' });

    // Head getting ahead of the ball at impact.
    const headImp = (head[i.impact][0] - head[i.address][0]) * tgt / stance;
    const hi = grade(headImp, 0.06, 0.14);
    add({ id: 'headImpact', label: 'Head at impact', value: headImp,
      display: headImp <= 0 ? 'behind address position' : `${pct(headImp)} of stance toward target`,
      status: hi, target: 'at or behind where it started', phase: 'impact', fault: hi === 'good' ? null : 'headAhead' });

    // Lead arm at the top. Elbow tracking is noisy with the hands up by the head, so: average a few frames,
    // skip it when the tracker isn't confident, and only flag clear bends.
    const armAt = k => {
      const ks = [k - 2, k - 1, k, k + 1, k + 2].filter(j => j >= 0 && j < S.n);
      const conf = Math.min(...ks.map(j => Math.min(S.vis[j][lead.el], S.vis[j][lead.wr])));
      return { angle: median(ks.map(j => jointAngle(P[j][lead.sh], P[j][lead.el], P[j][lead.wr]))), conf };
    };
    const armTop = armAt(i.top);
    if (armTop.conf >= 0.5) {
      const at = armTop.angle >= 120 ? 'good' : armTop.angle >= 105 ? 'warn' : 'bad';
      add({ id: 'leadArmTop', label: 'Lead arm at the top', value: armTop.angle, display: fmtDeg(armTop.angle),
        status: at, target: '120°+ (no big fold)', phase: 'top', fault: at === 'good' ? null : 'bentLeadArm' });
    }

    // Lead arm just after impact (chicken wing).
    if (i.through > i.impact && armAt(i.through).conf >= 0.5) {
      const armThru = armAt(i.through).angle;
      const ct = armThru >= 150 ? 'good' : armThru >= 132 ? 'warn' : 'bad';
      add({ id: 'leadArmThrough', label: 'Lead arm after impact', value: armThru, display: fmtDeg(armThru),
        status: ct, target: '150°+ (extended)', phase: 'finish', fault: ct === 'good' ? null : 'chickenWing' });
    }

    // Finish: hips over the lead foot.
    const fin = (P[i.address][lead.ank][0] - hip[i.finish][0]) * tgt / stance;
    const fs = grade(fin, 0.25, 0.45);
    add({ id: 'finish', label: 'Hips over lead foot at finish', value: fin,
      display: fin <= 0.02 ? 'over the lead foot' : `${pct(fin)} of stance short`, status: fs,
      target: 'within 25% of stance', phase: 'finish', fault: fs === 'good' ? null : 'finishBack' });
  } else {
    const ballDir = Math.sign(hands[i.address][0] - hip[i.address][0]) || 1;
    const bend = k => deg(Math.atan2((S.sh[k][0] - hip[k][0]) * ballDir, hip[k][1] - S.sh[k][1]));
    const b0 = bend(i.address), bTop = bend(i.top), bImp = bend(i.impact);

    // Early extension: hips moving toward the ball by impact.
    const ext = (hip[i.impact][0] - hip[i.address][0]) * ballDir / L;
    const e = grade(ext, 0.07, 0.14);
    add({ id: 'earlyExt', label: 'Hips toward ball at impact', value: ext,
      display: ext <= 0 ? 'held or moved back' : `${pct(ext)} of torso length`, status: e,
      target: 'under 7% of torso', phase: 'impact', fault: e === 'good' ? null : 'earlyExt' });

    // Posture: spine angle lost between address and impact.
    const loss = b0 - bImp;
    const pl = grade(loss, 5, 10);
    add({ id: 'posture', label: 'Spine angle lost by impact', value: loss,
      display: `${Math.round(b0)}° → ${Math.round(bImp)}°`, status: pl, target: 'within 5°', phase: 'impact',
      fault: pl === 'good' ? null : 'standUp' });

    const lossTop = b0 - bTop;
    const pt = grade(lossTop, 6, 12);
    add({ id: 'postureTop', label: 'Spine angle at the top', value: lossTop,
      display: `${Math.round(b0)}° → ${Math.round(bTop)}°`, status: pt, target: 'within 6° of address', phase: 'top',
      fault: pt === 'good' ? null : 'standUpTop' });

    // Head height change (standing up or dipping).
    const dh = (head[i.impact][1] - head[i.address][1]) / L; // + = lower on screen (dipped)
    const hh = dh < 0 ? grade(-dh, 0.06, 0.12) : grade(dh, 0.08, 0.15);
    add({ id: 'headHeight', label: 'Head height at impact', value: dh,
      display: Math.abs(dh) < 0.01 ? 'unchanged' : `${pct(Math.abs(dh))} of torso ${dh < 0 ? 'higher' : 'lower'}`,
      status: hh, target: 'within ~7% of torso', phase: 'impact', fault: hh === 'good' ? null : dh < 0 ? 'headUp' : 'headDip' });

    const hx = (head[i.impact][0] - head[i.address][0]) * ballDir / L;
    const hxs = grade(hx, 0.08, 0.15);
    add({ id: 'headToBall', label: 'Head toward ball at impact', value: hx,
      display: hx <= 0 ? 'held or moved back' : `${pct(hx)} of torso`, status: hxs, target: 'under 8% of torso',
      phase: 'impact', fault: hxs === 'good' ? null : 'headToBall' });
  }
  return out;
}

// Coaching text. Priority: lower number = fix first (body pivot and posture before arms and tempo).
export const FAULTS = {
  // --- setup ---
  stanceNarrow: { p: 1.5, title: 'Stance too narrow',
    what: 'Your feet are close together for this club.',
    why: 'A narrow base makes it hard to stay balanced and turn — you tend to sway or spin out.',
    fix: 'Widen your stance so the insides of your feet are about shoulder width (a bit wider with driver).',
    drill: 'Lay a club across your toe line at address and check the gap against your shoulders in a mirror before each shot.' },
  stanceWide: { p: 1.5, title: 'Stance too wide',
    what: 'Your feet are very far apart for this club.',
    why: 'Too wide a stance restricts your hip turn, so the arms take over the swing.',
    fix: 'Bring your feet in until they are roughly under your shoulders (slightly wider for driver, narrower for wedges).',
    drill: 'Hit a few shots with your feet together, then widen only as much as you need to stay balanced.' },
  tiltToward: { p: 1.5, title: 'Leaning toward the target at address',
    what: 'Your upper body tilts toward the target at setup.',
    why: 'It sets up a steep, downward attack and a reverse pivot — fine for a short wedge, costly with longer clubs.',
    fix: 'Lower your trail shoulder slightly so your spine tilts a little away from the target (more with driver).',
    drill: 'At address, slide your trail hand down your trail thigh an inch before gripping — it tilts you correctly.' },
  tiltAway: { p: 1.5, title: 'Too much tilt away at address',
    what: 'Your upper body leans well away from the target at setup.',
    why: 'Too much tilt puts weight on the back foot and leads to hanging back and fat shots.',
    fix: 'Stack your chest closer to over your belt buckle; only a slight tilt away from the target.',
    drill: 'Hold a club down the middle of your chest in a mirror at address — it should lean just slightly away from the target.' },
  weightForward: { p: 1.6, title: 'Weight set too far forward',
    what: 'Your hips sit toward your lead foot at address.',
    why: 'It encourages a reverse pivot — weight moving back as you swing through.',
    fix: 'Start with your hips centred between your feet (slightly back for driver).',
    drill: 'Rock gently between your feet at address and settle in the middle before every swing.' },
  weightBack: { p: 1.6, title: 'Weight set too far back',
    what: 'Your hips sit toward your trail foot at address.',
    why: 'Starting back makes it hard to get forward by impact — fat and thin shots.',
    fix: 'Centre your hips between your feet at setup.',
    drill: 'Rock gently between your feet at address and settle in the middle before every swing.' },
  tooUpright: { p: 1.5, title: 'Standing too upright',
    what: 'You don\'t bend forward enough from the hips at address.',
    why: 'An upright posture flattens the swing and makes it hard to turn on plane — thin shots and pulls.',
    fix: 'Hinge forward from the hips (push your backside back), keeping your back straight, until your arms hang freely.',
    drill: 'Hold a club against your back (head, upper back, tailbone touching) and hinge forward until your chest is over the ball.' },
  tooBent: { p: 1.5, title: 'Bent over too much',
    what: 'You bend forward a lot at address.',
    why: 'Too much bend makes the swing steep and hard to turn through — you\'ll tend to stand up during the swing.',
    fix: 'Stand a little taller: hinge from the hips only until your arms hang straight down.',
    drill: 'Set up, let go of the club with your trail hand and let the arm hang — adjust your bend until it hangs just inside your grip.' },
  kneesStraight: { p: 1.6, title: 'Knees too straight',
    what: 'Your knees are nearly locked at address.',
    why: 'Stiff legs block your hip turn and balance.',
    fix: 'Add a soft, athletic flex — like you\'re about to catch a ball.',
    drill: 'Do a small hop and land in your setup — that\'s about the right knee flex.' },
  kneesSquat: { p: 1.6, title: 'Too much knee bend',
    what: 'You squat a lot at address.',
    why: 'Squatting lowers you, and you\'ll often stand up during the swing to make room.',
    fix: 'Stand taller and bend more from the hips, with only a soft knee flex.',
    drill: 'Do a small hop and land in your setup — that\'s about the right knee flex.' },
  reaching: { p: 1.6, title: 'Reaching for the ball',
    what: 'Your hands are well out in front of your shoulders at address.',
    why: 'Reaching pulls you onto your toes and makes the swing flat and handsy.',
    fix: 'Let your arms hang naturally under your shoulders, then move closer to the ball.',
    drill: 'Set up, let both arms hang limp, then grip the club where they hang — adjust your distance to the ball, not your arms.' },
  crowded: { p: 1.6, title: 'Standing too close',
    what: 'Your hands are tucked in close to your body at address.',
    why: 'There is no room for the arms to swing — heel strikes and shanks.',
    fix: 'Back up slightly so your hands hang just in front of your shoulders.',
    drill: 'Check you can fit about a hand-width between the butt of the club and your thighs at address.' },
  // --- swing ---
  earlyExt: { p: 1, title: 'Early extension',
    what: 'Your hips move toward the ball in the downswing.',
    why: 'It crowds your arms, so the club gets stuck behind you or you flip your hands. Common results: blocks, hooks, thin and heel strikes.',
    fix: 'Keep your backside "on the wall" through impact — let the hips turn behind you, not forward.',
    drill: 'Butt-to-wall: set up with your backside just touching a wall (or chair). Make slow swings keeping contact through impact; the lead cheek should slide along the wall as you turn through.' },
  standUp: { p: 2, title: 'Losing your posture',
    what: 'Your upper body stands up between address and impact.',
    why: 'Standing up raises the low point of the swing — thin and topped shots, and pushes when the arms have to reach.',
    fix: 'Keep your chest "covering the ball" and hold your forward tilt until after impact.',
    drill: 'Hold a club across your chest and make pivot-only turns at slow speed, keeping the club pointing at the ball line through "impact". Then hit half-swings with the same feeling.' },
  standUpTop: { p: 3, title: 'Standing up on the backswing',
    what: 'You lose forward bend on the way to the top.',
    why: 'It forces a dive back down in the downswing — inconsistent contact.',
    fix: 'Turn your chest around your spine; feel the trail hip go back, not up.',
    drill: 'Head-against-wall (gently): from a mirror or wall at address, make backswings without your head lifting off the reference.' },
  sway: { p: 2, title: 'Swaying off the ball',
    what: 'Your trail hip moves outside your trail foot on the backswing.',
    why: 'You have to slide back to the ball to strike it — fat/thin contact and lost power.',
    fix: 'Turn into the trail hip instead of shifting onto it; feel pressure on the inside of the trail foot.',
    drill: 'Put a ball or headcover under the outside of your trail foot (or an alignment stick upright just outside the trail hip). Make backswings without bumping it.' },
  headSway: { p: 4, title: 'Head drifting back',
    what: 'Your head moves well away from the target on the backswing.',
    why: 'A moving head moves the low point of your swing — inconsistent contact.',
    fix: 'Keep your head fairly centred and let the body rotate under it.',
    drill: 'Shadow drill: with the sun (or a light) behind you, keep your head’s shadow over a tee or coin during the backswing.' },
  hangBack: { p: 2, title: 'Hanging back',
    what: 'Your hips have not moved toward the target by impact.',
    why: 'With weight on the trail side the club bottoms out early — fat shots, thin shots and flips.',
    fix: 'Start the downswing with a small bump of the lead hip toward the target, then turn.',
    drill: 'Step-through drill: swing and let your trail foot step toward the target after impact. Or hold your finish balanced on the lead foot for 3 seconds on every swing.' },
  slide: { p: 3, title: 'Sliding the hips',
    what: 'Your hips slide too far toward the target instead of turning.',
    why: 'The body stalls and the hands have to flip — blocks and hooks.',
    fix: 'Bump, then turn: once the lead hip is over the lead foot, rotate it behind you.',
    drill: 'Stand an alignment stick (or umbrella) upright just outside your lead hip. Swing so the lead hip turns away from it instead of bumping into it.' },
  headAhead: { p: 3, title: 'Head getting ahead of the ball',
    what: 'Your head moves toward the target before impact.',
    why: 'It steepens the club and adds loft problems — pulls, slices, and weak strikes.',
    fix: 'Keep your head at or behind where it started until after the ball is gone.',
    drill: 'Place a headcover a few inches ahead of your head at address (on a stick or held by a friend). Don’t touch it until after impact.' },
  bentLeadArm: { p: 5, title: 'Bent lead arm at the top',
    what: 'Your lead arm folds a lot at the top of the backswing.',
    why: 'You lose width and have to re-straighten it, which makes contact and timing harder.',
    fix: 'Make a slightly shorter backswing that keeps width — stop when the lead arm starts to bend.',
    drill: 'Hold a towel or glove under your trail armpit and make three-quarter backswings, feeling the hands pushed away from your chest.' },
  chickenWing: { p: 5, title: 'Chicken wing',
    what: 'Your lead elbow folds right after impact.',
    why: 'Usually a symptom of the body stalling — it adds loft and opens the face (weak slices).',
    fix: 'Keep turning your chest through to the target so both arms can extend after impact.',
    drill: 'Towel drill: tuck a towel under both armpits and hit half shots keeping it in place until the hands are past your lead hip.' },
  finishBack: { p: 6, title: 'Finishing on the back foot',
    what: 'Your hips are not over your lead foot at the finish.',
    why: 'It means weight never fully moved forward — the classic cause of fat and thin shots.',
    fix: 'Finish tall with your belt buckle facing the target and almost all weight on the lead foot.',
    drill: 'Hold every finish for a three-count with your trail foot up on its toe. If you can’t, swing slower until you can.' },
  headUp: { p: 3, title: 'Head lifting',
    what: 'Your head rises by impact.',
    why: 'The low point rises with it — thin and topped shots.',
    fix: 'Keep your eyes level and your chest down through the ball.',
    drill: 'Hit shots keeping your eyes on the spot where the ball was for a beat after impact.' },
  headDip: { p: 4, title: 'Head dipping',
    what: 'Your head drops in the downswing.',
    why: 'Dipping lowers the swing’s bottom — fat shots and heavy contact.',
    fix: 'Maintain your knee flex and height through the ball rather than squatting into it.',
    drill: 'Mirror or phone check: swing in slow motion and keep the top of your head under a fixed line.' },
  headToBall: { p: 4, title: 'Head moving toward the ball',
    what: 'Your head moves toward the ball in the downswing.',
    why: 'Often goes with early extension — the arms get crowded.',
    fix: 'Feel your weight in the middle of your feet (not the toes) through impact.',
    drill: 'Make slow swings with a light grip, keeping pressure in your heels as you turn through.' },
  tempoQuick: { p: 7, title: 'Quick backswing',
    what: 'Your backswing is fast compared to your downswing.',
    why: 'A rushed backswing gives you no time to set the club — timing and sequencing suffer.',
    fix: 'Slow the backswing, not the downswing. Good players are about 3 : 1.',
    drill: 'Count "one-two-three" on the way back and "four" through the ball. A metronome app at ~75 bpm helps.' },
  tempoSlow: { p: 7, title: 'Very slow backswing',
    what: 'Your backswing is very slow compared to your downswing.',
    why: 'A very slow backswing can make the transition jerky.',
    fix: 'Let the backswing flow a little more — aim for about 3 : 1.',
    drill: 'Count "one-two-three / four" rhythmically, keeping the count even.' }
};

/** Turn measurements into prioritized issues. */
export function diagnose(metrics) {
  const issues = metrics.filter(m => m.fault && FAULTS[m.fault]).map(m => ({
    id: m.fault, metric: m.id, severity: m.status === 'bad' ? 2 : 1, ...FAULTS[m.fault],
    measured: `${m.label}: ${m.display}`
  }));
  issues.sort((a, b) => b.severity - a.severity || a.p - b.p);
  return issues;
}

/** Full analysis from frames. view: 'auto' | 'faceon' | 'dtl'. opts: { club } */
export function analyzeFrames(frames, W, H, view = 'auto', opts = {}) {
  const S = prepare(frames, W, H);
  const ph = detectPhases(S);
  if (ph.error) return { error: ph.error };
  const v = detectView(S, ph.idx.address);
  const useView = view === 'auto' ? v.view : view;
  const metrics = computeMetrics(S, ph, useView, opts);
  const handed = directions(S, ph.idx).handed;
  const warnings = [];
  const visAt = k => { const vv = S.vis[ph.idx[k]]; return Math.min(vv[LM.lWr], vv[LM.rWr], vv[LM.lHip], vv[LM.rHip]); };
  if (visAt('impact') < 0.5) warnings.push('Body tracking was unsure around impact (often motion blur). Filming in slow motion gives better results.');
  if (!v.confident && view === 'auto') warnings.push('Camera angle was hard to tell — check the view below is right.');
  const span = S.t[ph.idx.impact] - S.t[ph.idx.top];
  const dts = []; for (let k = ph.idx.top + 1; k <= ph.idx.impact; k++) dts.push(S.t[k] - S.t[k - 1]);
  if (dts.length < 4) warnings.push('Few frames were captured in the downswing; impact timing is approximate. Slow-motion video helps.');
  return { engine: ENGINE_VERSION, view: useView, autoView: v.view, viewRatio: v.ratio, handed, club: opts.club || '', phases: ph.times, idx: ph.idx, metrics, issues: diagnose(metrics), warnings, downswingSpan: span };
}

// ---------------------------------------------------------------------------------------------
// Comparing with a model (pro) swing
// ---------------------------------------------------------------------------------------------
const SIDES = { right: { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27 }, left: { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28 } };

/** Body angles at frame k, named from the golfer's own lead/trail side so lefties and righties compare directly. */
export function bodyAngles(S, k, handed, view, D) {
  const p = S.P[k];
  const lead = handed === 'right' ? SIDES.right : SIDES.left, trail = handed === 'right' ? SIDES.left : SIDES.right;
  const sh = S.sh[k], hp = S.hip[k];
  const out = [
    { id: 'leadArm', label: 'lead arm', v: jointAngle(p[lead.sh], p[lead.el], p[lead.wr]), j: [lead.el, lead.wr], tol: 15, more: 'straighter', less: 'more bent' },
    { id: 'trailArm', label: 'trail arm', v: jointAngle(p[trail.sh], p[trail.el], p[trail.wr]), j: [trail.el, trail.wr], tol: 15, more: 'straighter', less: 'more bent' },
    { id: 'leadKnee', label: 'lead knee', v: jointAngle(p[lead.hip], p[lead.kn], p[lead.an]), j: [lead.kn, lead.an], tol: 12, more: 'straighter', less: 'more flexed' },
    { id: 'trailKnee', label: 'trail knee', v: jointAngle(p[trail.hip], p[trail.kn], p[trail.an]), j: [trail.kn, trail.an], tol: 12, more: 'straighter', less: 'more flexed' },
    { id: 'handHeight', label: 'hand height', unit: '%', v: (sh[1] - S.hands[k][1]) / S.L * 100, tol: 20,
      more: 'higher', less: 'lower' }
  ];
  if (view === 'dtl') {
    out.push({ id: 'bend', label: 'forward bend', v: deg(Math.atan2((sh[0] - hp[0]) * D.ballDir, hp[1] - sh[1])), tol: 6, more: 'more bent over', less: 'more upright' });
  } else {
    out.push({ id: 'tilt', label: 'upper-body tilt (away from target)', v: deg(Math.atan2((sh[0] - hp[0]) * D.trailDir, hp[1] - sh[1])), tol: 6, more: 'tilted further back', less: 'more toward the target' });
    const line = (a, b) => deg(Math.atan2(p[b][1] - p[a][1], Math.abs(p[b][0] - p[a][0]) || 1e-6));
    out.push({ id: 'shoulders', label: 'shoulder line', v: line(lead.sh, trail.sh), tol: 8, more: 'steeper (trail shoulder lower)', less: 'flatter (trail shoulder higher)' });
    out.push({ id: 'hips', label: 'hip line', v: line(lead.hip, trail.hip), tol: 6, more: 'steeper (trail hip lower)', less: 'flatter (trail hip higher)' });
  }
  return out;
}

// Elbow angles blur during the fast part of the swing and with the arms folded at the finish, so arms are only
// compared where they can be measured well.
const ARM_PHASES = new Set(['address', 'takeaway', 'top']);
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
  const iu = { address: nearestIdx(SU, you.phases.address), top: nearestIdx(SU, you.phases.top) };
  const im = { address: nearestIdx(SM, model.phases.address), top: nearestIdx(SM, model.phases.top) };
  const DU = directions(SU, iu), DM = directions(SM, im);
  const rows = PHASES.map(ph => {
    const au = steadyAngles(SU, nearestIdx(SU, you.phases[ph.id]), you.handed, view, DU);
    const am = steadyAngles(SM, nearestIdx(SM, model.phases[ph.id]), model.handed, view, DM);
    const items = au.map((x, j) => ({ ...x, you: x.v, model: am[j].v, diff: x.v - am[j].v }))
      .filter((x, j) => x.conf >= 0.5 && am[j].conf >= 0.5 && (!/Arm$/.test(x.id) || ARM_PHASES.has(ph.id)) && (x.id !== 'handHeight' || ph.id === 'top'));
    return { phase: ph.id, label: ph.label, items };
  });
  const all = rows.flatMap(r => r.items.map(it => ({ ...it, phase: r.phase, phaseLabel: r.label, score: Math.abs(it.diff) / it.tol })));
  const top = all.filter(x => x.score > 1).sort((a, b) => b.score - a.score).slice(0, 4).map(x => {
    const u = x.unit === '%' ? '% of torso' : '°';
    return { phase: x.phase, id: x.id, score: x.score,
      text: `At ${x.phaseLabel.toLowerCase()}, your ${x.label} is ${Math.round(Math.abs(x.diff))}${u} ${x.diff > 0 ? x.more : x.less} than the model's (${Math.round(x.you)}${x.unit === '%' ? '%' : '°'} vs ${Math.round(x.model)}${x.unit === '%' ? '%' : '°'}).` };
  });
  const metrics = you.metrics.map(m => {
    const mm = model.metrics.find(x => x.id === m.id);
    return mm ? { id: m.id, label: m.label, you: m.display, model: mm.display, status: m.status, modelStatus: mm.status, phase: m.phase } : null;
  }).filter(Boolean);
  return { sameView: you.view === model.view, mirrored: you.handed !== model.handed, rows, top, metrics };
}

const LR_PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];
function ghostTime(you, model, t) {
  const ids = PHASES.map(p => p.id), tu = ids.map(k => you.phases[k]), tm = ids.map(k => model.phases[k]);
  if (t <= tu[0]) return tm[0] - (tu[0] - t);
  if (t >= tu[5]) return tm[5] + (t - tu[5]);
  for (let j = 0; j < 5; j++) if (t <= tu[j + 1]) { const f = (t - tu[j]) / ((tu[j + 1] - tu[j]) || 1); return tm[j] + f * (tm[j + 1] - tm[j]); }
  return tm[5];
}
/**
 * The model's skeleton placed over your video at your time t: same swing position (timed to your phases),
 * mirrored if handedness differs, scaled to your torso and anchored at your hips at address.
 * Returns normalized landmarks for your video, or null.
 */
export function ghostPose(you, model, t) {
  const f = nearestFrame(model.frames, ghostTime(you, model, t), 0.25);
  const fa = nearestFrame(model.frames, model.phases.address, 0.25), ua = nearestFrame(you.frames, you.phases.address, 0.25);
  if (!f || !fa || !ua) return null;
  const mirror = you.handed !== model.handed;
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
/** lm: normalized landmarks of a single frame (or null). Returns {ok, view, tips:[{ok,text}]}. */
export function checkFraming(lm, W, H) {
  if (!lm) return { ok: false, view: null, tips: [{ ok: false, text: 'Step into the frame — nobody found yet' }] };
  const y = k => lm[k][1], x = k => lm[k][0], vis = k => lm[k][2] ?? 1;
  const tips = [];
  const headTop = y(0) - 0.6 * Math.abs(y(0) - (y(11) + y(12)) / 2);
  const feet = Math.max(y(27), y(28), y(31) ?? 0, y(32) ?? 0);
  const feetSeen = Math.min(vis(27), vis(28)) > 0.5 && feet < 0.97;
  tips.push({ ok: feetSeen, text: feetSeen ? 'Feet in frame' : 'Feet are cut off — tilt down or step back' });
  // Room above the head for the hands at the top of the swing (about one head-to-hip length).
  const torso = Math.abs((y(23) + y(24)) / 2 - (y(11) + y(12)) / 2);
  const roomUp = headTop > Math.max(0.04, 0.55 * torso);
  tips.push({ ok: roomUp, text: roomUp ? 'Room above your head for the top of the swing' : 'Leave more room above your head — step back or tilt up' });
  const h = feet - headTop;
  const sizeOk = h > 0.4 && h < 0.85;
  tips.push({ ok: sizeOk, text: h <= 0.4 ? 'You look small — move the phone closer' : h >= 0.85 ? 'Too close — move the phone back a step' : 'Good size in the frame' });
  const cx = (x(23) + x(24)) / 2;
  const centred = cx > 0.25 && cx < 0.75;
  tips.push({ ok: centred, text: centred ? 'Centred' : 'Move so you\'re nearer the middle of the frame' });
  const L = Math.hypot(((x(11) + x(12)) / 2 - cx) * W, torso * H) || 1;
  const ratio = Math.abs(x(11) - x(12)) * W / L;
  const view = ratio > 0.45 ? 'faceon' : 'dtl';
  return { ok: tips.every(t => t.ok), view, tips };
}

// ---------------------------------------------------------------------------------------------
// Range sessions: find every full swing in one long recording
// ---------------------------------------------------------------------------------------------
/** frames: coarse landmarks over a whole session. Returns [{start, end, impact}] in video time. */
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
    // A real backswing always takes longer than the downswing (dropping the arms after the finish and then
    // starting the next swing looks like a swing otherwise).
    if (t[top] - t[adr] < 1.2 * (t[imp] - t[top])) return null;
    return { c, start: Math.max(0, t[adr] - 0.8), end: t[fin] + 0.8, impact: t[imp], speed: vy[c] };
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
