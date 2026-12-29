// Tests for the practice numbers (history.js) and the hands-free recorder's decisions (live-swing.js).
import assert from 'node:assert';
import fs from 'node:fs';
import { frequentFaults, practiceStreak, monthReport, focusFault, faultResults } from '../js/history.js';
import { createSwingWatcher, createFramingGuide } from '../js/live-swing.js';
import { checkFraming } from '../js/swing-analysis.js';
import { PRO, proSwing, analyzePro } from './real-swing.mjs';

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok', name); } catch (e) { failed++; console.log('  FAIL', name, '\n       ', e.message); } };

const at = (y, m, d, h = 12) => new Date(y, m, d, h).getTime();
let n = 0;
const swing = (created, score, faults = [], club = '7 Iron', checks = ['a', 'b', 'c']) => ({ id: 's' + n++, created, club, analysis: { score, view: 'dtl',
  issues: faults.map(f => ({ id: 'fault-' + f, title: 'Fault ' + f, metric: f, severity: 2, p: 1 })), metrics: checks.map(id => ({ id, status: faults.includes(id) ? 'bad' : 'good', score: faults.includes(id) ? 20 : 100 })) } });

console.log('Progress numbers');
test('faults are ranked by how often they show up, counting only swings whose camera angle could show them', () => {
  const f = frequentFaults([swing(1, 5, ['a']), swing(2, 5, ['a', 'b']), swing(3, 5, [], '7 Iron', ['b'])]);
  assert.equal(f[0].id, 'fault-a'); assert.equal(f[0].seen, 2); assert.equal(f[0].of, 2); assert.equal(f[0].share, 1); assert.equal(f[1].share, 1 / 3);
});
test('streak counts days in a row up to today, and today can still be empty', () => {
  const now = at(2026, 11, 27, 20), days = [27, 26, 25, 23].map(d => swing(at(2026, 11, d), 7));
  assert.equal(practiceStreak(days, now), 3); assert.equal(practiceStreak(days.slice(1), now), 2); assert.equal(practiceStreak([days[3]], now), 0); assert.equal(practiceStreak([], now), 0);
});
test('streak survives the clock change (a 25-hour day and a 23-hour day)', () => {
  assert.equal(practiceStreak([31, 32, 33].map(d => swing(at(2026, 9, d, 8), 7)), at(2026, 10, 2, 9)), 3); assert.equal(practiceStreak([7, 8, 9].map(d => swing(at(2026, 2, d, 8), 7)), at(2026, 2, 9, 9)), 3);
});
test('monthly report: average, change since last month, best and worst, days, clubs, most improved', () => {
  const nov = [1, 2, 3, 4].map(d => swing(at(2026, 10, d), 6, ['a'])), dec = [swing(at(2026, 11, 3), 8, ['b']), swing(at(2026, 11, 3), 9, [], 'Driver'), swing(at(2026, 11, 9), 7, ['b', 'c'])];
  const r = monthReport([...nov, ...dec], 2026, 11);
  assert.equal(r.swings, 3); assert.equal(r.daysPracticed, 2); assert.equal(r.score, 8); assert.equal(r.before, 6); assert.equal(r.days[3], 8.5); assert.equal(r.best.analysis.score, 9); assert.equal(r.worst.analysis.score, 7);
  assert.equal(r.irons, 7.5); assert.equal(r.driver, 9); assert.equal(r.common.id, 'fault-b'); assert.deepEqual([r.improved.id, r.improved.from, r.improved.to], ['fault-a', 1, 0]);
});
test('a month with nothing in it, and January looking back to December', () => {
  const r = monthReport([swing(at(2026, 11, 30), 6)], 2027, 0); assert.equal(r.swings, 0); assert.equal(r.score, null); assert.equal(r.before, 6); assert.equal(r.best, null); assert.equal(r.common, null); assert.equal(r.improved, null);
});
test('focus: this week first; the last ten swings when this week is thin', () => {
  const now = at(2026, 11, 27), old = Array.from({ length: 12 }, (_, i) => swing(at(2026, 9, 1 + i), 5, ['a'])), week = [24, 25, 26].map(d => swing(at(2026, 11, d), 5, ['b']));
  assert.equal(focusFault([...old, ...week], now).faults[0].id, 'fault-b'); const thin = focusFault([...old, week[0]], now); assert.equal(thin.recent.length, 10); assert.equal(thin.faults[0].id, 'fault-a');
  assert.equal(faultResults(week, 'b').length, 3); assert.equal(faultResults(week, 'z').length, 0);
});

console.log('Hands-free recording, fed the real pro swings at real speed');
/** Plays a pro swing to the watcher in real time (the clip is ~8x slow), with quiet time before and after. */
function watch(name, lefty, fps, { before = 2, after = 2, middle } = {}) {
  const s = proSwing(name, { lefty }), a = analyzePro(s), slow = (a.phases.impact - a.phases.top) / 0.25, t0 = s.frames[0].t, states = [], next = createSwingWatcher();
  const end = (s.frames[s.frames.length - 1].t - t0) / slow, impact = before + (a.phases.impact - t0) / slow;
  for (let t = 0; t < before + end + after; t += 1 / fps) {
    const v = t0 + Math.min(end, Math.max(0, t - before)) * slow, f = s.frames.reduce((b, x) => Math.abs(x.t - v) < Math.abs(b.t - v) ? x : b);
    states.push({ t, state: next(t, middle ? middle(t, f.lm) : f.lm, s.W, s.H) });
  }
  return { states, impact, swingStart: before + (a.phases.address - t0) / slow, first: x => (states.find(q => q.state === x) || {}).t, count: x => states.filter(q => q.state === x).length };
}
for (const fps of [30, 12, 7]) test(`${fps} looks a second: recording is on before the swing starts, and stops once after the finish`, () => {
  for (const name of PRO) for (const lefty of [false, true]) { const w = watch(name, lefty, fps), who = `${name} ${lefty ? 'left' : 'right'}`;
    assert.ok(w.first('ready') <= w.swingStart + 0.05, `${who}: ready at ${w.first('ready')}, swing starts ${w.swingStart}`); assert.equal(w.count('done'), 1, `${who}: done ${w.count('done')} times`);
    const late = w.first('done') - w.impact; assert.ok(late > 0.3 && late < 3.5, `${who}: stopped ${late.toFixed(2)} s after impact`); }
});
for (const fps of [30, 12, 7]) test(`${fps} looks a second: a practice half swing (up and back down to the ball) is not recorded as a swing`, () => {
  for (const name of PRO) for (const lefty of [false, true]) {
    const s = proSwing(name, { lefty }), a = analyzePro(s), slow = (a.phases.impact - a.phases.top) / 0.25, next = createSwingWatcher(), seen = new Set();
    const back = (a.phases.top - a.phases.address) / slow, start = s.frames.find(f => f.t >= a.phases.address);
    for (let t = 0; t < 9; t += 1 / fps) {
      const k = t < 2 ? 0 : t < 2 + back ? t - 2 : Math.max(0, back - (t - 2 - back)), v = a.phases.address + k * slow; // up at swing speed, then down again just as fast
      const f = k ? s.frames.reduce((b, x) => Math.abs(x.t - v) < Math.abs(b.t - v) ? x : b) : start; seen.add(next(t, f.lm, s.W, s.H));
    }
    assert.ok(!seen.has('done'), `${name} ${lefty ? 'left' : 'right'}: counted as a swing`); assert.ok(seen.has('swinging'));
  }
});
for (const fps of [30, 7]) test(`${fps} looks a second: a golfer who keeps waggling the club is still recorded in time`, () => {
  for (const name of PRO) for (const lefty of [false, true]) {
    const s = proSwing(name, { lefty }), size = Math.hypot((s.frames[0].lm[11][0] - s.frames[0].lm[23][0]) * s.W, (s.frames[0].lm[11][1] - s.frames[0].lm[23][1]) * s.H); // about one torso, in pixels
    const waggle = (t, lm) => t > 2 ? lm : lm.map((p, i) => i === 15 || i === 16 ? [p[0] + 0.17 * size / s.W * Math.sin(2 * Math.PI * 1.2 * t), p[1], p[2]] : p), w = watch(name, lefty, fps, { middle: waggle });
    assert.ok(w.first('ready') <= w.swingStart, `${name}: ready at ${w.first('ready')}, swing starts ${w.swingStart}`); assert.equal(w.count('done'), 1);
  }
});
test('which way to move is said from where the golfer stands', () => {
  const say = (name, lefty, dx, turnedAway) => { const s = proSwing(name, { lefty }), lm = s.frames[0].lm.map(p => [p[0] + dx, ...p.slice(1)]); if (turnedAway) for (const [l, r] of [[11, 12], [23, 24]]) [lm[l], lm[r]] = [lm[r], lm[l]];
    const cx = (lm[23][0] + lm[24][0]) / 2, tip = checkFraming(lm.map(p => [p[0] + (dx > 0 ? 0.85 : 0.15) - cx, ...p.slice(1)]), s.W, s.H).tips.find(t => /^Move (left|right|forward|back)$/.test(t.big) && !t.ok); return tip.big; };
  for (const lefty of [false, true]) { // facing the phone, the left edge of the picture is on the golfer's right
    assert.equal(say('iron_fo', lefty, -0.1), 'Move left'); assert.equal(say('iron_fo', lefty, 0.1), 'Move right'); assert.equal(say('iron_fo', lefty, -0.1, true), 'Move right');
  }
  assert.equal(say('iron_dtl', false, -0.1), 'Move forward'); assert.equal(say('iron_dtl', false, 0.1), 'Move back'); // from behind, a right-hander faces the right of the picture
  assert.equal(say('iron_dtl', true, -0.1), 'Move back'); assert.equal(say('iron_dtl', true, 0.1), 'Move forward');
  for (const name of PRO) for (const lefty of [false, true]) { // turned to the target after the swing: never a guess at the wrong way
    const s = proSwing(name, { lefty }), end = s.frames[s.frames.length - 1].lm, cx = (end[23][0] + end[24][0]) / 2;
    for (const at of [0.15, 0.85]) { const tip = checkFraming(end.map(p => [p[0] + at - cx, ...p.slice(1)]), s.W, s.H).tips.find(t => /^Move (over|left|right|forward|back)$/.test(t.big) && !t.ok); assert.equal(tip.big, 'Move over', `${name} at ${at}`); }
  }
});
test('framing advice: says what is wrong, leaves time to move, says "in frame" once, then keeps quiet', () => {
  const feet = { say: 'feet' }, side = { say: 'side' };
  const check = (tips, wanted, every = 0.1) => { const next = createFramingGuide(), said = []; for (let t = 0; t < 20; t += every) { const { news } = next(t, tips(t)); if (news) said.push([t, news.say || news]); }
    assert.deepEqual(said.map(x => x[1]), wanted.map(x => x[1])); said.forEach(([t], k) => assert.ok(Math.abs(t - wanted[k][0]) < 0.35, `${wanted[k][1]} said at ${t.toFixed(1)} s, wanted ${wanted[k][0]}`)); };
  check(() => null, [[0.7, 'framed']]);
  check(t => t < 9 ? feet : null, [[0.7, 'feet'], [6.8, 'feet'], [9.7, 'framed']]);
  check(t => t < 2 ? feet : t < 5 ? side : null, [[0.7, 'feet'], [3.7, 'side'], [5.7, 'framed']]);
  check(t => Math.round(t * 10) % 5 === 2 ? feet : null, [[0.7, 'framed']]); // one bad look in five is nothing to mention
  for (const every of [0.45, 0.6, 0.8]) check(t => t < 4 ? feet : null, [[0.9, 'feet'], [5, 'framed']].map(([t, x]) => [Math.ceil((x === 'feet' ? 0.7 : 4.7) / every) * every, x]), every); // slow phones
});
test('someone standing at address who never swings is not recorded as a swing', () => {
  const s = proSwing('iron_fo'), next = createSwingWatcher(); let last; for (let t = 0; t < 12; t += 0.1) last = next(t, s.frames[0].lm, s.W, s.H); assert.equal(last, 'ready');
});
test('walking off after setting up cancels, and an empty picture says so', () => {
  const s = proSwing('iron_fo'), next = createSwingWatcher(), f = s.frames[0].lm; for (let t = 0; t < 2; t += 0.1) next(t, f, s.W, s.H);
  const apart = f.map((p, i) => i === 15 ? [p[0] + 0.25, p[1] - 0.05, 1] : p); let st; for (let t = 2; t < 4.2; t += 0.1) st = next(t, apart, s.W, s.H); assert.equal(st, 'waiting');
  for (let t = 4.2; t < 6; t += 0.1) st = next(t, null, s.W, s.H); assert.equal(st, 'empty');
});
test('losing the body for a moment mid-swing does not lose the swing', () => {
  const w = watch('iron_dtl', true, 12); const hidden = watch('iron_dtl', true, 12, { middle: (t, lm) => t > w.impact - 0.15 && t < w.impact + 0.1 ? null : lm }); assert.equal(hidden.count('done'), 1);
});

console.log('Offline copy');
test('every script of the app is saved for offline use', () => {
  const root = new URL('../', import.meta.url), saved = fs.readFileSync(new URL('sw.js', root), 'utf8');
  for (const f of fs.readdirSync(new URL('js/', root))) assert.ok(saved.includes(`'./js/${f}'`), `${f} is missing from sw.js`);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
