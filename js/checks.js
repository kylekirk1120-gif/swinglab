// Every check SwingLab makes: what is measured, at which position, from which camera view, and the goal.
// range = [needs-work limit, goal from, goal to, needs-work limit]; null means open-ended on that side.
// low / high = the fault (see faults.js) when the number is under / over the goal.
import { LM, dist, median, medianNear, deg, jointAngle, turnBetween, sidesOf, clamp } from './geometry.js';
import { FAULTS } from './faults.js';

const pct = v => `${Math.round(v * 100)}%`;
const degrees = v => `${Math.round(v)}°`;
const FACE = 'faceon', LINE = 'dtl';

export function clubKind(club) {
  const c = (club || '').toLowerCase();
  if (!c) return 'any';
  if (/driver|wood|hybrid/.test(c)) return 'long';
  if (/^(pw|gw|sw|lw)$|wedge/.test(c)) return 'wedge';
  return c === 'putter' ? 'putt' : 'iron';
}

/** Everything a check needs to know about the golfer, measured from their own lead/trail side and target direction. */
function golfer(S, idx, D) {
  const { P, hands, hip, sh, head, L } = S, { lead, trail } = sidesOf(D.seenAs), A = idx.address;
  const g = {
    S, P, L, D, lead, trail, idx,
    // nothing moves at address, so the last three frames there give a steadier number
    setup: fn => median([A - 2, A - 1, A].filter(j => j >= 0).map(fn)),
    at: (pos, fn) => medianNear(S.n, idx[pos], 1, fn),
    // how far a point moved between address and a position, toward the target (face on) or toward the ball (down the line)
    toTarget: (pos, x) => (g.at(pos, x) - g.setup(x)) * D.tgt,
    toBall: (pos, x) => (g.at(pos, x) - g.setup(x)) * D.ballDir / L,
    down: (pos, y) => (g.at(pos, y) - g.setup(y)) / L,
    tiltAway: j => deg(Math.atan2((sh[j][0] - hip[j][0]) * D.trailDir, hip[j][1] - sh[j][1])),
    bend: j => deg(Math.atan2((sh[j][0] - hip[j][0]) * D.ballDir, hip[j][1] - sh[j][1])),
    knee: s => j => jointAngle(P[j][s.hip], P[j][s.kn], P[j][s.an]),
    shoulderWidth: j => Math.abs(P[j][lead.sh][0] - P[j][trail.sh][0]),
    handHeight: j => (hip[A][1] - hands[j][1]) / L,
    handReach: j => (hands[j][0] - hip[A][0]) * D.ballDir / L,
    hipX: j => hip[j][0], chestX: j => sh[j][0], chestY: j => sh[j][1], headX: j => head[j][0], headY: j => head[j][1],
    /** Lead arm bend at a position, or null when the tracker isn't sure where the arm is. */
    leadArm(pos) {
      const k = idx[pos], ks = [k - 2, k - 1, k, k + 1, k + 2].filter(j => j >= 0 && j < S.n);
      if (Math.min(...ks.map(j => Math.min(S.vis[j][lead.el], S.vis[j][lead.wr]))) < 0.5) return null;
      return median(ks.map(j => jointAngle(P[j][lead.sh], P[j][lead.el], P[j][lead.wr])));
    }
  };
  g.stance = Math.max(g.setup(j => Math.abs(P[j][lead.an][0] - P[j][trail.an][0])), 0.3 * L);
  return g;
}

const ofStance = (v, toward, away) => Math.abs(v) < 0.01 ? 'steady' : `${pct(Math.abs(v))} of stance ${v > 0 ? toward : away}`;
const ofTorso = (v, plus, minus, none = 'steady') => Math.abs(v) < 0.01 ? none : `${pct(Math.abs(v))} of torso ${v > 0 ? plus : minus}`;

const SHOULDERS = 0.68; // from one shoulder joint to the other, in torso lengths
const FULL_TURN = 75;   // degrees of shoulder turn the goal starts at
const LEAST_TURN = 45;  // nobody gets their hands to the top with less

/** The line across the shoulders in one frame, filmed from behind. width: how much of its length shows in the picture (1 = all of it).
 *  round: how far it has come round, in degrees (0 = pointing at the camera, about as at address; 90 = lying across the picture). */
function shoulderLine({ S, P, L }, j, headingAtAddress) {
  const width = Math.abs(P[j][LM.lSh][0] - P[j][LM.rSh][0]) / (SHOULDERS * L), heading = S.turn[j][0];
  const stillToCamera = width * Math.abs(Math.tan(heading * Math.PI / 180)) * Math.sign(heading * headingAtAddress);
  return { width, round: deg(Math.acos(clamp(stillToCamera, -1, 1))) };
}

/** Largest shoulder turn on the way back, in degrees from address; null when the tracker lost a shoulder and nobody can tell.
 *  Near the top a shoulder is often hidden, and then the tracker reads too little turn, not too much (checked by eye on 18 swings).
 *  So a full turn counts, but a short one only if the shoulders also look about as wide in the picture as that turn would make them. */
function shoulderTurn(g) {
  const { S, D, lead, idx } = g;
  if (!S.turn.every(Boolean)) return null; // recorded before the app kept the 3-D points
  const start = g.setup(j => S.turn[j][0]), line = (j, part) => medianNear(S.n, j, 1, k => shoulderLine(g, k, start)[part]);
  let most = idx.backswing;
  for (let j = most; j <= idx.top; j++) if (line(j, 'round') > line(most, 'round')) most = j;
  const roundAtAddress = (90 - Math.abs(start)) * (lead.sh === LM.lSh ? D.ballDir : -D.ballDir), round = line(most, 'round'), turn = round - roundAtAddress;
  const widthOff = Math.abs(line(most, 'width') - Math.sin(round * Math.PI / 180));
  return turn < LEAST_TURN || widthOff > (turn < FULL_TURN ? 0.15 : 0.6) ? null : turn;
}

/** Hip turn from address to the top, in degrees. It comes from the same 3-D points, so it only counts when the shoulders could be followed,
 *  and not when it is so far behind them that nobody could twist like that. */
function hipTurn(g) {
  const shoulders = shoulderTurn(g);
  if (shoulders == null) return null;
  const start = g.setup(j => g.S.turn[j][1]), hips = Math.abs(g.at('top', j => turnBetween(start, g.S.turn[j][1])));
  return shoulders - hips > 70 ? null : hips;
}

/** How much farther out toward the ball the hands come down than they went up, at the same heights. */
function handPathGap(g) {
  const { address, top, impact } = g.idx, gaps = [];
  // Where the hands were as they passed height h between two frames (they can move a long way in one).
  const reachAt = (from, to, h) => {
    for (let j = from + 1; j <= to; j++) {
      const a = g.handHeight(j - 1), b = g.handHeight(j);
      if ((a < h) !== (b < h)) return g.handReach(j - 1) + (g.handReach(j) - g.handReach(j - 1)) * (h - a) / (b - a);
    }
    return null;
  };
  for (const h of [0.5, 0.6, 0.7, 0.8, 0.9]) {
    const up = reachAt(address, top, h), down = reachAt(top, impact, h);
    if (up != null && down != null) gaps.push(down - up);
  }
  return gaps.length ? median(gaps) : null;
}

/** How far the hips wander in the moment after the finish. Null when the clip stops (or cuts away) too soon to tell. */
function finishWobble(g) {
  const { S, idx, L } = g, downswing = S.t[idx.impact] - S.t[idx.top], from = S.t[idx.finish];
  let far = 0, j = idx.finish;
  for (; j < S.n && S.t[j] - from <= 3 * downswing; j++) {
    if (j > idx.finish && dist(S.hip[j], S.hip[j - 1]) > 0.3 * L) break; // a jump cut, not a step
    far = Math.max(far, dist(S.hip[j], S.hip[idx.finish]) / L);
  }
  return S.t[j - 1] - from < 1.5 * downswing ? null : far;
}

/** How far the back heel has come up by the finish, without counting a phone that moved. Null from the target side, where the front foot hides the back one.
 *  The front ankle and the back toe stay on the ground, so if they slide on the picture, the phone moved. The front ankle can be hidden at address
 *  and placed a little wrong, so a small slide only counts when the back toe slid the same way. */
function heelRise(g) {
  if (g.view === LINE && g.D.farSide) return null;
  const up = point => -g.down('finish', j => g.P[j][point][1]), frontAnkle = up(g.lead.an), backToe = up(g.trail.toe);
  const phoneMoved = Math.abs(frontAnkle) > 0.2 || (Math.abs(backToe) > 0.03 && frontAnkle * backToe > 0);
  return up(g.trail.heel) - (phoneMoved ? frontAnkle : 0);
}

export const CHECKS = {
  // ---- Address: the most reliable numbers video can give, since nothing is moving yet. ----
  stance: { view: FACE, group: 'setup', phase: 'address', label: 'Stance width', unit: 'x', low: 'stanceNarrow', high: 'stanceWide',
    range: k => ({ long: [0.95, 1.1, 1.8, 2.05], iron: [0.75, 0.9, 1.6, 1.85], wedge: [0.6, 0.75, 1.4, 1.65] }[k] || [0.7, 0.85, 1.7, 1.95]),
    measure: g => g.stance / (g.setup(g.shoulderWidth) || 1), show: v => `${v.toFixed(2)} × shoulder width`, goal: r => `${r[1]}–${r[2]} × shoulders`, byClub: true },
  setupTilt: { view: FACE, group: 'setup', phase: 'address', label: 'Upper-body tilt at address', unit: 'deg', low: 'tiltToward', high: 'tiltAway',
    range: k => ({ long: [-2, 3, 18, 25], iron: [-8, -3, 12, 19], wedge: [-10, -5, 10, 17] }[k] || [-8, -3, 15, 22]),
    measure: g => g.setup(g.tiltAway), show: v => Math.abs(v) < 1 ? 'level' : `${Math.round(Math.abs(v))}° ${v > 0 ? 'away from' : 'toward'} target`,
    goal: r => `${r[1] < 0 ? `${-r[1]}° toward` : `${r[1]}° away`} to ${r[2]}° away from target`, byClub: true },
  setupCenter: { view: FACE, group: 'setup', phase: 'address', label: 'Hips over the feet at address', unit: 'pos', low: 'weightBack', high: 'weightForward',
    range: () => [0.3, 0.38, 0.62, 0.7], measure: g => g.setup(j => (g.hipX(j) - g.P[j][g.trail.an][0]) * g.D.tgt / g.stance),
    show: v => Math.abs(v - 0.5) < 0.04 ? 'centred' : `${pct(Math.abs(v - 0.5))} of stance ${v > 0.5 ? 'toward' : 'away from'} target`, goal: () => 'roughly centred' },
  setupBend: { view: LINE, group: 'setup', phase: 'address', label: 'Forward bend at address', unit: 'deg', low: 'tooUpright', high: 'tooBent',
    range: () => [16, 22, 48, 55], measure: g => g.setup(g.bend), show: degrees, goal: () => '22–48° from vertical' },
  setupKnee: { view: LINE, group: 'setup', phase: 'address', label: 'Knee angle at address', unit: 'deg', low: 'kneesSquat', high: 'kneesStraight',
    range: () => [128, 138, 165, 172], measure: g => g.setup(j => (g.knee(g.lead)(j) + g.knee(g.trail)(j)) / 2), show: degrees, goal: () => '138–165° (soft flex)' },
  setupReach: { view: LINE, group: 'setup', phase: 'address', label: 'Hands vs shoulders at address', unit: 'pct', low: 'crowded', high: 'reaching',
    range: () => [-0.12, -0.05, 0.34, 0.47], measure: g => g.setup(j => (g.S.hands[j][0] - g.chestX(j)) * g.D.ballDir / g.L),
    show: v => Math.abs(v) < 0.03 ? 'under the shoulders' : `${pct(Math.abs(v))} of torso ${v > 0 ? 'out in front' : 'inside'}`, goal: () => 'hanging under or just in front of the shoulders' },

  // ---- Takeaway: hands back to hip height ----
  takeawayTurn: { view: FACE, phase: 'takeaway', label: 'Chest turning in the takeaway', unit: 'pct', high: 'armsOnly',
    range: () => [null, null, 0.96, 1.04], measure: g => g.at('takeaway', g.shoulderWidth) / (g.setup(g.shoulderWidth) || 1),
    show: v => v >= 0.99 ? 'chest hasn’t turned' : `chest ${pct(1 - v)} narrower to the camera`, goal: () => 'chest already turning (4%+ narrower)' },
  takeawayPath: { view: LINE, phase: 'takeaway', label: 'Hand path in the takeaway', unit: 'pct', low: 'takeawayInside', high: 'takeawayOutside',
    range: () => [-0.38, -0.26, 0.05, 0.14], measure: g => g.toBall('takeaway', j => g.S.hands[j][0]),
    show: v => ofTorso(v, 'out toward the ball', 'in toward you', 'straight back'), goal: () => 'straight back or slightly in' },

  // ---- Backswing: lead arm level ----
  chestSway: { view: FACE, phase: 'backswing', label: 'Chest drift going back', unit: 'pct', high: 'upperSway',
    range: () => [null, null, 0.2, 0.32], measure: g => -g.toTarget('backswing', g.chestX) / g.stance, show: v => ofStance(v, 'away from target', 'toward target'), goal: () => 'under 20% of stance' },

  // ---- Top ----
  tempo: { phase: 'top', label: 'Tempo (backswing : downswing)', unit: 'ratio', low: 'tempoQuick', high: 'tempoSlow', rhythm: true,
    range: (k, g) => { const slack = 1 + 1.2 * g.S.gap / (g.S.t[g.idx.impact] - g.S.t[g.idx.top] || 1); return [1.9 / slack, 2.4 / slack, 3.6 * slack, 4.4 * slack]; },
    measure: g => { const t = p => g.S.t[g.idx[p]], down = t('impact') - t('top'), back = t('top') - t('address'); return g.S.cutStart || !(down > 0 && back > 0) ? null : back / down; },
    show: v => `${v.toFixed(1)} : 1`, goal: () => 'about 3 : 1' },
  sway: { view: FACE, phase: 'top', label: 'Trail hip at the top', unit: 'pct', high: 'sway',
    range: () => [null, null, 0, 0.08], measure: g => (g.at('top', j => g.P[j][g.trail.hip][0]) - g.setup(j => g.P[j][g.trail.an][0])) * g.D.trailDir / g.stance,
    show: v => v <= 0 ? 'inside trail foot' : `${pct(v)} of stance outside`, goal: () => 'stays inside the trail foot' },
  headTop: { view: FACE, phase: 'top', label: 'Head movement to the top', unit: 'pct', high: 'headSway',
    range: () => [null, null, 0.18, 0.3], measure: g => -g.toTarget('top', g.headX) / g.stance, show: v => ofStance(v, 'away from target', 'toward target'), goal: () => 'under 18% of stance' },
  spineTop: { view: FACE, phase: 'top', label: 'Upper-body tilt at the top', unit: 'deg', low: 'reverseSpine',
    range: () => [-7, -1, null, null], measure: g => g.at('top', g.tiltAway), show: v => `${Math.round(Math.abs(v))}° ${v >= 0 ? 'away from' : 'toward'} target`, goal: () => 'level or tilted away from target' },
  trailKneeOut: { view: FACE, phase: 'top', label: 'Trail knee at the top', unit: 'pct', high: 'kneeOut',
    range: () => [null, null, 0.1, 0.18], measure: g => -g.toTarget('top', j => g.P[j][g.trail.kn][0]) / g.stance, show: v => v < 0.02 ? 'held its place' : `${pct(v)} of stance outward`, goal: () => 'holds its place' },
  leadArmTop: { phase: 'top', label: 'Lead arm at the top', unit: 'deg', low: 'bentLeadArm',
    // From the front the arm points away from the camera and looks more bent than it is, so the goal is looser there.
    range: (k, g) => g.view === FACE ? [95, 112, null, null] : [135, 150, null, null], measure: g => g.leadArm('top'), show: degrees, goal: r => `${r[1]}°+ (no big fold)` },
  postureTop: { view: LINE, phase: 'top', label: 'Spine angle at the top', unit: 'deg', high: 'standUpTop',
    range: () => [null, null, 6, 12], measure: g => g.setup(g.bend) - g.at('top', g.bend), show: (v, g) => `${Math.round(g.setup(g.bend))}° → ${Math.round(g.at('top', g.bend))}°`, goal: () => 'within 6° of address' },
  shoulderTurn: { view: LINE, phase: 'top', label: 'Shoulder turn at the top', unit: 'deg', low: 'shortTurn',
    range: () => [55, FULL_TURN, null, null], measure: shoulderTurn, show: degrees, goal: () => '75°+ (tour players: about 90°)' },
  hipTurn: { view: LINE, phase: 'top', label: 'Hip turn at the top', unit: 'deg', low: 'hipsLocked', high: 'hipsOverturn',
    range: () => [14, 25, 62, 75], measure: hipTurn, show: degrees, goal: () => '25–62° (tour players: about 45°)' },
  trailKneeTop: { view: LINE, phase: 'top', label: 'Trail knee flex at the top', unit: 'deg', high: 'kneeStraightTop',
    range: () => [null, null, 20, 30], measure: g => g.at('top', g.knee(g.trail)) - g.setup(g.knee(g.trail)),
    show: v => v < 3 ? 'kept its flex' : `straightened ${Math.round(v)}°`, goal: () => 'keeps most of its flex' },

  // ---- Downswing: lead arm level coming down ----
  hipStart: { view: FACE, phase: 'downswing', label: 'Hips starting the downswing', unit: 'pct', low: 'armsFirst',
    range: () => [-0.05, 0.01, null, null], measure: g => (g.at('downswing', g.hipX) - g.at('top', g.hipX)) * g.D.tgt / g.stance, show: v => ofStance(v, 'toward target', 'away from target'), goal: () => 'moving toward target before the arms drop' },
  handPath: { view: LINE, phase: 'downswing', label: 'Hand path coming down', unit: 'pct', low: 'stuckInside', high: 'overTheTop',
    range: () => [-0.26, -0.14, 0.27, 0.4], measure: handPathGap, show: v => ofTorso(v, 'outside the backswing path', 'inside the backswing path', 'same path as the backswing'), goal: () => 'close to the backswing path' },

  // ---- Impact ----
  hipShift: { view: FACE, phase: 'impact', label: 'Hip shift to target at impact', unit: 'pct', low: 'hangBack', high: 'slide',
    range: () => [-0.02, 0.05, 0.34, 0.45], measure: g => g.toTarget('impact', g.hipX) / g.stance, show: v => ofStance(v, 'toward target', 'away from target'), goal: () => '5–34% of stance toward target' },
  headImpact: { view: FACE, phase: 'impact', label: 'Head at impact', unit: 'pct', high: 'headAhead',
    range: k => k === 'long' ? [null, null, 0.08, 0.17] : [null, null, 0.12, 0.22], measure: g => g.toTarget('impact', g.headX) / g.stance,
    show: v => v <= 0 ? 'behind address position' : `${pct(v)} of stance toward target`, goal: () => 'about where it started, or behind' },
  sideBend: { view: FACE, phase: 'impact', label: 'Side bend at impact', unit: 'deg', low: 'noSideBend',
    range: k => k === 'long' ? [1, 7, null, null] : k === 'wedge' ? [-4, 1, null, null] : [-2, 4, null, null], measure: g => g.at('impact', g.tiltAway),
    show: v => `${Math.round(Math.abs(v))}° ${v >= 0 ? 'away from' : 'toward'} target`, goal: r => `${r[1]}°+ away from target`, byClub: true },
  handsAhead: { view: FACE, phase: 'impact', label: 'Hands at impact', unit: 'pct', low: 'scoop',
    range: k => k === 'long' ? [-0.14, -0.03, null, null] : [-0.06, 0.05, null, null], measure: g => g.toTarget('impact', j => g.S.hands[j][0]) / g.L,
    show: v => ofTorso(v, 'ahead of where they started', 'behind where they started', 'back where they started'), goal: () => 'ahead of where they started', byClub: true },
  trailKneeDrive: { view: FACE, phase: 'impact', label: 'Trail leg driving at impact', unit: 'pct', low: 'noLegDrive',
    range: () => [0.05, 0.12, null, null], measure: g => g.toTarget('impact', j => g.P[j][g.trail.kn][0]) / g.L, show: v => ofTorso(v, 'toward target', 'away from target', 'hasn’t moved'), goal: () => '12%+ of torso toward target' },
  leadArmImpact: { view: FACE, phase: 'impact', label: 'Lead arm at impact', unit: 'deg', low: 'bentAtImpact',
    range: () => [136, 152, null, null], measure: g => g.leadArm('impact'), show: degrees, goal: () => '152°+ (long)' },
  chestHeight: { view: FACE, phase: 'impact', label: 'Chest height at impact', unit: 'pct', low: 'chestUp',
    range: () => [-0.32, -0.21, null, null], measure: g => g.down('impact', g.chestY), show: v => ofTorso(v, 'lower', 'higher', 'unchanged'), goal: () => 'no more than 21% of torso higher' },
  earlyExt: { view: LINE, phase: 'impact', label: 'Hips toward ball at impact', unit: 'pct', high: 'earlyExt',
    range: () => [null, null, 0.08, 0.15], measure: g => g.toBall('impact', g.hipX), show: v => v <= 0 ? 'held or moved back' : `${pct(v)} of torso length`, goal: () => 'under 8% of torso' },
  posture: { view: LINE, phase: 'impact', label: 'Spine angle lost by impact', unit: 'deg', high: 'standUp',
    range: () => [null, null, 6, 12], measure: g => g.setup(g.bend) - g.at('impact', g.bend), show: (v, g) => `${Math.round(g.setup(g.bend))}° → ${Math.round(g.at('impact', g.bend))}°`, goal: () => 'within 6°' },
  headHeight: { phase: 'impact', label: 'Head height at impact', unit: 'pct', low: 'headUp', high: 'headDip',
    // A few inches of dip is normal: tour players drop their head on the way down.
    range: () => [-0.12, -0.06, 0.22, 0.32], measure: g => g.down('impact', g.headY), show: v => ofTorso(v, 'lower', 'higher', 'unchanged'), goal: () => 'level, or a little lower' },
  headToBall: { view: LINE, phase: 'impact', label: 'Head toward ball at impact', unit: 'pct', high: 'headToBall',
    range: () => [null, null, 0.09, 0.17], measure: g => g.toBall('impact', g.headX), show: v => v <= 0 ? 'held or moved back' : `${pct(v)} of torso`, goal: () => 'under 9% of torso' },

  // ---- Follow-through and finish ----
  leadArmThrough: { view: FACE, phase: 'through', label: 'Lead arm after impact', unit: 'deg', low: 'chickenWing',
    range: () => [132, 150, null, null], measure: g => g.leadArm('through'), show: degrees, goal: () => '150°+ (extended)' },
  finish: { view: FACE, phase: 'finish', label: 'Hips over lead foot at finish', unit: 'pct', high: 'finishBack',
    range: () => [null, null, 0.25, 0.45], measure: g => (g.setup(j => g.P[j][g.lead.an][0]) - g.at('finish', g.hipX)) * g.D.tgt / g.stance,
    show: v => v <= 0.02 ? 'over the lead foot' : `${pct(v)} of stance short`, goal: () => 'within 25% of stance' },
  heelUp: { phase: 'finish', label: 'Trail heel at the finish', unit: 'pct', low: 'flatFoot',
    range: () => [0.05, 0.11, null, null], measure: heelRise, show: v => v < 0.03 ? 'still flat' : `${pct(v)} of torso off the ground`, goal: () => 'up, balanced on the toe' },
  finishHold: { phase: 'finish', label: 'Holding the finish', unit: 'pct', high: 'offBalance',
    range: () => [null, null, 0.2, 0.32], measure: finishWobble, show: v => v < 0.04 ? 'rock steady' : `hips moved ${pct(v)} of torso`, goal: () => 'steady (under 20% of torso)' }
};

/** How far a number is outside its goal: 0 = inside, 1 = where "close" turns into "needs work". */
function missBy(v, [needsLow, from, to, needsHigh]) {
  if (from != null && v < from) return (from - v) / (from - needsLow);
  if (to != null && v > to) return (v - to) / (needsHigh - to);
  return 0;
}
/** 0–100 for one check: 100 inside the goal, 50 where it turns into "needs work", 0 at twice that distance. */
export const scoreOf = (v, range) => Math.round(100 * clamp(1 - missBy(v, range) / 2, 0, 1));

/** The most points a check can take off the score out of 10: the faults to fix first count the most. */
export function pointsAtStake(id) {
  const c = CHECKS[id], p = FAULTS[c.low || c.high].p;
  return p <= 2 ? 1.5 : p <= 4 ? 1 : 0.5;
}

/** All measurements for a swing: [{id,group,phase,label,value,display,target,status,score,fault,cost,lo,hi,unit}]. */
export function computeMetrics(S, idx, D, view, club) {
  const g = golfer(S, idx, D), kind = clubKind(club), out = [];
  g.view = view;
  for (const [id, c] of Object.entries(CHECKS)) {
    if (c.view && c.view !== view) continue;
    const value = c.measure(g);
    if (value == null || !Number.isFinite(value)) continue;
    const range = c.range(kind, g), miss = missBy(value, range), score = scoreOf(value, range);
    const tooLow = range[1] != null && value < range[1];
    out.push({ id, group: c.group || 'swing', phase: c.phase, label: c.label, unit: c.unit, value, lo: range[1], hi: range[2],
      display: c.show(value, g), target: c.goal(range) + (c.byClub && club ? ` for ${club}` : ''),
      status: miss === 0 ? 'good' : miss <= 1 ? 'warn' : 'bad', score, fault: miss === 0 ? null : tooLow ? c.low : c.high,
      cost: c.rhythm ? 0 : +(pointsAtStake(id) * (1 - score / 100)).toFixed(2) });
  }
  return out;
}

/** Posture score out of 10: start at 10 and take off what each check cost. Rhythm is reported on its own. */
export const postureScore = metrics => +clamp(10 - metrics.reduce((sum, m) => sum + (m.cost || 0), 0), 0, 10).toFixed(1);

/** Turn measurements into prioritized issues, worst and most important first. */
export function diagnose(metrics) {
  const issues = metrics.filter(m => m.fault && FAULTS[m.fault]).map(m => ({
    id: m.fault, metric: m.id, severity: m.status === 'bad' ? 2 : 1, ...FAULTS[m.fault], score: m.score,
    measured: `${m.label}: ${m.display}`
  }));
  return issues.sort((a, b) => b.severity - a.severity || a.p - b.p || a.score - b.score);
}
