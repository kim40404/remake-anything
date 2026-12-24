import { execFileSync } from 'node:child_process';
export function makeVideo(out, segs, { w = 640, h = 360, fps = 30, audio = true, boxSpeed = 120 } = {}) {
  const inputs = [], parts = [];
  segs.forEach((s, i) => {
    inputs.push('-f', 'lavfi', '-i', `color=c=${s.color}:s=${w}x${h}:d=${s.d}:r=${fps}`);
    inputs.push('-f', 'lavfi', '-i', `color=c=${s.box || 'white'}:s=80x80:d=${s.d}:r=${fps}`);
    parts.push(`[${i * 2}:v][${i * 2 + 1}:v]overlay=x='40+t*${s.speed ?? boxSpeed}':y=${s.y ?? 140}:shortest=1[v${i}]`);
  });
  let graph = parts.join(';') + ';' + segs.map((_, i) => `[v${i}]`).join('') + `concat=n=${segs.length}:v=1:a=0[v]`;
  const args = ['-v', 'error', '-y', ...inputs];
  if (audio) {
    const total = segs.reduce((a, s) => a + s.d, 0);
    let t = 0; const hits = [];
    for (const s of segs) { hits.push(t); t += s.d; }
    args.push('-f', 'lavfi', '-i', `sine=f=440:d=${total}:sample_rate=22050`);
    const ai = segs.length * 2;
    graph += `;[${ai}:a]volume='if(${hits.map((x) => `between(t,${x},${x + 0.15})`).join('+')},1,0.05)':eval=frame[a]`;
    args.push('-filter_complex', graph, '-map', '[v]', '-map', '[a]', '-c:a', 'aac');
  } else args.push('-filter_complex', graph, '-map', '[v]');
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', out);
  execFileSync('ffmpeg', args);
  return out;
}
