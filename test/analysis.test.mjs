// Run: node test/analysis.test.mjs
import assert from 'node:assert/strict';
import { analyzeFrames, compareSwings, ghostPose, quickLooks, findSwings, closerLooks, checkFraming, clipSpeedWarning, ENGINE_VERSION, matchTime, handPath } from '../js/swing-analysis.js';
import { turnBetween } from '../js/geometry.js';
import { makeSwing } from './synth.mjs';

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (e) { fail++; console.log('  FAIL', name, '\n       ', e.message); }
}
const run = (opts, view = 'auto') => { const s = makeSwing(opts); return { s, a: analyzeFrames(s.frames, s.W, s.H, view) }; };
const metric = (a, id) => a.metrics.find(m => m.id === id);
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got.toFixed(3)}, want ${want} ±${tol}`);

console.log('Face-on');
test('clean swing: positions found at the right times', () => {
  const { s, a } = run({});
  assert.equal(a.error, undefined, a.error);
  near(a.phases.top, s.truth.top, 0.05, 'top');
  near(a.phases.impact, s.truth.impact, 0.04, 'impact');
  near(a.phases.address, s.truth.address, 0.12, 'address');
  assert.ok(a.phases.takeaway > a.phases.address && a.phases.takeaway < a.phases.top, 'takeaway between address and top');
  assert.ok(a.phases.downswing > a.phases.top && a.phases.downswing < a.phases.impact, 'downswing between top and impact');
  assert.ok(a.phases.finish > a.phases.impact, 'finish after impact');
});
test('clean swing: detected as face-on', () => assert.equal(run({}).a.view, 'faceon'));
test('clean swing: tempo about 3:1 and graded good', () => {
  const m = metric(run({}).a, 'tempo'); near(m.value, 3, 0.45, 'tempo'); assert.equal(m.status, 'good');
});
test('clean swing: no issues flagged', () => {
  const { a } = run({}); assert.deepEqual(a.issues.map(i => i.id), [], JSON.stringify(a.metrics.map(m => [m.id, m.display, m.status])));
});
test('quick backswing → tempo issue', () => {
  const { a } = run({ back: 0.5, down: 0.3 }); assert.equal(a.issues[0]?.id, 'tempoQuick');
});
const SWAY = { sway: -90, headTop: -70 }; // hips and head slide back together
test('sway → main issue is sway', () => {
  const { a } = run({ faults: SWAY }); assert.equal(a.issues[0]?.id, 'sway'); assert.equal(metric(a, 'sway').status, 'bad');
});
test('hanging back → hangBack flagged', () => {
  const { a } = run({ faults: { hipImpact: -15 } }); assert.ok(a.issues.some(i => i.id === 'hangBack'), a.issues.map(i => i.id).join());
});
test('hip slide → slide flagged', () => {
  const { a } = run({ faults: { hipImpact: 100 } }); assert.ok(a.issues.some(i => i.id === 'slide'), a.issues.map(i => i.id).join());
});
test('head ahead at impact → headAhead flagged', () => {
  const { a } = run({ faults: { headImpact: 40 } }); assert.ok(a.issues.some(i => i.id === 'headAhead'));
});
test('bent lead arm at top → bentLeadArm flagged', () => {
  const { a } = run({ faults: { leadBendTop: 95 } });
  assert.ok(a.issues.some(i => i.id === 'bentLeadArm'), `lead arm ${metric(a, 'leadArmTop').display}`);
});
test('chicken wing → flagged', () => {
  const { a } = run({ faults: { wing: 75 } });
  assert.ok(a.issues.some(i => i.id === 'chickenWing'), `through ${metric(a, 'leadArmThrough')?.display}`);
});
test('left-handed golfer: clean swing still clean, sway still caught', () => {
  assert.deepEqual(run({ lefty: true }).a.issues.map(i => i.id), []);
  assert.equal(run({ lefty: true, faults: SWAY }).a.issues[0]?.id, 'sway');
});
test('30 fps video still finds positions', () => {
  const { s, a } = run({ fps: 30 }); near(a.phases.impact, s.truth.impact, 0.05, 'impact'); near(a.phases.top, s.truth.top, 0.07, 'top');
});
test('noisy tracking (±5px) still clean', () => {
  const { a } = run({ noise: 5, seed: 7 }); assert.deepEqual(a.issues.filter(i => i.severity === 2).map(i => i.id), []);
});

console.log('Down the line');
test('clean swing: detected as down-the-line, positions found', () => {
  const { s, a } = run({ view: 'dtl' });
  assert.equal(a.view, 'dtl');
  near(a.phases.top, s.truth.top, 0.05, 'top'); near(a.phases.impact, s.truth.impact, 0.04, 'impact');
});
test('clean swing: no issues', () => {
  const { a } = run({ view: 'dtl' }); assert.deepEqual(a.issues.map(i => i.id), [], JSON.stringify(a.metrics.map(m => [m.id, m.display, m.status])));
});
test('early extension → main issue', () => {
  const { a } = run({ view: 'dtl', faults: { earlyExt: 45 } }); assert.equal(a.issues[0]?.id, 'earlyExt');
});
test('standing up → posture flagged', () => {
  const { a } = run({ view: 'dtl', faults: { standUp: 45 } });
  assert.ok(a.issues.some(i => i.id === 'standUp'), JSON.stringify(a.metrics.map(m => [m.id, m.display])));
});
test('left-handed DTL: early extension still caught', () => {
  const { a } = run({ view: 'dtl', lefty: true, faults: { earlyExt: 45 } }); assert.equal(a.issues[0]?.id, 'earlyExt');
});

console.log('Edge cases');
test('arms dropped fast after the finish are not mistaken for the downswing', () => {
  for (const view of ['faceon', 'dtl']) {
    const { s, a } = run({ view, dropArms: true });
    assert.equal(a.error, undefined, a.error);
    near(a.phases.impact, s.truth.impact, 0.04, `${view} impact`); near(a.phases.top, s.truth.top, 0.05, `${view} top`);
  }
});
test('two swings in one clip → analyzes one full swing', () => {
  const a1 = makeSwing({ dropArms: true }), a2 = makeSwing({ seed: 3 });
  const off = a1.frames[a1.frames.length - 1].t + 1 / 60;
  const frames = [...a1.frames, ...a2.frames.map(f => ({ t: f.t + off, lm: f.lm }))];
  const a = analyzeFrames(frames, 1000, 1000);
  assert.equal(a.error, undefined, a.error);
  const ok = [a1.truth.impact, a2.truth.impact + off].some(t => Math.abs(a.phases.impact - t) < 0.05);
  assert.ok(ok, `impact ${a.phases.impact}`);
  assert.ok(a.phases.top < a.phases.impact && a.phases.address < a.phases.top);
});
test('no full swing (hands stay low) → clear error', () => {
  const s = makeSwing({}); for (const f of s.frames) { f.lm[15][1] = Math.max(f.lm[15][1], 0.6); f.lm[16][1] = Math.max(f.lm[16][1], 0.6); }
  const a = analyzeFrames(s.frames, s.W, s.H); assert.ok(a.error, 'expected an error');
});
test('hands lost by the tracker (stuck at chest height) → clear error instead of wrong numbers', () => {
  const s = makeSwing({ view: 'dtl' }); const r = (k => () => (k = (k * 9301 + 49297) % 233280) / 233280)(5);
  for (const f of s.frames) for (const w of [15, 16]) f.lm[w] = [0.55 + r() * 0.05, 0.33 + r() * 0.06, 0.4];
  const a = analyzeFrames(s.frames, s.W, s.H); assert.ok(a.error, `expected an error, got ${JSON.stringify(a.phases)}`);
});
test('hands that stay a little high at the strike, and are farthest out just before it → the swing is still read', () => {
  const s = makeSwing({ view: 'dtl' }), { impact } = s.truth;
  for (const f of s.frames) for (const w of [15, 16]) {
    f.lm[w][1] -= 0.21 * Math.min(1, Math.max(0, 0.4 - Math.abs(f.t - impact)) / 0.15);
    if (Math.abs(f.t - impact + 0.1) < 0.02) f.lm[w][0] += 0.06;
  }
  const a = analyzeFrames(s.frames, s.W, s.H); assert.equal(a.error, undefined, a.error); near(a.phases.impact, impact, 0.06, 'impact');
});
test('one wrist hidden (low confidence, wrong spot) → uses the visible wrist', () => {
  const s = makeSwing({}); for (const f of s.frames) f.lm[15] = [0.5, 0.3, 0.05];
  const a = analyzeFrames(s.frames, s.W, s.H); assert.equal(a.error, undefined, a.error);
  near(a.phases.impact, s.truth.impact, 0.04, 'impact'); near(a.phases.top, s.truth.top, 0.05, 'top');
});
test('too few frames → clear error', () => {
  const s = makeSwing({}); assert.ok(analyzeFrames(s.frames.slice(0, 5), s.W, s.H).error);
});
test('view override recomputes measurements for that view', () => {
  const { a } = run({}, 'dtl'); assert.equal(a.view, 'dtl'); assert.ok(metric(a, 'earlyExt'));
});

test('bending down to tee up a ball before setting up does not fool the address', () => {
  const s = makeSwing({}); const f0 = s.frames[0];
  // 1.5 s of hands much lower (teeing up), then 1 s standing at address, then the swing
  const tee = []; for (let k = 0; k < 45; k++) tee.push({ t: k / 30, lm: f0.lm.map((l, j) => [l[0], l[1] + ([15, 16, 13, 14, 0, 11, 12].includes(j) ? 0.12 : 0), l[2]]) });
  for (let k = 0; k < 30; k++) tee.push({ t: 1.5 + k / 30, lm: f0.lm });
  const frames = [...tee, ...s.frames.map(f => ({ t: f.t + 2.5, lm: f.lm }))];
  const a = analyzeFrames(frames, s.W, s.H);
  assert.ok(a.phases.address >= 2.3, `address at ${a.phases.address}`);
  assert.deepEqual(a.issues.map(i => i.id), []);
});

console.log('Handedness');
test('right-handed detected in both views', () => { assert.equal(run({}).a.handed, 'right'); assert.equal(run({ view: 'dtl' }).a.handed, 'right'); });
test('left-handed detected in both views', () => { assert.equal(run({ lefty: true }).a.handed, 'left'); assert.equal(run({ view: 'dtl', lefty: true }).a.handed, 'left'); });

console.log('Setup check');
test('clean setups are all green (both views, both hands)', () => {
  for (const o of [{}, { lefty: true }, { view: 'dtl' }, { view: 'dtl', lefty: true }]) {
    const { a } = run(o); const bad = a.metrics.filter(m => m.group === 'setup' && m.status !== 'good');
    assert.deepEqual(bad.map(m => `${m.id}=${m.display}`), [], JSON.stringify(o));
  }
});
test('narrow stance flagged; same stance is fine for a wedge', () => {
  const s = makeSwing({ faults: { stance: -45 } });
  const a = analyzeFrames(s.frames, s.W, s.H, 'auto', { club: 'Driver' });
  assert.ok(a.issues.some(i => i.id === 'stanceNarrow'), JSON.stringify(a.metrics.find(m => m.id === 'stance')));
  const w = analyzeFrames(s.frames, s.W, s.H, 'auto', { club: 'SW' });
  assert.equal(w.metrics.find(m => m.id === 'stance').status, 'good');
});
test('very wide stance flagged', () => { const { a } = run({ faults: { stance: 90 } }); assert.ok(a.issues.some(i => i.id === 'stanceWide')); });
test('leaning toward target at address flagged (lefty too)', () => {
  // setupTilt shifts shoulders toward screen-left = trail side for a righty; negative = toward target
  assert.ok(run({ faults: { setupTilt: -40 } }).a.issues.some(i => i.id === 'tiltToward'));
  assert.ok(run({ lefty: true, faults: { setupTilt: -40 } }).a.issues.some(i => i.id === 'tiltToward'));
});
test('too upright / too bent over flagged (DTL)', () => {
  assert.ok(run({ view: 'dtl', faults: { bendExtra: -95 } }).a.issues.some(i => i.id === 'tooUpright'));
  assert.ok(run({ view: 'dtl', faults: { bendExtra: 160 } }).a.issues.some(i => i.id === 'tooBent'));
});
test('locked knees flagged (DTL)', () => { assert.ok(run({ view: 'dtl', faults: { kneeOut: -45 } }).a.issues.some(i => i.id === 'kneesStraight')); });
test('every measurement carries a target range and unit (for progress charts)', () => {
  for (const m of [...run({}).a.metrics, ...run({ view: 'dtl' }).a.metrics]) assert.ok(m.unit && (m.lo != null || m.hi != null), m.id);
});

console.log('Model swing comparison');
const full = o => { const s = makeSwing(o); return { ...analyzeFrames(s.frames, s.W, s.H), frames: s.frames, W: s.W, H: s.H }; };
test('same swing vs itself → no differences', () => {
  const a = full({}), c = compareSwings(a, a); assert.equal(c.top.length, 0); assert.equal(c.mirrored, false); assert.ok(c.sameView);
});
test('lefty vs righty model with the same swing → mirrored, no differences', () => {
  const c = compareSwings(full({ lefty: true }), full({})); assert.equal(c.mirrored, true);
  assert.deepEqual(c.top.map(x => x.text), []);
});
test('bent lead arm at the top shows up as the top difference', () => {
  const c = compareSwings(full({ faults: { leadBendTop: 95 } }), full({}));
  assert.equal(c.top[0]?.id, 'leadArm'); assert.ok(['backswing', 'top'].includes(c.top[0]?.phase), c.top[0]?.phase); assert.match(c.top[0].text, /more bent/);
});
test('standing up (DTL) shows up as less forward bend than the model', () => {
  const c = compareSwings(full({ view: 'dtl', faults: { standUp: 45 } }), full({ view: 'dtl' }));
  assert.ok(c.top.some(x => x.id === 'bend' && /upright/.test(x.text)), JSON.stringify(c.top));
});
test('metric table pairs your numbers with the model\'s', () => {
  const c = compareSwings(full({ faults: { sway: -90 } }), full({})); const m = c.metrics.find(x => x.id === 'sway');
  assert.equal(m.status, 'bad'); assert.equal(m.modelStatus, 'good');
});
test('ghost: model hips land on your hips at address, even mirrored and at a different size/position', () => {
  const you = full({ lefty: true });
  const s = makeSwing({}); // model: shift + shrink the righty model in the frame
  const frames = s.frames.map(f => ({ t: f.t + 0.4, lm: f.lm.map(l => [0.2 + l[0] * 0.6, 0.1 + l[1] * 0.6, l[2]]) }));
  const model = { ...analyzeFrames(frames, s.W, s.H), frames, W: s.W, H: s.H };
  const g = ghostPose(you, model, you.phases.address);
  const ua = you.frames.find(f => Math.abs(f.t - you.phases.address) < 0.01);
  near((g[23][0] + g[24][0]) / 2, (ua.lm[23][0] + ua.lm[24][0]) / 2, 0.01, 'hip x');
  near((g[23][1] + g[24][1]) / 2, (ua.lm[23][1] + ua.lm[24][1]) / 2, 0.01, 'hip y');
  // At your top, the ghost's hands are high (the model's top, timed to yours)
  const gt = ghostPose(you, model, you.phases.top); assert.ok(gt[15][1] < 0.3, `ghost hands y ${gt[15][1]}`);
});

console.log('Camera helper');
test('well-framed golfer passes; view detected', () => {
  const s = makeSwing({}); const f = checkFraming(s.frames[0].lm, s.W, s.H);
  assert.equal(f.ok, true, JSON.stringify(f.tips)); assert.equal(f.view, 'faceon');
  const d = makeSwing({ view: 'dtl' }); assert.equal(checkFraming(d.frames[0].lm, d.W, d.H).view, 'dtl');
});
test('feet cut off / no room above head / too small / nobody', () => {
  const lm = makeSwing({}).frames[0].lm;
  const shift = dy => lm.map(l => [l[0], l[1] + dy, l[2]]);
  assert.match(checkFraming(shift(0.12), 1000, 1000).tips.find(t => !t.ok).text, /Feet/);
  assert.ok(checkFraming(shift(-0.25), 1000, 1000).tips.some(t => !t.ok && /above your head/.test(t.text)));
  const shrunk = k => lm.map(l => [0.5 + (l[0] - 0.5) * k, 0.5 + (l[1] - 0.5) * k, l[2]]);
  assert.equal(checkFraming(shrunk(0.4), 1000, 1000).ok, true); assert.ok(checkFraming(shrunk(0.2), 1000, 1000).tips.some(t => !t.ok && /closer/.test(t.text)));
  assert.equal(checkFraming(null).ok, false);
});

console.log('Range session');
test('finds each swing in a long recording with pauses', () => {
  const swings = [makeSwing({ dropArms: true, seed: 1 }), makeSwing({ dropArms: true, seed: 2, back: 1.0 }), makeSwing({ dropArms: true, seed: 3 })];
  let off = 0; const frames = [], impacts = [];
  for (const s of swings) {
    // idle between swings: stand at address for 3s
    for (let k = 0; k < 90; k++) frames.push({ t: off + k / 30, lm: s.frames[0].lm });
    off += 3;
    for (const f of s.frames.filter((f, i) => i % 2 === 0)) frames.push({ t: off + f.t, lm: f.lm }); // coarse ~30 fps
    impacts.push(off + s.truth.impact); off += s.frames[s.frames.length - 1].t + 0.1;
  }
  const segs = findSwings(frames, 1000, 1000);
  assert.equal(segs.length, 3, JSON.stringify(segs));
  segs.forEach((g, k) => { assert.ok(g.start < impacts[k] && g.end > impacts[k], `swing ${k + 1} not inside its segment`); });
  for (let k = 1; k < segs.length; k++) assert.ok(segs[k].start >= segs[k - 1].end, 'segments overlap');
});
test('range session at a slow 8 fps live sampling still finds the swings', () => {
  const s = makeSwing({ dropArms: true }); const frames = [];
  for (let k = 0; k < 3; k++) for (const f of s.frames) if (Math.round(f.t * 60) % 7 === 0) frames.push({ t: k * 5 + f.t, lm: f.lm });
  assert.equal(findSwings(frames, 1000, 1000).length, 3);
});

console.log('Pro clip speed');
test('normal clip: no speed warning; analysis stamped with engine version', () => {
  const { a } = run({}); assert.equal(clipSpeedWarning(a), null); assert.equal(a.engine, ENGINE_VERSION);
});
test('slow-motion that starts at the top (downswing slowed 4x, or 8x as iPhones do) is still read, and flagged', () => {
  for (const down of [1.2, 2.4]) {
    const { s, a } = run({ back: 0.9, down }); assert.equal(a.error, undefined, a.error); near(a.phases.impact, s.truth.impact, 0.35, 'impact');
    assert.match(clipSpeedWarning(a) || '', /speed seems to change/);
  }
});
test('uniform slow motion (everything 4x slower) is not flagged', () => {
  const { a } = run({ back: 3.6, down: 1.2 }); assert.equal(clipSpeedWarning(a), null);
});

test('a 4x slow-motion swing (all of it) finds the same positions, scaled', () => {
  const { a } = run({ back: 3.6, down: 1.2 }); assert.ok(!a.error, a.error);
  near(a.phases.top, 0.6 + 3.6, 0.1, 'top'); near(a.phases.impact, 0.6 + 4.8, 0.35, 'impact'); // 4x the real-time tolerance
});
test('swing finder cuts a slow-motion pro clip shown twice', () => {
  const s = makeSwing({ back: 3.6, down: 1.2, dropArms: true }); const end = s.frames[s.frames.length - 1].t + 0.5;
  const frames = []; for (const k of [0, 1]) for (const f of s.frames) if (Math.round(f.t * 60) % 9 === 0) frames.push({ t: k * end + f.t, lm: f.lm });
  const segs = findSwings(frames, 1000, 1000); assert.equal(segs.length, 2, JSON.stringify(segs));
  near(segs[0].impact, 5.4, 0.2, 'impact 1'); near(segs[1].impact, end + 5.4, 0.2, 'impact 2');
});

console.log('Real tour-pro swings (slow motion, about 8x slower than life)');
const { PRO, proSwing, otherSide, analyzePro, withFault } = await import('./real-swing.mjs');
const { FAULTS, MISSES, missCauses, sided } = await import('../js/faults.js');
const { CHECKS } = await import('../js/checks.js');
const { FAULT_SHAPES, faultPicture } = await import('../js/figures.js');
const HANDS = [['right-handed', false], ['left-handed', true]];
for (const name of PRO) for (const [hand, lefty] of HANDS) test(`${name}, ${hand}: start, top and strike match what the eye sees`, () => {
  const s = proSwing(name, { lefty }), a = analyzePro(s); assert.equal(a.error, undefined, a.error);
  // 0.25 s in this clip is 0.03 s in real life. (The driver's top is the loosest: the hands hang there for over a second.)
  near(a.phases.impact, s.truth.impact, 0.2, 'impact'); near(a.phases.top, s.truth.top, 0.55, 'top'); near(a.phases.address, s.truth.address, 0.4, 'address');
  const ids = ['address', 'takeaway', 'backswing', 'top', 'downswing', 'impact', 'through', 'finish'];
  for (let k = 1; k < ids.length; k++) assert.ok(a.phases[ids[k]] > a.phases[ids[k - 1]], `${ids[k - 1]} before ${ids[k]}`);
});
test('the pro scores 9.5+ from both sides and both camera angles, with nothing flagged as needing work', () => {
  for (const name of PRO) for (const [hand, lefty] of HANDS) { const a = analyzePro(proSwing(name, { lefty }));
    assert.ok(a.score >= 9.5, `${name} ${hand}: ${a.score}`); assert.deepEqual(a.issues.filter(i => i.severity === 2).map(i => i.id), [], `${name} ${hand}`); }
});
test('the pro still reads clean when thinned to an ordinary 27 frames a second', () => {
  for (const name of PRO) for (const [hand, lefty] of HANDS) for (const from of [0, 1, 2]) { const s = proSwing(name, { lefty, every: 3, from }), a = analyzePro(s);
    assert.equal(a.error, undefined, `${name} ${hand}: ${a.error}`); near(a.phases.impact, s.truth.impact, 0.45, `${name} impact`); assert.ok(a.score >= 9, `${name} ${hand} from ${from}: ${a.score} ${a.issues.map(i => i.id)}`); }
});
test('no fault makes the app mistake which hand the golfer plays, whichever side the camera is on', () => {
  for (const [id, shape] of Object.entries(FAULT_SHAPES)) for (const name of PRO.filter(n => (shape[0] === 'dtl') === n.endsWith('dtl'))) for (const [hand, lefty] of HANDS) {
    const s = withFault(proSwing(name, { lefty }), shape);
    assert.equal(analyzePro(s).handed, lefty ? 'left' : 'right', `${id}, ${name} ${hand}`); assert.equal(analyzePro(otherSide(s)).handed, lefty ? 'right' : 'left', `${id}, ${name} ${hand}, other side`);
  }
});
test('picking the wrong camera angle by hand does not change which hand the golfer plays', () => {
  for (const name of PRO) for (const [hand, lefty] of HANDS) for (const view of ['faceon', 'dtl']) { const s = proSwing(name, { lefty }); assert.equal(analyzeFrames(s.frames, s.W, s.H, view).handed, lefty ? 'left' : 'right', `${name} ${hand} as ${view}`); }
});
test('a camera angle that clearly does not match the video is pointed out; the right one, or none picked, is not', () => {
  for (const name of PRO) for (const [hand, lefty] of HANDS) { const s = proSwing(name, { lefty }), right = name.endsWith('dtl') ? 'dtl' : 'faceon', wrong = right === 'dtl' ? 'faceon' : 'dtl';
    assert.deepEqual([wrong, right, 'auto'].map(view => analyzeFrames(s.frames, s.W, s.H, view).otherView), [right, '', ''], `${name} ${hand}`); }
});
test('compare: the same swing filmed left-handed or at an ordinary frame rate shows no differences, but a real fault does', () => {
  const full = s => ({ ...s, ...analyzePro(s) }), texts = (a, b) => compareSwings(full(a), full(b)).top.map(d => d.text);
  for (const name of PRO) for (const [hand, lefty] of HANDS) for (const [every, from] of [[1, 0], [3, 0], [3, 1], [3, 2]]) assert.deepEqual(texts(proSwing(name, { lefty, every, from }), proSwing(name)), [], `${name} ${hand} 1/${every}`);
  for (const [name, fault, want] of [['iron_fo', 'bentLeadArm', /left arm is \d+° more bent/], ['iron_dtl', 'earlyExt', /forward bend is \d+° more upright/], ['iron_fo', 'reverseSpine', /tilt .* more toward the target/]]) assert.match(texts(withFault(proSwing(name), FAULT_SHAPES[fault]), proSwing(name)).join(' '), want, fault);
});
/** A range session of real swings at real speed: stand over the ball, swing, hold the finish, then walk off or set up again. look(t) = the body at that moment. */
function rangeSession(names, lefty, walkOff) {
  const shots = []; let at = 1, size;
  for (const name of names) {
    const s = proSwing(name, { lefty }), a = analyzePro(s), slow = (a.phases.impact - a.phases.top) / 0.25, first = s.frames.find(f => f.t >= a.phases.address); size = s;
    const from = at + 2, end = from + (a.phases.finish - first.t) / slow + 2;
    shots.push({ at, from, end, impact: from + (a.phases.impact - first.t) / slow, finish: a.phases.finish, slow, first, frames: s.frames }); at = end + 1.2;
  }
  const last = f => f.frames.reduce((b, x) => Math.abs(x.t - f.finish) < Math.abs(b.t - f.finish) ? x : b);
  const look = t => {
    const k = shots.findIndex(s => t >= s.at && t <= s.end);
    if (k >= 0) { const s = shots[k], v = s.first.t + Math.max(0, t - s.from) * s.slow; return v >= s.finish ? last(s) : t <= s.from ? s.first : s.frames.reduce((b, x) => Math.abs(x.t - v) < Math.abs(b.t - v) ? x : b); }
    const next = shots.findIndex(s => t < s.at); if (walkOff || next < 1) return null;
    const a = last(shots[next - 1]), b = shots[next].first, q = (t - shots[next - 1].end) / 1.2; // lower the club and set up to the next ball
    return { lm: a.lm.map((p, i) => p.map((c, j) => c + (b.lm[i][j] - c) * q)) };
  };
  return { shots, look, W: size.W, H: size.H, length: at };
}
for (const walkOff of [false, true]) test(`range session of real swings at real speed, ${walkOff ? 'walking off between balls' : 'ball after ball'}: every swing is found, whatever moment the looks start on`, () => {
  for (const [hand, lefty] of HANDS) for (const names of [['iron_dtl', 'drv_dtl', 'iron_dtl'], ['iron_fo', 'drv_fo', 'iron_fo']]) for (const shift of [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12]) {
    const r = rangeSession(names, lefty, walkOff), frames = [], see = t => { const f = r.look(t); if (f) frames.push({ t, lm: f.lm }); };
    for (let t = shift; t < r.length; t += 0.14) see(t);
    const quick = frames.length; closerLooks(frames, r.W, r.H).forEach(see);
    const found = findSwings(frames, r.W, r.H), what = `${hand} ${names[0]} shift ${shift}`;
    assert.equal(found.length, 3, `${what}: found ${found.length}`); assert.ok(frames.length < quick * 2.2, `${what}: ${quick} looks grew to ${frames.length}`);
    found.forEach((g, k) => {
      const s = r.shots[k], cut = []; near(g.impact, s.impact, 0.08, `${what} impact ${k + 1}`); assert.ok(g.start < s.from && g.end > s.impact + 0.3, `${what}: swing ${k + 1} cut too tight`);
      if (shift) return; // the full breakdown of each cut-out swing, at 60 pictures a second
      for (let t = g.start; t < g.end; t += 1 / 60) { const f = r.look(t); if (f) cut.push({ ...f, t }); }
      const a = analyzeFrames(cut, r.W, r.H, 'auto'); assert.equal(a.error, undefined, `${what} swing ${k + 1}: ${a.error}`); near(a.phases.impact, s.impact, 0.04, `${what} breakdown ${k + 1} impact`);
      assert.ok(a.score >= 9, `${what} swing ${k + 1}: ${a.score} ${a.issues.map(i => i.id)}`);
    });
  }
});
test('one swing at real speed in a long phone video: the strike is found, not the walk back to the phone', () => {
  for (const [hand, lefty] of HANDS) for (const name of ['iron_dtl', 'drv_dtl', 'iron_fo', 'drv_fo']) for (const shift of [0, 0.02, 0.04, 0.06, 0.08, 0.13, 0.21, 0.3]) {
    // 30 seconds over the ball, the swing, the club comes down, and then the hands go up to the phone.
    const r = rangeSession([name, name], lefty, false), [s, next] = r.shots, up = r.look(s.impact - 0.25).lm, lead = 30 - s.from, length = next.from + lead + 2;
    const look = t => t - lead < next.from ? r.look(Math.max(s.from, t - lead)).lm : next.first.lm.map((p, i) => p.map((c, j) => c + (up[i][j] - c) * Math.min(1, t - lead - next.from)));
    const see = t => ({ t, lm: look(t) }), quick = quickLooks(shift, length).map(see), closer = closerLooks(quick, r.W, r.H).map(see);
    const a = analyzeFrames([...quick, ...closer], r.W, r.H), what = `${hand} ${name} shift ${shift}`;
    assert.equal(a.error, undefined, `${what}: ${a.error}`); near(a.phases.impact, s.impact + lead, 0.12, `${what} impact`);
  }
});
test('a clip that starts mid-takeaway says so and leaves tempo out', () => {
  const a = analyzePro(proSwing('drv_fo')); assert.equal(metric(a, 'tempo'), undefined); assert.equal(a.rhythm.ratio, null); assert.ok(a.warnings.some(w => /already moving/.test(w)));
});
test('rhythm: parts add up and slow motion is recognised', () => {
  const r = analyzePro(proSwing('iron_fo')).rhythm; near((r.back + r.pause) / r.down, r.ratio, 0.01, 'ratio'); assert.ok(r.slow >= 6 && r.slow <= 10, `slow ${r.slow}`); assert.equal(run({}).a.rhythm.slow, 1);
});
test('shoulder and hip turn at the top are about 100° and 45° for the pro', () => {
  for (const name of ['iron_dtl', 'drv_dtl']) for (const [, lefty] of HANDS) { const a = analyzePro(proSwing(name, { lefty })); near(metric(a, 'shoulderTurn').value, 100, 15, 'shoulders'); near(metric(a, 'hipTurn').value, 44, 12, 'hips'); }
});
/** The tracker loses a shoulder between two moments: the shoulder line goes narrow and seems to have turned only this many degrees. */
const loseShoulder = (s, from, to, seems = 40, width = 0.6) => { const first = analyzePro(s).phases.address, start = s.frames.find(f => f.t >= first).turn[0];
  return { ...s, frames: s.frames.map(f => { if (f.t < from || f.t > to) return f; const lm = f.lm.map(p => [...p]), middle = (lm[11][0] + lm[12][0]) / 2;
    for (const k of [11, 12]) lm[k][0] = middle + (lm[k][0] - middle) * width; return { ...f, lm, turn: [start + Math.sign(turnBetween(start, f.turn[0])) * seems, f.turn[1]] }; }) }; };
test('a shoulder lost just as the downswing starts does not shorten the turn', () => {
  for (const name of ['iron_dtl', 'drv_dtl']) for (const [hand, lefty] of HANDS) { const s = proSwing(name, { lefty }), { top, impact } = analyzePro(s).phases, a = analyzePro(loseShoulder(s, top - 0.02, impact));
    near(metric(a, 'shoulderTurn').value, 100, 15, `${name} ${hand}`); assert.ok(!a.issues.some(i => i.id === 'shortTurn')); }
});
test('a shoulder lost all through the top: the turn is not graded, no fault is made up, and the report says why', () => {
  for (const name of ['iron_dtl', 'drv_dtl']) for (const [hand, lefty] of HANDS) { const s = proSwing(name, { lefty }), { takeaway, impact } = analyzePro(s).phases;
    for (const [seems, width] of [[40, 0.6], [12, 0.45]]) { const a = analyzePro(loseShoulder(s, takeaway, impact, seems, width)), what = `${name} ${hand}, seems ${seems}°`;
      assert.equal(metric(a, 'shoulderTurn'), undefined, what); assert.equal(metric(a, 'hipTurn'), undefined, what); assert.ok(a.warnings.some(w => /turn aren’t graded/.test(w)), what); } }
  for (const name of PRO) assert.ok(!analyzePro(proSwing(name)).warnings.some(w => /turn aren’t graded/.test(w)), name);
});
test('hips that seem to stay put under a full shoulder turn are a bad reading, not a fault', () => {
  for (const [hand, lefty] of HANDS) { const s = proSwing('drv_dtl', { lefty }), a = analyzePro({ ...s, frames: s.frames.map(f => ({ ...f, turn: [f.turn[0], s.frames[0].turn[1]] })) });
    assert.ok(metric(a, 'shoulderTurn').value > 85, hand); assert.equal(metric(a, 'hipTurn'), undefined, hand); assert.ok(!a.issues.some(i => i.id === 'hipsLocked'), hand); }
});

console.log('Left-handers are analyzed as filmed');
test('a left-handed swing is read as left-handed, never flipped, and the video points are left untouched', () => {
  for (const name of PRO) { const s = proSwing(name, { lefty: true }), before = JSON.stringify(s.frames), a = analyzePro(s);
    assert.equal(a.handed, 'left', name); assert.equal(JSON.stringify(s.frames), before, 'the tracked points were changed'); }
});
test('the same swing gets the same grades left-handed and right-handed', () => {
  for (const name of PRO) { const r = analyzePro(proSwing(name)), l = analyzePro(proSwing(name, { lefty: true }));
    assert.deepEqual(l.metrics.map(m => m.id), r.metrics.map(m => m.id)); near(l.score, r.score, 0.5, `${name} score`); }
});
test('a report is written for the golfer: a lefty reads "right arm" where a righty reads "left arm"', () => {
  const faulty = lefty => analyzePro(withFault(proSwing('iron_fo', { lefty }), FAULT_SHAPES.bentAtImpact));
  assert.equal(faulty(false).issues.find(i => i.id === 'bentAtImpact').title, 'Left arm bent at impact'); assert.equal(faulty(true).issues.find(i => i.id === 'bentAtImpact').title, 'Right arm bent at impact');
  assert.doesNotMatch(JSON.stringify([faulty(true).issues, faulty(true).metrics]), /\b(lead|trail)\b/i);
});
test('a lefty filmed by a camera that mirrors the video: same numbers, and still written for a lefty', () => {
  const s = proSwing('iron_fo'), plainRun = analyzePro(s), m = analyzeFrames(s.frames, s.W, s.H, 'auto', { club: s.club, mirrored: true });
  assert.equal(m.handed, 'left'); assert.equal(m.seenAs, 'right'); assert.deepEqual(m.metrics.map(x => x.value), plainRun.metrics.map(x => x.value)); assert.match(m.metrics.find(x => x.id === 'leadArmTop').label, /Right arm/);
});
test('words follow the golfer: the lead arm is the left arm for a righty and the right arm for a lefty', () => {
  assert.equal(sided('Lead arm bent, trail knee out', 'right'), 'Left arm bent, right knee out'); assert.equal(sided('Lead arm bent, trail knee out', 'left'), 'Right arm bent, left knee out');
});

console.log('Filmed from the other side: the target side, or behind the golfer\'s back');
const values = a => a.metrics.map(m => [m.id, +m.value.toFixed(6)]), flagged = a => a.issues.map(i => i.id);
test('the hand is still read right (also at an ordinary frame rate), and the same swing gets the same numbers', () => {
  for (const name of PRO) for (const [hand, lefty] of HANDS) for (const [every, from] of [[1, 0], [3, 0], [3, 1], [3, 2]]) {
    const s = proSwing(name, { lefty, every, from }), usual = analyzePro(s), other = analyzePro(otherSide(s)), what = `${name} ${hand} 1/${every}+${from}`;
    assert.equal(other.handed, lefty ? 'right' : 'left', what);
    assert.deepEqual(values(other), values(usual).filter(([id]) => id !== 'heelUp' || name.endsWith('fo')), what); // from the target side the front foot hides the back heel
  }
});
test('a lefty filmed from there is not marked down for folding the left arm or coming up on the left foot, and a really bent right arm is caught', () => {
  for (const name of PRO) { const a = analyzePro(otherSide(proSwing(name))); assert.equal(a.handed, 'left'); assert.deepEqual(flagged(a).filter(id => ['bentLeadArm', 'flatFoot'].includes(id)), [], name);
    const bent = analyzePro(otherSide(withFault(proSwing(name), FAULT_SHAPES.bentLeadArm))).issues.find(i => i.id === 'bentLeadArm'); assert.equal(bent && bent.title, 'Bent right arm at the top', name); }
});
test('compare and the ghost go by the way the swing moves on the screen', () => {
  const full = s => ({ ...s, ...analyzePro(s) });
  for (const name of PRO) { const pro = full(proSwing(name)), lefty = full(otherSide(proSwing(name))), righty = full(otherSide(proSwing(name, { lefty: true })));
    assert.equal(compareSwings(lefty, pro).mirrored, false, name); assert.equal(compareSwings(righty, pro).mirrored, true, name);
    for (const you of [lefty, righty]) assert.deepEqual(compareSwings(you, pro).top.map(d => d.text), [], name);
    const t = lefty.phases.top, ghost = ghostPose(lefty, pro, t), body = lefty.frames.find(f => f.t === t).lm;
    for (const k of [15, 16]) near(ghost[k][0], (body[15][0] + body[16][0]) / 2, 0.05, `${name} ghost hands`); }
});

console.log('Back heel and picking the hand');
test('moving or zooming the phone during the swing does not make the back foot look flat, and a foot that is flat is still caught', () => {
  const moving = (s, up, zoom) => { const { address, finish } = analyzePro(s).phases; return { ...s, frames: s.frames.map(f => {
    const k = Math.max(0, Math.min(1, (f.t - address) / (finish - address))), z = 1 + (zoom - 1) * k; return { ...f, lm: f.lm.map(p => [0.5 + (p[0] - 0.5) * z, 0.5 + (p[1] - 0.5) * z + up * k, p[2]]) }; }) }; };
  for (const name of PRO) for (const [hand, lefty] of HANDS) for (const [up, zoom] of [[0, 1], [0.08, 1], [-0.08, 1], [0, 1.15]]) { const s = proSwing(name, { lefty }), what = `${name} ${hand} moved ${up}, zoom ${zoom}`;
    assert.ok(!flagged(analyzePro(moving(s, up, zoom))).includes('flatFoot'), what);
    // from behind, the front foot is half hidden, so there a flat foot is only sure to be caught when the phone is still
    if (name.endsWith('fo') || (!up && zoom === 1)) assert.ok(flagged(analyzePro(moving(withFault(s, FAULT_SHAPES.flatFoot), up, zoom))).includes('flatFoot'), `${what}, flat`); }
});
test('picking the hand: if the body clearly shows the other one (a mirrored video), only the words change; if it shows neither, you decide', () => {
  const grade = (s, opts) => analyzeFrames(s.frames, s.W, s.H, 'auto', { club: s.club, ...opts });
  for (const name of PRO) { const s = proSwing(name), a = grade(s, { hand: 'left' }); assert.equal(a.handed, 'left'); assert.equal(a.seenAs, 'right'); assert.deepEqual(values(a), values(grade(s, {})));
    assert.match(a.metrics.find(m => m.id === 'leadArmTop').label, /Right arm/);
    const blurry = { ...s, frames: s.frames.map((f, i) => { const o = otherSide(s).frames; return { ...f, lm: f.lm.map((p, k) => p.map((c, j) => (c + o[i].lm[k][j]) / 2)) }; }) }; // left and right can't be told apart
    for (const hand of ['left', 'right']) { const b = grade(blurry, { hand }); assert.equal(b.handed, hand, name); assert.equal(b.seenAs, hand, name); }
    assert.equal(grade(blurry, { hand: 'left', mirrored: true }).seenAs, 'right', name); }
});

console.log('Every fault picture: the same fault added to the real pro swing is caught (both hands)');
const DRIVER_FAULTS = new Set(['reverseSpine', 'sway', 'headAhead', 'noSideBend', 'hipsLocked', 'hipsOverturn', 'tiltToward']);
for (const [fault, shape] of Object.entries(FAULT_SHAPES)) test(fault, () => {
  const name = (DRIVER_FAULTS.has(fault) ? 'drv_' : 'iron_') + (shape[0] === 'faceon' ? 'fo' : 'dtl');
  for (const [hand, lefty] of HANDS) {
    const a = analyzePro(withFault(proSwing(name, { lefty }), shape)); assert.equal(a.error, undefined, a.error);
    assert.ok(a.issues.some(i => i.id === fault), `${hand}: ${a.metrics.filter(m => CHECKS[m.id].low === fault || CHECKS[m.id].high === fault).map(m => `${m.id} ${m.display} (${m.status})`)} — flagged: ${a.issues.map(i => i.id)}`);
    assert.ok(a.score < 10, `${hand}: score ${a.score}`);
  }
});
test('every fault except tempo has a picture, and a left-hander gets a left-handed one', () => {
  for (const f of Object.keys(FAULTS)) { const p = faultPicture(f, 'left'); assert.equal(!!p, !/^tempo/.test(f), f); if (p) { assert.match(p.bad, /scale\(-1,1\)/); assert.doesNotMatch(faultPicture(f, 'right').bad, /scale/); } }
});

console.log('Matching two videos');
test('synced compare: every position of a fast swing lines up with the same position of a slow-motion one', () => {
  const you = run({}).a, pro = analyzePro(proSwing('iron_fo')); for (const p of Object.keys(you.phases)) near(matchTime(you, pro, you.phases[p]), pro.phases[p], 0.001, p);
});
test('hand path covers the swing in three parts, in order, inside the picture', () => {
  const s = proSwing('iron_dtl', { lefty: true }), path = handPath({ ...analyzePro(s), ...s }); assert.deepEqual([...new Set(path.map(p => p[2]))], [0, 1, 2]); assert.ok(path.every(p => p[0] > 0 && p[0] < 1 && p[1] > 0 && p[1] < 1));
});

console.log('Score and Shot Fix');
test('every check points to coaching text, and every bad shot to real faults', () => {
  for (const [id, c] of Object.entries(CHECKS)) for (const f of [c.low, c.high].filter(Boolean)) assert.ok(FAULTS[f], `${id} → ${f}`);
  const reachable = new Set(Object.values(CHECKS).flatMap(c => [c.low, c.high]));
  for (const f of Object.keys(FAULTS)) assert.ok(reachable.has(f), `${f} is never flagged`);
  for (const [m, x] of Object.entries(MISSES)) for (const f of Object.keys(x.causes)) assert.ok(FAULTS[f], `${m} → ${f}`);
});
test('the score is 10 minus what each check cost, and a worse fault costs more', () => {
  const { a } = run({ view: 'dtl', faults: { earlyExt: 45 } }), cost = a.metrics.reduce((s, m) => s + m.cost, 0); near(a.score, 10 - cost, 0.06, 'score');
  assert.ok(run({ view: 'dtl', faults: { earlyExt: 20 } }).a.score > a.score); assert.equal(metric(a, 'tempo').cost, 0);
});
test('Shot Fix: shares add up, the biggest cause comes first, unrelated faults are left out', () => {
  const bad = analyzePro(withFault(proSwing('iron_dtl'), FAULT_SHAPES.overTheTop)), c = missCauses('slice', [bad, bad, bad]);
  assert.equal(c[0].fault, 'overTheTop'); assert.equal(c[0].seen, 3); near(c.reduce((s, x) => s + x.share, 0), 100, 2, 'total'); assert.deepEqual(missCauses('slice', [run({}).a]), []);
  // One swing from behind and five from the front: the front ones can't show the hand path, so they must not water it down.
  const front = analyzePro(withFault(proSwing('iron_fo'), FAULT_SHAPES.chickenWing)), mixed = missCauses('slice', [bad, front, front, front, front, front]);
  assert.equal(mixed[0].fault, 'overTheTop'); assert.equal(mixed[0].of, 1); assert.equal(mixed.find(x => x.fault === 'chickenWing').of, 5);
});

console.log('Backup');
const { packBackup, unpackBackup } = await import('../js/backup.js');
await (async () => {
  const v1 = new Blob(['video-one-bytes'], { type: 'video/mp4' }), v2 = new Blob(['session-video-bytes-longer'], { type: 'video/webm' });
  const swings = [{ id: 'a', title: 'Swing A', blob: v1, analysis: { x: 1 } }, { id: 'b', title: 'Range #1', sessionId: 's1', clip: { start: 1, end: 3 } }];
  const out = await unpackBackup(packBackup(swings, [{ id: 's1', created: 5, blob: v2 }]));
  test('backup round-trips swings, sessions and video bytes', async () => {});
  try {
    assert.equal(out.swings.length, 2); assert.equal(out.sessions.length, 1);
    assert.equal(await out.swings[0].blob.text(), 'video-one-bytes'); assert.equal(out.swings[0].blob.type, 'video/mp4');
    assert.equal(out.swings[1].blob, undefined); assert.deepEqual(out.swings[1].clip, { start: 1, end: 3 });
    assert.equal(await out.sessions[0].blob.text(), 'session-video-bytes-longer'); assert.deepEqual(out.swings[0].analysis, { x: 1 });
    console.log('  ok   backup contents verified');
  } catch (e) { fail++; console.log('  FAIL backup contents', e.message); }
  try { await unpackBackup(new Blob(['not a backup at all'])); fail++; console.log('  FAIL accepted a non-backup'); }
  catch (e) { assert.match(e.message, /isn't a SwingLab backup/); console.log('  ok   rejects other files'); }
})();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
