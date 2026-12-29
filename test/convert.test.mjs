// Tests for the desktop program (SwingLab.pyw): does an iPhone-style clip come back as one any browser can play?
// Needs Windows and the converter that set-up.ps1 puts in place.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..'), ffmpeg = path.join(root, 'converter', 'ffmpeg.exe');
if (!fs.existsSync(ffmpeg)) { console.log('  skipped: the converter is not on this computer'); process.exit(0); }

let passed = 0, failed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log('  ok', name); } catch (e) { failed++; console.log('  FAIL', name, '\n       ', e.message); } };

const port = 5178, address = `http://localhost:${port}`, folder = fs.mkdtempSync(path.join(os.tmpdir(), 'swinglab-test-'));
const program = spawn('python', [path.join(root, 'SwingLab.pyw'), '--no-window'], { env: { ...process.env, SWINGLAB_PORT: port }, stdio: 'ignore' });
const file = name => path.join(folder, name);
const run = (...args) => String(spawnSync(ffmpeg, ['-hide_banner', '-y', ...args]).stderr);
const pictures = name => Number(run('-i', file(name), '-map', '0:v', '-f', 'null', '-').match(/frame=\s*(\d+)(?!.*frame=)/s)[1]);
const convert = (body, origin = address) => fetch(address + '/convert', { method: 'POST', headers: { Origin: origin }, body });

try {
  for (let i = 0; i < 50 && !(await fetch(address).catch(() => null)); i++) await new Promise(r => setTimeout(r, 100));
  // The way an iPhone stores an upright HDR clip: 10-bit HEVC, lying on its side with a note to turn it, with sound.
  const hdr = ['-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc'];
  run('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=60:duration=1.5', '-f', 'lavfi', '-i', 'sine=duration=1.5', '-c:v', 'libx265', '-pix_fmt', 'yuv420p10le', ...hdr,
    '-x265-params', 'colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc', '-tag:v', 'hvc1', '-c:a', 'aac', file('side.mov'));
  run('-display_rotation', '-90', '-i', file('side.mov'), '-map', '0:v', '-map', '0:a', '-map', '0:a', '-c', 'copy', '-f', 'mp4', file('iphone.mov'));
  // Newer iPhones put a "spatial" sound track in as well, sometimes before the normal one. The converter can't read it: relabel the first track as one.
  const clip = fs.readFileSync(file('iphone.mov')); clip.write('apac', clip.indexOf('mp4a', clip.indexOf('stsd'))); clip.write('dapa', clip.indexOf('esds')); fs.writeFileSync(file('iphone.mov'), clip);

  await test('an iPhone clip comes back playable, upright, in normal colours, with its sound', async () => {
    assert.match(run('-i', file('iphone.mov')), /hevc.*arib-std-b67[\s\S]*rotation of -90[\s\S]*Audio: apple_apac[\s\S]*Audio: aac/); // the test clip is what it claims to be
    const r = await convert(fs.readFileSync(file('iphone.mov')));
    assert.equal(r.status, 200); fs.writeFileSync(file('copy.mp4'), Buffer.from(await r.arrayBuffer()));
    const about = run('-i', file('copy.mp4'));
    assert.match(about, /Video: h264.*yuv420p\(tv, bt709/); assert.match(about, /360x640/); assert.match(about, /Audio: aac/); assert.doesNotMatch(about, /rotation/);
  });
  await test('no picture is lost and the timing stays the same', () => {
    assert.equal(pictures('copy.mp4'), pictures('iphone.mov')); assert.equal(pictures('copy.mp4'), 90);
    assert.match(run('-i', file('copy.mp4')), /Duration: 00:00:01\.5/); assert.match(run('-i', file('copy.mp4')), / 60 fps/);
  });
  await test('something that is not a video is refused', async () => assert.equal((await convert('not a video')).status, 422));
  await test('other websites cannot use the converter', async () => assert.equal((await convert('x', 'https://example.com')).status, 403));
  await test('nothing is left behind', () => assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(n => /^swinglab-(?!test-)/.test(n)), []));
} finally { program.kill(); fs.rmSync(folder, { recursive: true, force: true }); }

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
