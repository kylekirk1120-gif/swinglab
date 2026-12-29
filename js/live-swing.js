// Hands-free recording: watches the golfer through the live camera, says when to record and when to speak up about the framing.
// Pure logic (no camera, no page), so it can be tested with real tracked swings.
import { LM, mid, dist } from './geometry.js';

/**
 * Feed it live body points; it returns the state after each one:
 * 'empty'   nobody in the picture
 * 'waiting' somebody is there but not set up to the ball
 * 'ready'   set up and still: recording should be running
 * 'swinging' the hands went up
 * 'done'    the swing is over (reported once, then it starts again at 'waiting')
 */
export function createSwingWatcher() {
  let state = 'empty', recent = [], stillSince = null, lostSince = null, upAt = null, cameDown = false, wentThrough = false;
  const start = to => { state = to; stillSince = lostSince = upAt = null; cameDown = wentThrough = false; return state; };

  /** Farthest the 'hands' or the 'hip' moved during the last `seconds`, in torso lengths (Infinity = not watching that long yet). */
  const movedIn = (t, seconds, part) => {
    if (!recent.length || t - recent[0].t < seconds * 0.9) return Infinity;
    const now = recent[recent.length - 1];
    return Math.max(...recent.filter(r => t - r.t <= seconds).map(r => dist(r[part], now[part]))) / now.L;
  };

  /** t in seconds; lm = [[x, y, visibility] × 33] or null; W, H = picture size. */
  return function next(t, lm, W, H) {
    if (state === 'done') start('waiting');
    if (!lm) {
      lostSince ??= t;
      if (state !== 'swinging' && t - lostSince > 1) { recent = []; return start('empty'); }
      return state === 'swinging' && t - upAt > 4 ? (state = 'done') : state;
    }
    lostSince = null;
    const p = lm.map(q => [q[0] * W, q[1] * H]), hip = mid(p[LM.lHip], p[LM.rHip]), chest = mid(p[LM.lSh], p[LM.rSh]);
    const wl = (lm[LM.lWr][2] ?? 1) ** 4 + 1e-6, wr = (lm[LM.rWr][2] ?? 1) ** 4 + 1e-6;
    const hands = [0, 1].map(k => (p[LM.lWr][k] * wl + p[LM.rWr][k] * wr) / (wl + wr)), L = dist(hip, chest) || 1;
    recent.push({ t, hands, hip, L }); while (t - recent[0].t > 1.5) recent.shift();
    const height = (hip[1] - hands[1]) / L, gripping = dist(p[LM.lWr], p[LM.rWr]) < 0.6 * L, down = height < 0.3 && gripping;

    if (state === 'empty') start('waiting');
    // Feet planted is what counts: plenty of golfers keep the club waggling until they swing.
    if (state === 'waiting') return down && movedIn(t, 0.6, 'hip') < 0.12 && movedIn(t, 0.6, 'hands') < 0.4 ? start('ready') : state;
    if (state === 'ready') {
      if (height > 0.5) { start('swinging'); upAt = t; return state; }
      if (down) { stillSince = null; return state; }
      stillSince ??= t; // hands apart or lifted: a waggle, or walking away?
      return t - stillSince > 1.5 ? start('waiting') : state;
    }
    // swinging: over once the hands have come down through the ball and gone still again. The strike can fall between
    // two looks, so standing still for longer than anyone pauses at the top counts too, and 4 seconds is the limit.
    const since = t - upAt, still = Math.max(movedIn(t, 0.4, 'hip'), movedIn(t, 0.4, 'hands')) < 0.15;
    if (since > 0.4 && height < 0.3) cameDown = true;
    if (cameDown && height > 0.5) wentThrough = true;
    if (!(still && since > (cameDown ? 1 : 2)) && since <= 4) return state;
    return down && !wentThrough ? start('ready') : (state = 'done'); // back over the ball with no follow-through: a practice half swing, keep waiting
  };
}

/**
 * Decides when to tell the golfer about the framing. Feed it each look: t in seconds, and what is wrong (a tip with a `say`, or null when all is well).
 * Returns { problem: what has been wrong most of the time just now (or null), news: what to pass on right now: a tip, 'framed', or null }.
 * After 'framed' it stays quiet, so it doesn't nag while the golfer moves around between swings.
 */
export function createFramingGuide() {
  let looks = [], told = null, toldAt = -Infinity, framed = false;
  return function next(t, tip) {
    looks.push({ t, tip }); while (t - looks[0].t > 1.4) looks.shift(); // long enough for a slow phone that manages one or two looks a second
    const count = new Map(); for (const l of looks) { const key = l.tip ? l.tip.say : ''; count.set(key, (count.get(key) || 0) + 1); }
    const most = [...count].sort((a, b) => b[1] - a[1])[0][0], problem = most ? looks.filter(l => l.tip && l.tip.say === most).pop().tip : null;
    // Leave time to move between two tips; good news doesn't have to wait that long.
    const pause = !problem ? 1 : problem.say === told ? 6 : 3;
    if (framed || t - looks[0].t < 0.7 || t - toldAt < pause) return { problem, news: null };
    told = most; toldAt = t; framed = !problem;
    return { problem, news: problem || 'framed' };
  };
}
