// Browser-only test helper: draws synthetic swings (from synth.mjs) as a simple cartoon golfer and records a real
// video file, so the full pipeline (video → body tracking → engine → report) can be tested without filming anyone.
export async function makeVideo(swings, name = 'test.webm', idle = 0) {
  const S = 720, c = document.createElement('canvas'); c.width = S; c.height = S;
  const x = c.getContext('2d'), P = l => [l[0] * S, l[1] * S];
  const limb = (a, b, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); };
  const draw = lm => {
    const g = x.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, '#9cc7e8'); g.addColorStop(.45, '#cfe3f0'); g.addColorStop(.46, '#5f8f4e'); g.addColorStop(1, '#3e6b33');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    const p = lm.map(P);
    limb(p[24], p[26], 34, '#2b3350'); limb(p[26], p[28], 30, '#2b3350'); limb(p[23], p[25], 34, '#2b3350'); limb(p[25], p[27], 30, '#2b3350');
    limb(p[28], [p[28][0] - 14, p[28][1] + 10], 20, '#eee'); limb(p[27], [p[27][0] + 14, p[27][1] + 10], 20, '#eee');
    x.fillStyle = '#c0392b'; x.beginPath(); x.moveTo(p[11][0] + 10, p[11][1] - 6); x.lineTo(p[12][0] - 10, p[12][1] - 6);
    x.lineTo(p[24][0] - 8, p[24][1] + 8); x.lineTo(p[23][0] + 8, p[23][1] + 8); x.closePath(); x.fill();
    const sm = [(p[11][0] + p[12][0]) / 2, (p[11][1] + p[12][1]) / 2]; limb(sm, p[0], 22, '#e0ac8a');
    x.fillStyle = '#e0ac8a'; x.beginPath(); x.ellipse(p[0][0], p[0][1] - 8, 26, 32, 0, 0, 7); x.fill();
    x.fillStyle = '#3b2a20'; x.beginPath(); x.ellipse(p[0][0], p[0][1] - 26, 27, 16, 0, Math.PI, 0); x.fill();
    x.fillStyle = '#222'; x.beginPath(); x.arc(p[0][0] - 9, p[0][1] - 10, 3, 0, 7); x.arc(p[0][0] + 9, p[0][1] - 10, 3, 0, 7); x.fill();
    limb(p[12], p[14], 22, '#c0392b'); limb(p[14], p[16], 18, '#e0ac8a'); limb(p[11], p[13], 22, '#c0392b'); limb(p[13], p[15], 18, '#e0ac8a');
    x.fillStyle = '#e0ac8a'; x.beginPath(); x.arc(...p[15], 11, 0, 7); x.arc(...p[16], 11, 0, 7); x.fill();
  };
  const tl = []; let off = 0;
  for (const sw of swings) { tl.push({ t0: off, sw }); off += idle + sw.frames[sw.frames.length - 1].t + 0.1; }
  draw(swings[0].frames[0].lm);
  const mr = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: 6e6 });
  const ch = []; mr.ondataavailable = e => ch.push(e.data);
  mr.start(); const t0 = performance.now();
  await new Promise(res => {
    const iv = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      const seg = [...tl].reverse().find(s => t >= s.t0) || tl[0];
      const lt = t - seg.t0 - idle, fr = seg.sw.frames;
      const k = lt < 0 ? 0 : Math.min(fr.length - 1, Math.round(lt * (fr.length - 1) / fr[fr.length - 1].t));
      draw(fr[k].lm);
      if (t > off + 0.2) { clearInterval(iv); mr.onstop = res; mr.stop(); }
    }, 16);
  });
  return new File(ch, name, { type: 'video/webm', lastModified: Date.now() });
}
