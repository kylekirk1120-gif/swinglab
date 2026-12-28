// Small shared maths helpers and the body-point numbers used by the tracker (MediaPipe Pose, 33 points).
export const LM = {
  nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32
};
export const LEFT_SIDE = { sh: 11, el: 13, wr: 15, hip: 23, kn: 25, an: 27, heel: 29, toe: 31 };
export const RIGHT_SIDE = { sh: 12, el: 14, wr: 16, hip: 24, kn: 26, an: 28, heel: 30, toe: 32 };
/** The lead side is the one nearer the target: left for a right-hander, right for a left-hander. */
export const sidesOf = handed => handed === 'left' ? { lead: RIGHT_SIDE, trail: LEFT_SIDE } : { lead: LEFT_SIDE, trail: RIGHT_SIDE };

export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const median = arr => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
/** The middle value of fn over the frames around k (n = how many frames there are), so one badly tracked frame can't throw it off. */
export const medianNear = (n, k, reach, fn) => { const v = []; for (let j = Math.max(0, k - reach); j <= Math.min(n - 1, k + reach); j++) v.push(fn(j)); return median(v); };
export const deg = r => r * 180 / Math.PI;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function jointAngle(a, b, c) {
  const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
  const d = Math.hypot(...u) * Math.hypot(...v);
  return d ? deg(Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / d, -1, 1))) : 180;
}
/** Difference between two headings, the short way round (-180..180). */
export const turnBetween = (from, to) => ((to - from + 540) % 360 + 360) % 360 - 180;
