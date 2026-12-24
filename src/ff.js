import { spawn } from 'node:child_process';

export const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
export const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

/** Run a binary, collect stdout as Buffer and stderr as string. Rejects on non-zero exit. */
export function exec(bin, args, { maxBuffer = 512e6 } = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn(bin, args, { windowsHide: true });
    const out = [];
    let size = 0;
    let err = '';
    c.stdout.on('data', (d) => { size += d.length; if (size <= maxBuffer) out.push(d); });
    c.stderr.on('data', (d) => { err += d; if (err.length > 4e6) err = err.slice(-2e6); });
    c.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? `${bin} not found. Install ffmpeg (https://ffmpeg.org/download.html) or set FFMPEG_PATH/FFPROBE_PATH.` : e.message)));
    c.on('close', (code) => {
      if (code !== 0) return reject(new Error(`${bin} ${args.slice(0, 6).join(' ')}… exited ${code}: ${err.split('\n').filter(Boolean).slice(-4).join(' | ')}`));
      resolve({ stdout: Buffer.concat(out), stderr: err });
    });
  });
}

export async function probe(file) {
  const { stdout } = await exec(FFPROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file]);
  const j = JSON.parse(stdout.toString('utf8'));
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  if (!v) throw new Error(`${file} has no video stream`);
  const [n, d] = String(v.avg_frame_rate || v.r_frame_rate || '30/1').split('/').map(Number);
  const fps = d ? n / d : n;
  const duration = Number(j.format.duration || v.duration);
  let width = v.width, height = v.height;
  const rot = Number(v.tags?.rotate || v.side_data_list?.find((x) => x.rotation !== undefined)?.rotation || 0);
  if (Math.abs(rot) === 90 || Math.abs(rot) === 270) [width, height] = [height, width];
  return { duration, fps: Math.round(fps * 1000) / 1000, width, height, hasAudio: Boolean(a), codec: v.codec_name };
}

/** Decode the whole video to small RGB frames: returns { w, h, fps, frames: Buffer[] }. */
export async function rgbFrames(file, { w = 64, h = 36, fps = 10 } = {}) {
  const { stdout } = await exec(FFMPEG, ['-v', 'error', '-i', file, '-vf', `fps=${fps},scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const size = w * h * 3;
  const frames = [];
  for (let i = 0; i + size <= stdout.length; i += size) frames.push(stdout.subarray(i, i + size));
  return { w, h, fps, frames };
}

/** Mono audio RMS envelope (one value per `hop` seconds), 0..1. */
export async function audioEnvelope(file, { rate = 8000, hop = 0.05 } = {}) {
  const { stdout } = await exec(FFMPEG, ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-']);
  const n = Math.floor(stdout.length / 2);
  const step = Math.max(1, Math.round(rate * hop));
  const env = [];
  for (let i = 0; i + step <= n; i += step) {
    let s = 0;
    for (let j = i; j < i + step; j++) { const v = stdout.readInt16LE(j * 2) / 32768; s += v * v; }
    env.push(Math.sqrt(s / step));
  }
  return { hop, env };
}

export async function extractFrame(file, t, out, { width = 640 } = {}) {
  await exec(FFMPEG, ['-v', 'error', '-y', '-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-2`, out]);
  return out;
}
