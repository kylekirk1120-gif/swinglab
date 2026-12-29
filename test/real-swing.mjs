// Real tour-pro swings for the tests (body points only), and a way to give the pro one fault at a time.
import fs from 'node:fs';
import { analyzeFrames } from '../js/swing-analysis.js';
import { sidesOf, turnBetween } from '../js/geometry.js';

const data = JSON.parse(fs.readFileSync(new URL('./pro-swings.json', import.meta.url), 'utf8'));
export const PRO = Object.keys(data.swings).filter(n => !n.endsWith('_lefty'));

/** A pro swing as the app would store it. every/from: thin it to an ordinary frame rate (the clip is ~8x slow, stored at ~80 fps of real time). */
export function proSwing(name, { lefty = false, every = 1, from = 0 } = {}) {
  const s = data.swings[name + (lefty ? '_lefty' : '')];
  const frames = s.frames.filter((_, i) => i % every === from).map(f => {
    const lm = Array.from({ length: 33 }, () => [0.5, 0.5, 0]);
    data.points.forEach((p, k) => { lm[p] = [f[3 + k * 3] / 1000, f[4 + k * 3] / 1000, f[5 + k * 3] / 100]; });
    return { t: f[0] / 1000, lm, turn: [f[1], f[2]] };
  });
  return { ...s, frames };
}
/** The camera moved to the opposite side: the target side, or behind the golfer's back. The outline on the screen is the same,
 *  but what was the left side is now the right side, so a right-hander's swing becomes a left-hander's. */
export function otherSide(swing) {
  const PAIRS = [[1, 4], [2, 5], [3, 6], [7, 8], ...Array.from({ length: 11 }, (_, k) => [9 + 2 * k, 10 + 2 * k]), [31, 32]];
  return { ...swing, frames: swing.frames.map(f => {
    const lm = [...f.lm]; for (const [l, r] of PAIRS) [lm[l], lm[r]] = [lm[r], lm[l]];
    return { ...f, lm, turn: f.turn.map(d => turnBetween(0, 180 - d)) };
  }) };
}
export const analyzePro = (s, view = 'auto') => analyzeFrames(s.frames, s.W, s.H, view, { club: s.club });

/** The same swing with a fault from the fault pictures (figures.js) added around its position; it fades out toward the positions before and after. */
export function withFault(swing, [, position, change]) {
  const a = analyzePro(swing), ids = Object.keys(a.phases).sort((x, y) => a.phases[x] - a.phases[y]), at = ids.indexOf(position);
  const before = a.phases[ids[Math.max(0, at - 1)]], peak = a.phases[position], after = a.phases[ids[Math.min(ids.length - 1, at + 1)]];
  const first = swing.frames.find(f => f.t >= a.phases.address), { W, H } = swing;
  const px = first.lm.map(p => [p[0] * W, p[1] * H]), hip = [(px[23][0] + px[24][0]) / 2, (px[23][1] + px[24][1]) / 2];
  const L = Math.hypot((px[11][0] + px[12][0]) / 2 - hip[0], (px[11][1] + px[12][1]) / 2 - hip[1]);
  // Right-hander: the target is screen-right from the front, and the ball is screen-right from behind. Left-hander: the reverse.
  const dir = a.seenAs === 'left' ? -1 : 1, toBody = p => [(p[0] * W - hip[0]) * dir / L, (p[1] * H - hip[1]) / L, p[2]];
  const start = first.lm.map(toBody);
  // Someone who turns too little or too much does so all the way back, not only at the top.
  const golfer = { ...sidesOf(a.seenAs), start }, turnsBy = [1, 1]; change(start.map(p => [...p]), 1, { ...golfer, turnBy: (which, by) => { turnsBy[which] = by; }, since: 0 });
  const frames = swing.frames.map(f => {
    const k = f.t <= peak ? (peak === before ? 1 : Math.max(0, (f.t - before) / (peak - before))) : position === 'finish' ? 1 : Math.max(0, 1 - (f.t - peak) / (after - peak || 1));
    const turnK = f.t < first.t ? 0 : f.t <= peak ? 1 : k, turn = f.turn.map((h, which) => turnsBy[which] === 1 ? h : first.turn[which] + turnBetween(first.turn[which], h) * (1 + (turnsBy[which] - 1) * turnK));
    const pts = f.lm.map(toBody);
    if (k) change(pts, k, { ...golfer, turnBy() {}, since: (f.t - peak) / (a.phases.impact - a.phases.top) });
    if (turnsBy[0] !== 1) { // the pictures overdo how narrow the shoulders look; on a real golfer the width follows from the turn
      const middle = (pts[11][0] + pts[12][0]) / 2, half = 0.34 * Math.cos(turn[0] * Math.PI / 180) * dir; pts[11][0] = middle + half; pts[12][0] = middle - half;
    }
    return { t: f.t, turn, lm: pts.map(p => [(p[0] * dir * L + hip[0]) / W, (p[1] * L + hip[1]) / H, p[2]]) };
  });
  return { ...swing, frames };
}
