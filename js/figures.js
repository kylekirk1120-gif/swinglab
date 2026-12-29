// Fault pictures: the same golfer twice, once with the fault (red) and once as the goal (green).
// The goal bodies are a tour pro's real joint positions. Each fault then moves that body the way the fault does.
// The tests add these same faults to the pro's real swing and check that the engine names them, so a picture can't show the wrong thing.
import { mid, sidesOf } from './geometry.js';

// Joints at each position in 1/100 torso lengths from the hips at address (right-hander: + = toward the target from the front,
// toward the ball from behind; the far arm is tidied by hand where the camera couldn't see it).
const JOINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const POSES = {
  faceon: {
    address: [[-15, -113], [1, -128], [-24, -124], [32, -95], [-37, -87], [15, -35], [-22, -29], [7, 14], [-6, 20], [19, -1], [-19, 1], [26, 76], [-30, 77], [32, 150], [-49, 147], [29, 161], [-47, 157], [36, 172], [-54, 172]],
    takeaway: [[-16, -112], [0, -123], [-22, -122], [22, -87], [-33, -96], [-17, -38], [-42, -45], [-54, 6], [-64, 2], [19, 6], [-18, 5], [26, 83], [-32, 80], [32, 151], [-47, 148], [29, 161], [-42, 157], [37, 175], [-55, 174]],
    backswing: [[-20, -108], [-6, -114], [-19, -118], [1, -82], [-19, -91], [-53, -73], [-55, -48], [-97, -86], [-94, -82], [16, 14], [-16, 13], [21, 87], [-32, 82], [33, 153], [-46, 149], [32, 163], [-41, 159], [33, 176], [-57, 174]],
    top: [[-18, -105], [-4, -114], [-25, -113], [10, -88], [-26, -86], [-24, -99], [-52, -92], [-50, -134], [-46, -130], [22, 14], [-13, 16], [29, 91], [-32, 84], [32, 152], [-46, 147], [29, 161], [-42, 156], [36, 177], [-57, 174]],
    downswing: [[-6, -102], [5, -111], [-13, -107], [25, -84], [-16, -78], [-26, -62], [-43, -48], [-79, -69], [-75, -69], [34, 15], [-4, 16], [45, 88], [-20, 83], [33, 150], [-45, 147], [28, 158], [-42, 155], [38, 175], [-54, 173]],
    impact: [[0, -94], [7, -114], [-19, -103], [35, -104], [-29, -79], [37, -43], [0, -28], [40, 5], [32, 11], [39, -4], [5, -1], [38, 75], [-1, 77], [35, 149], [-43, 142], [31, 157], [-44, 147], [36, 178], [-51, 175]],
    through: [[-1, -103], [2, -117], [-15, -104], [26, -103], [-13, -76], [51, -61], [26, -41], [82, -29], [78, -26], [38, 7], [10, 8], [34, 80], [-4, 76], [32, 149], [-46, 140], [27, 159], [-52, 146], [42, 172], [-51, 175]],
    finish: [[19, -129], [16, -135], [10, -132], [24, -109], [4, -105], [36, -127], [-10, -122], [8, -146], [12, -148], [39, -2], [23, -2], [29, 75], [17, 77], [31, 150], [-48, 132], [26, 161], [-63, 131], [50, 169], [-51, 174]]
  },
  dtl: {
    address: [[94, -100], [82, -115], [81, -115], [56, -83], [49, -89], [55, -30], [53, -29], [61, 19], [62, 21], [5, 1], [-5, -1], [26, 74], [16, 80], [9, 148], [-5, 162], [-2, 159], [-15, 175], [39, 167], [32, 178]],
    takeaway: [[89, -99], [81, -111], [75, -115], [69, -71], [31, -103], [64, -28], [28, -54], [59, 7], [48, -3], [19, 4], [-11, -5], [34, 74], [5, 74], [8, 147], [-6, 158], [-3, 158], [-15, 172], [38, 171], [27, 176]],
    backswing: [[84, -94], [82, -106], [74, -112], [72, -75], [30, -108], [71, -72], [6, -78], [40, -76], [28, -85], [22, 3], [-12, -5], [37, 74], [3, 73], [6, 149], [-6, 159], [-3, 161], [-14, 173], [39, 171], [27, 174]],
    top: [[73, -103], [84, -103], [67, -112], [78, -76], [34, -102], [47, -112], [-4, -115], [17, -159], [2, -159], [15, 4], [-16, -5], [43, 76], [3, 73], [8, 147], [-9, 157], [-5, 158], [-17, 170], [37, 167], [18, 173]],
    downswing: [[80, -90], [77, -100], [73, -103], [57, -85], [47, -85], [65, -77], [32, -58], [40, -83], [34, -82], [1, 0], [-12, 2], [28, 70], [22, 74], [9, 139], [-5, 155], [-4, 151], [-17, 168], [38, 160], [30, 174]],
    impact: [[75, -87], [73, -102], [72, -101], [45, -96], [44, -85], [55, -45], [42, -32], [70, -6], [70, 10], [-4, -10], [-1, -5], [10, 61], [18, 72], [6, 132], [0, 148], [-2, 143], [-13, 161], [33, 150], [31, 169]],
    through: [[73, -91], [70, -105], [74, -99], [28, -109], [60, -78], [24, -69], [49, -36], [39, -49], [48, -39], [-15, -13], [6, -4], [-3, 62], [14, 71], [1, 134], [2, 146], [-7, 146], [-10, 158], [27, 146], [33, 168]],
    finish: [[61, -118], [54, -121], [67, -116], [13, -108], [58, -91], [-35, -132], [24, -128], [-19, -178], [1, -174], [-14, -10], [21, -4], [-8, 69], [17, 67], [-2, 143], [32, 142], [-2, 154], [33, 153], [-6, 160], [29, 163]]
  }
};
// The club at each position: [angle in degrees clockwise from the right, length]. Short = pointing at or away from the camera.
const CLUB = {
  faceon: { address: [106, 172], takeaway: [176, 150], backswing: [270, 150], top: [332, 150], downswing: [325, 150], impact: [97, 172], through: [4, 150], finish: [200, 130] },
  dtl: { address: [62, 172], takeaway: [30, 30], backswing: [246, 160], top: [278, 45], downswing: [242, 160], impact: [57, 170], through: [95, 40], finish: [26, 130] }
};

const SHOULDERS = [11, 12], ELBOWS = [13, 14], HANDS = [15, 16], HIPS = [23, 24], KNEES = [25, 26], FEET = [27, 28, 29, 30, 31, 32], HEAD = [0, 7, 8];
const UPPER = [...HEAD, ...SHOULDERS, ...ELBOWS, ...HANDS];
const move = (p, ids, dx, dy = 0) => { for (const i of ids) { p[i][0] += dx; p[i][1] += dy; } };
const spread = (p, [a, b], by) => { const c = (p[a][0] + p[b][0]) / 2; for (const i of [a, b]) p[i][0] = c + (p[i][0] - c) * by; };
const spreadFeet = (p, by, knees) => { for (const pair of [[27, 28], [29, 30], [31, 32]]) spread(p, pair, by); spread(p, KNEES, knees); };
/** Tip the upper body around the hips; + = toward the target (front view) or the ball (from behind). */
const lean = (p, degrees) => {
  const c = mid(p[23], p[24]), r = degrees * Math.PI / 180;
  for (const i of UPPER) { const x = p[i][0] - c[0], y = p[i][1] - c[1]; p[i][0] = c[0] + x * Math.cos(r) - y * Math.sin(r); p[i][1] = c[1] + x * Math.sin(r) + y * Math.cos(r); }
};
const straightenKnee = (p, side, by) => { const m = mid(p[side.hip], p[side.an]); for (const c of [0, 1]) p[side.kn][c] += by * (m[c] - p[side.kn][c]); };

/**
 * What each fault does to a good body: [camera view, swing position, change, parts to color, guide line, club angle].
 * change(points, k, golfer): points in torso lengths; k = 0..1 how much of the fault; golfer = {lead, trail, start (address points), turnBy}.
 */
export const FAULT_SHAPES = {
  stanceNarrow: ['faceon', 'address', (p, k) => spreadFeet(p, 1 - 0.6 * k, 1 - 0.4 * k), 'legs'],
  stanceWide: ['faceon', 'address', (p, k) => spreadFeet(p, 1 + 0.95 * k, 1 + 0.65 * k), 'legs'],
  tiltToward: ['faceon', 'address', (p, k) => lean(p, 15 * k), 'torso', 'plumb'],
  tiltAway: ['faceon', 'address', (p, k) => lean(p, -21 * k), 'torso', 'plumb'],
  weightForward: ['faceon', 'address', (p, k) => { move(p, [...UPPER, ...HIPS], 0.3 * k); move(p, KNEES, 0.15 * k); }, 'hips', 'middle'],
  weightBack: ['faceon', 'address', (p, k) => { move(p, [...UPPER, ...HIPS], -0.42 * k); move(p, KNEES, -0.2 * k); }, 'hips', 'middle'],
  tooUpright: ['dtl', 'address', (p, k) => lean(p, -17 * k), 'torso', 'plumb'],
  tooBent: ['dtl', 'address', (p, k) => lean(p, 24 * k), 'torso', 'plumb'],
  kneesStraight: ['dtl', 'address', (p, k, g) => { straightenKnee(p, g.lead, 0.97 * k); straightenKnee(p, g.trail, 0.97 * k); }, 'legs'],
  kneesSquat: ['dtl', 'address', (p, k) => { move(p, KNEES, 0.28 * k); move(p, [...UPPER, ...HIPS], -0.12 * k, 0.2 * k); }, 'legs'],
  reaching: ['dtl', 'address', (p, k) => { move(p, HANDS, 0.5 * k, -0.08 * k); move(p, ELBOWS, 0.26 * k); }, 'arms'],
  crowded: ['dtl', 'address', (p, k) => { move(p, HANDS, -0.3 * k); move(p, ELBOWS, -0.2 * k); }, 'arms'],

  armsOnly: ['faceon', 'takeaway', (p, k, g) => { for (const s of [g.lead.sh, g.trail.sh]) p[s][0] += k * (g.start[s][0] - p[s][0]); }, 'torso'],
  takeawayInside: ['dtl', 'takeaway', (p, k) => { move(p, HANDS, -0.32 * k); move(p, ELBOWS, -0.12 * k); }, 'arms', 'handsStart'],
  takeawayOutside: ['dtl', 'takeaway', (p, k) => { move(p, HANDS, 0.34 * k); move(p, ELBOWS, 0.15 * k); }, 'arms', 'handsStart'],
  upperSway: ['faceon', 'backswing', (p, k) => move(p, UPPER, -0.36 * k), 'torso', 'trailFoot'],
  headSway: ['faceon', 'top', (p, k) => move(p, HEAD, -0.36 * k), 'head', 'head'],
  reverseSpine: ['faceon', 'top', (p, k) => move(p, UPPER, 0.36 * k), 'torso', 'plumb'],
  sway: ['faceon', 'top', (p, k) => { move(p, [...UPPER, ...HIPS], -0.6 * k); move(p, KNEES, -0.25 * k); }, 'hips', 'trailFoot'],
  kneeOut: ['faceon', 'top', (p, k, g) => move(p, [g.trail.kn], -0.26 * k), 'trailLeg', 'trailFoot'],
  bentLeadArm: ['dtl', 'top', (p, k, g) => { move(p, [g.lead.el], 0.45 * k, 0.3 * k); move(p, HANDS, 0.08 * k, 0.12 * k); }, 'leadArm'],
  standUpTop: ['dtl', 'top', (p, k) => lean(p, -17 * k), 'torso', 'spine'],
  shortTurn: ['dtl', 'top', (p, k, g) => { g.turnBy(0, 1 - 0.5 * k); spread(p, SHOULDERS, 1 - 0.7 * k); move(p, HANDS, 0.12 * k, 0.4 * k); move(p, ELBOWS, 0.05 * k, 0.25 * k); }, 'shoulders'],
  hipsLocked: ['dtl', 'top', (p, k, g) => { g.turnBy(1, 1 - 0.7 * k); g.turnBy(0, 1 - 0.35 * k); spread(p, HIPS, 1 - 0.8 * k); }, 'hips'],
  hipsOverturn: ['dtl', 'top', (p, k, g) => { g.turnBy(1, 1 + 1.1 * k); spread(p, HIPS, 1 + 0.9 * k); }, 'hips'],
  kneeStraightTop: ['dtl', 'top', (p, k, g) => straightenKnee(p, g.trail, k), 'trailLeg'],
  armsFirst: ['faceon', 'downswing', (p, k) => move(p, HIPS, -0.2 * k), 'hips', 'leadFoot'],
  overTheTop: ['dtl', 'downswing', (p, k) => { move(p, HANDS, 0.42 * k, -0.05 * k); move(p, ELBOWS, 0.18 * k); }, 'arms', 'handsUp', 262],
  stuckInside: ['dtl', 'downswing', (p, k) => { move(p, HANDS, -0.5 * k, 0.1 * k); move(p, ELBOWS, -0.25 * k); }, 'arms', 'handsUp', 218],
  hangBack: ['faceon', 'impact', (p, k) => { move(p, HIPS, -0.38 * k); move(p, UPPER, -0.12 * k); }, 'hips', 'leadFoot'],
  slide: ['faceon', 'impact', (p, k) => { move(p, HIPS, 0.32 * k); move(p, KNEES, 0.2 * k); }, 'hips', 'leadFoot'],
  headAhead: ['faceon', 'impact', (p, k) => move(p, HEAD, 0.42 * k), 'head', 'head'],
  noSideBend: ['faceon', 'impact', (p, k) => move(p, UPPER, 0.3 * k), 'torso', 'plumb'],
  scoop: ['faceon', 'impact', (p, k) => move(p, HANDS, -0.5 * k), 'arms', 'handsStart', 74],
  noLegDrive: ['faceon', 'impact', (p, k, g) => move(p, [g.trail.kn], -0.36 * k), 'trailLeg'],
  bentAtImpact: ['faceon', 'impact', (p, k, g) => move(p, [g.lead.el], 0.32 * k), 'leadArm'],
  chestUp: ['faceon', 'impact', (p, k) => move(p, [...SHOULDERS, ...HEAD], 0, -0.36 * k), 'torso', 'headHeight'],
  earlyExt: ['dtl', 'impact', (p, k) => { move(p, HIPS, 0.27 * k); move(p, KNEES, 0.1 * k); }, 'hips', 'hipsBack'],
  standUp: ['dtl', 'impact', (p, k) => lean(p, -17 * k), 'torso', 'spine'],
  headUp: ['dtl', 'impact', (p, k) => move(p, HEAD, 0, -0.42 * k), 'head', 'headHeight'],
  headDip: ['dtl', 'impact', (p, k) => move(p, HEAD, 0, 0.32 * k), 'head', 'headHeight'],
  headToBall: ['dtl', 'impact', (p, k) => move(p, HEAD, 0.47 * k), 'head', 'head'],
  chickenWing: ['faceon', 'through', (p, k, g) => { move(p, [g.lead.el], 0.05 * k, -0.36 * k); move(p, HANDS, -0.15 * k); }, 'leadArm'],
  finishBack: ['faceon', 'finish', (p, k) => { move(p, [...HIPS, ...UPPER], -0.5 * k); move(p, KNEES, -0.2 * k); }, 'hips', 'leadFoot'],
  flatFoot: ['faceon', 'finish', (p, k, g) => { for (const i of [g.trail.heel, g.trail.an, g.trail.toe]) for (const c of [0, 1]) p[i][c] += k * (g.start[i][c] - p[i][c]); move(p, [g.trail.kn], -0.25 * k); }, 'trailLeg'],
  // k holds at 1 after the finish, so "since" (time after it) makes the golfer keep moving.
  offBalance: ['faceon', 'finish', (p, k, g) => { const far = g.since == null ? 1 : Math.max(0, Math.min(2, g.since)); move(p, [...HIPS, ...UPPER], 0.32 * far); move(p, KNEES, 0.15 * far); }, 'hips', 'leadFoot']
};

// ---- drawing ----
const COLOR = { bad: '#ff6b6f', good: '#4cc38a', body: '#a9b9b1', dark: '#74877e', guide: '#ffd98a', club: '#e8efe9' };
const { lead: LEAD, trail: TRAIL } = sidesOf('right');
const PARTS = {
  head: HEAD, torso: [...SHOULDERS, ...HIPS], shoulders: SHOULDERS, hips: HIPS, arms: [...ELBOWS, ...HANDS], legs: [...KNEES, ...FEET],
  leadArm: [LEAD.el], trailArm: [TRAIL.el], leadLeg: [LEAD.kn], trailLeg: [TRAIL.kn, TRAIL.heel]
};
const bodyAt = (view, at) => { const p = []; JOINTS.forEach((j, i) => { p[j] = POSES[view][at][i].map(v => v / 100); }); return p; };
const line = (a, b, width, color, extra = '') => `<line x1="${r(a[0])}" y1="${r(a[1])}" x2="${r(b[0])}" y2="${r(b[1])}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" ${extra}/>`;
const r = v => Math.round(v * 100);

function drawBody(p, view, at, part, color, clubAngle) {
  const lit = name => part === name || (part === 'arms' && /Arm$/.test(name)) || (part === 'legs' && /Leg$/.test(name));
  const shade = (name, far) => lit(name) ? color : far ? COLOR.dark : COLOR.body;
  const leg = (s, name, far) => { const c = shade(name, far); return line(p[s.hip], p[s.kn], 22, c) + line(p[s.kn], p[s.an], 17, c) + line(p[s.heel], p[s.toe], 12, lit(name) ? c : '#e8efe9'); };
  const arm = (s, name, far) => { const c = shade(name, far); return line(p[s.sh], p[s.el], 15, c) + line(p[s.el], p[s.wr], 12, c); };
  const corners = [p[LEAD.sh], p[TRAIL.sh], p[TRAIL.hip], p[LEAD.hip]].map(q => q.map(r).join(',')).join(' ');
  const trunk = lit('torso') ? color : '#8699a0';
  const torso = `<polygon points="${corners}" fill="${trunk}" stroke="${trunk}" stroke-width="26" stroke-linejoin="round"/>`
    + (lit('hips') ? line(p[LEAD.hip], p[TRAIL.hip], 32, color) : '') + (lit('shoulders') ? line(p[LEAD.sh], p[TRAIL.sh], 28, color) : '');
  const ears = mid(p[7], p[8]), face = lit('head') ? color : COLOR.body;
  const head = `<circle cx="${r(ears[0])}" cy="${r(ears[1])}" r="22" fill="${face}"/><path d="M${r(ears[0]) - 22} ${r(ears[1]) - 4}a22 22 0 0 1 44 0z" fill="${lit('head') ? color : '#e8efe9'}"/>`;
  const grip = mid(p[15], p[16]), [angle, length] = CLUB[view][at], a = (clubAngle || angle) * Math.PI / 180;
  const tip = [grip[0] + Math.cos(a) * length / 100, grip[1] + Math.sin(a) * length / 100];
  const club = line(grip, tip, 4, COLOR.club) + `<circle cx="${r(tip[0])}" cy="${r(tip[1])}" r="7" fill="${COLOR.club}"/><circle cx="${r(grip[0])}" cy="${r(grip[1])}" r="9" fill="${lit('leadArm') ? color : COLOR.body}"/>`;
  // From behind, the trail side is nearer the camera; from the front both arms are in front of the chest.
  return view === 'dtl'
    ? arm(LEAD, 'leadArm', true) + leg(LEAD, 'leadLeg', true) + torso + head + leg(TRAIL, 'trailLeg') + arm(TRAIL, 'trailArm') + club
    : leg(TRAIL, 'trailLeg', true) + leg(LEAD, 'leadLeg') + torso + head + arm(TRAIL, 'trailArm', true) + arm(LEAD, 'leadArm') + club;
}

/** Dashed line showing where something started, so the movement stands out. */
function guideLine(kind, view) {
  if (!kind) return '';
  const p = bodyAt(view, 'address'), dash = 'stroke-dasharray="8 7"', up = x => line([x, -2], [x, 1.75], 3, COLOR.guide, dash);
  const hips = mid(p[23], p[24]), chest = mid(p[11], p[12]), ears = mid(p[7], p[8]), hands = mid(p[15], p[16]);
  if (kind === 'plumb') return line(hips, [hips[0], hips[1] - 1.7], 3, COLOR.guide, dash);
  if (kind === 'middle') return up((p[27][0] + p[28][0]) / 2);
  if (kind === 'trailFoot') return up(p[28][0] - 0.12);
  if (kind === 'leadFoot') return up(p[27][0]);
  if (kind === 'hipsBack') return up(hips[0] - 0.22);
  if (kind === 'handsStart') return up(hands[0]);
  if (kind === 'headHeight') return line([-1.3, ears[1] - 0.24], [1.3, ears[1] - 0.24], 3, COLOR.guide, dash);
  if (kind === 'head') return `<circle cx="${r(ears[0])}" cy="${r(ears[1])}" r="27" fill="none" stroke="${COLOR.guide}" stroke-width="3" ${dash}/>`;
  if (kind === 'spine') return line(hips, [hips[0] + (chest[0] - hips[0]) * 1.6, hips[1] + (chest[1] - hips[1]) * 1.6], 3, COLOR.guide, dash);
  // handsUp: the path the hands took going back
  const path = ['address', 'takeaway', 'backswing', 'top'].map(at => { const q = bodyAt(view, at); return mid(q[15], q[16]).map(r).join(' '); });
  return `<path d="M${path[0]}Q${path[1]} ${path[2]}T${path[3]}" fill="none" stroke="${COLOR.guide}" stroke-width="3" ${dash}/>`;
}

function arrow(from, to) {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]); if (d < 0.12) return '';
  const u = [(to[0] - from[0]) / d, (to[1] - from[1]) / d], s = to.map((v, i) => v + u[i] * 0.3), e = to.map((v, i) => v + u[i] * 0.62), wing = side => [e[0] - u[0] * 0.13 - u[1] * 0.11 * side, e[1] - u[1] * 0.13 + u[0] * 0.11 * side];
  return line(s, e, 7, COLOR.bad) + line(e, wing(1), 7, COLOR.bad) + line(e, wing(-1), 7, COLOR.bad);
}
const middleOf = (p, ids) => ids.reduce((s, i) => [s[0] + p[i][0] / ids.length, s[1] + p[i][1] / ids.length], [0, 0]);

const frame = (inside, handed, name) => `<svg viewBox="-150 -225 300 415" role="img" aria-label="${name}"><line x1="-150" x2="150" y1="184" y2="184" stroke="#2c3833" stroke-width="3"/><g${handed === 'left' ? ' transform="scale(-1,1)"' : ''}>${inside}</g></svg>`;

/** Two drawings for a fault, or null when it can't be drawn (tempo). handed: the golfer in the picture swings the same way as you. */
export function faultPicture(fault, handed) {
  const shape = FAULT_SHAPES[fault]; if (!shape) return null;
  const [view, at, change, part, guide, club] = shape, good = bodyAt(view, at), bad = bodyAt(view, at);
  change(bad, 1, { lead: LEAD, trail: TRAIL, start: bodyAt(view, 'address'), turnBy() {} });
  const marks = guideLine(guide, view);
  return {
    view, at,
    bad: frame(marks + drawBody(bad, view, at, part, COLOR.bad, club) + arrow(middleOf(good, PARTS[part]), middleOf(bad, PARTS[part])), handed, 'With the fault'),
    good: frame(marks + drawBody(good, view, at, part, COLOR.good), handed, 'The goal')
  };
}

/** A golfer set up to the ball, seen from the camera angle asked for: shows where to stand while filming. */
export const setupPicture = (view, handed) => frame(drawBody(bodyAt(view, 'address'), view, 'address'), handed, 'Where to stand');
