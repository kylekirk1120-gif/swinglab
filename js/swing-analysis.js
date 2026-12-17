// SwingLab swing analysis engine.
// Input: body landmarks per video frame (MediaPipe Pose, 33 points, normalized 0..1).
// Output: swing positions (address → finish), measurements with target ranges, and coaching fixes.
// Pure functions only (no DOM), so it can be tested in Node.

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
  const strong = peaks.filter(i => vy[i] > 0.4 * vy[peaks[0]]);
  let iDown = strong.find(followedThrough) ?? peaks[0];
  if (iDown == null || vy[iDown] <= 0) return { error: 'No downswing found.' };

  // Top: walk back from the downswing to the highest hand position.
  let top = iDown, minY = hands[iDown][1];
  for (let i = iDown; i >= 0; i--) {
    const y = hands[i][1];
    if (y < minY) { minY = y; top = i; } else if (y > minY + 0.3 * L) break;
  }
  if (hands[top][1] > hip[top][1] - 0.5 * L)
    return { error: 'No full swing found: the hands never got above the chest. (Chips and putts are not analyzed.)' };

  // Address: before the top, the last moment the hands were low and still.
  let yLow = -Infinity; for (let i = 0; i <= top; i++) yLow = Math.max(yLow, hands[i][1]);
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

/** Measurements for a swing. Returns [{id,label,value,display,status,target,phase,fault}] */
export function computeMetrics(S, ph, view) {
  const { P, t, hands, hip, head, L } = S;
  const i = ph.idx, out = [];
  const add = (o) => out.push(o);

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
      display: fin <= 0 ? 'over the lead foot' : `${pct(fin)} of stance short`, status: fs,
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

/** Full analysis from frames. view: 'auto' | 'faceon' | 'dtl'. */
export function analyzeFrames(frames, W, H, view = 'auto') {
  const S = prepare(frames, W, H);
  const ph = detectPhases(S);
  if (ph.error) return { error: ph.error };
  const v = detectView(S, ph.idx.address);
  const useView = view === 'auto' ? v.view : view;
  const metrics = computeMetrics(S, ph, useView);
  const warnings = [];
  const visAt = k => { const vv = S.vis[ph.idx[k]]; return Math.min(vv[LM.lWr], vv[LM.rWr], vv[LM.lHip], vv[LM.rHip]); };
  if (visAt('impact') < 0.5) warnings.push('Body tracking was unsure around impact (often motion blur). Filming in slow motion gives better results.');
  if (!v.confident && view === 'auto') warnings.push('Camera angle was hard to tell — check the view below is right.');
  const span = S.t[ph.idx.impact] - S.t[ph.idx.top];
  const dts = []; for (let k = ph.idx.top + 1; k <= ph.idx.impact; k++) dts.push(S.t[k] - S.t[k - 1]);
  if (dts.length < 4) warnings.push('Few frames were captured in the downswing; impact timing is approximate. Slow-motion video helps.');
  return { view: useView, autoView: v.view, viewRatio: v.ratio, phases: ph.times, idx: ph.idx, metrics, issues: diagnose(metrics), warnings, downswingSpan: span };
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
export function drawPose(ctx, lm, W, H, lw = 2, flip = false) {
  const X = l => (flip ? 1 - l[0] : l[0]) * W, Y = l => l[1] * H;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(76,195,138,.95)';
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = lw * 1.5;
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
