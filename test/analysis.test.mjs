// Run: node test/analysis.test.mjs
import assert from 'node:assert/strict';
import { analyzeFrames, compareSwings, ghostPose, findSwings, checkFraming, clipSpeedWarning, ENGINE_VERSION } from '../js/swing-analysis.js';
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
test('sway → main issue is sway', () => {
  const { a } = run({ faults: { sway: -90 } }); assert.equal(a.issues[0]?.id, 'sway'); assert.equal(metric(a, 'sway').status, 'bad');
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
  assert.equal(run({ lefty: true, faults: { sway: -90 } }).a.issues[0]?.id, 'sway');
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
  assert.equal(c.top[0]?.id, 'leadArm'); assert.equal(c.top[0]?.phase, 'top'); assert.match(c.top[0].text, /more bent/);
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
  const small = lm.map(l => [0.5 + (l[0] - 0.5) * 0.4, 0.5 + (l[1] - 0.5) * 0.4, l[2]]);
  assert.ok(checkFraming(small, 1000, 1000).tips.some(t => !t.ok && /closer/.test(t.text)));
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
test('slow-motion that starts at the top (downswing slowed 4x) is flagged', () => {
  const { a } = run({ back: 0.9, down: 1.2 }); assert.match(clipSpeedWarning(a) || '', /speed seems to change/);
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
