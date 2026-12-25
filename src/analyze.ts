import fs from 'node:fs';
import path from 'node:path';
import { exec, FFMPEG, probe, rgbFrames, audioEnvelope, extractFrame, type VideoMetadata } from './ff.js';
import { kmeans, toHex, meanLab, luma, type LabTuple, type PaletteSwatch, type RgbTuple } from './color.js';

export type MotionLabel = 'static' | 'subtle motion' | 'moving' | 'fast motion';

export interface DetectCutsOptions {
  threshold?: number;
  minShot?: number;
}

export interface OnsetsOptions {
  k?: number;
  gap?: number;
}

export interface ShotStats {
  palette: PaletteSwatch[];
  lab: LabTuple;
  motion: number;
  brightness: number;
}

export interface ShotSegment extends ShotStats {
  index: number;
  start: number;
  end: number;
  duration: number;
  frames: number;
  motionLabel: MotionLabel;
  keyframe?: string;
}

export interface AnalyzeOptions {
  outDir?: string;
  threshold?: number;
  sampleFps?: number;
}

export interface VideoAnalysis extends VideoMetadata {
  source: string;
  cuts: number[];
  shots: ShotSegment[];
  beats: number[];
  bpm: number | null;
  cutsOnBeat: number;
  generator: string;
}

/** Hard cuts via ffmpeg's scene score. Returns cut times in seconds (sorted, de-duplicated). */
export async function detectCuts(file: string, { threshold = 0.3, minShot = 0.25 }: DetectCutsOptions = {}): Promise<number[]> {
  const { stderr } = await exec(FFMPEG, ['-hide_banner', '-i', file, '-an', '-vf', `select='gt(scene,${threshold})',showinfo`, '-f', 'null', '-']);
  const times = [...stderr.matchAll(/pts_time:([0-9.]+)/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
  const out: number[] = [];
  for (const t of times) if (!out.length || t - out[out.length - 1] >= minShot) if (t >= minShot) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/** Onsets from an RMS envelope: local peaks above mean + k·std, at least `gap` seconds apart. */
export function onsets(env: readonly number[], hop: number, { k = 1.2, gap = 0.15 }: OnsetsOptions = {}): number[] {
  if (env.length < 3) return [];
  const flux = env.map((v, i) => Math.max(0, v - (env[i - 1] ?? v)));
  const m = flux.reduce((a, b) => a + b, 0) / flux.length;
  const sd = Math.sqrt(flux.reduce((a, b) => a + (b - m) ** 2, 0) / flux.length);
  const th = m + k * sd;
  const out: number[] = [];
  for (let i = 1; i < flux.length - 1; i++) {
    if (flux[i] > th && flux[i] >= flux[i - 1] && flux[i] >= flux[i + 1]) {
      const t = Math.round(i * hop * 1000) / 1000;
      if (!out.length || t - out[out.length - 1] >= gap) out.push(t);
    }
  }
  return out;
}

export function estimateBpm(beats: readonly number[]): number | null {
  if (beats.length < 4) return null;
  const iv = beats.slice(1).map((b, i) => b - beats[i]).filter((x) => x > 0.2 && x < 2).sort((a, b) => a - b);
  if (iv.length < 3) return null;
  const med = iv[Math.floor(iv.length / 2)];
  const spread = iv.filter((x) => Math.abs(x - med) / med < 0.15).length / iv.length;
  return spread >= 0.6 ? Math.round(60 / med) : null;
}

export function frameDiff(a: Uint8Array, b: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / (a.length * 255);
}

/** Per-shot statistics from low-res frames. */
export function shotStats(frames: readonly Uint8Array[], fps: number, start: number, end: number): ShotStats {
  const i0 = Math.max(0, Math.floor(start * fps));
  const i1 = Math.min(frames.length, Math.max(i0 + 1, Math.ceil(end * fps)));
  const fr = frames.slice(i0, i1);
  const pixels: RgbTuple[] = [];
  for (const f of fr) for (let i = 0; i < f.length; i += 3 * 4) pixels.push([f[i], f[i + 1], f[i + 2]]);
  const palette = kmeans(pixels, 5).sort((a, b) => b.weight - a.weight);
  let motion = 0;
  for (let i = 1; i < fr.length; i++) motion += frameDiff(fr[i - 1], fr[i]);
  motion = fr.length > 1 ? motion / (fr.length - 1) : 0;
  const brightness = fr.length ? fr.reduce((s, f) => s + luma(f), 0) / fr.length : 0;
  return {
    palette: palette.map((c) => ({ hex: toHex(c.center), weight: Math.round(c.weight * 1000) / 1000 })),
    lab: meanLab(fr),
    motion: Math.round(motion * 10000) / 10000,
    brightness: Math.round(brightness * 1000) / 1000,
  };
}

export function motionLabel(m: number): MotionLabel {
  return m < 0.005 ? 'static' : m < 0.02 ? 'subtle motion' : m < 0.06 ? 'moving' : 'fast motion';
}

/** Full analysis of a reference video. Writes analysis.json, REMAKE.md and shot keyframes to outDir. */
export async function analyze(file: string, { outDir, threshold = 0.3, sampleFps = 10 }: AnalyzeOptions = {}): Promise<VideoAnalysis> {
  const info = await probe(file);
  const cuts = await detectCuts(file, { threshold });
  const { frames } = await rgbFrames(file, { fps: sampleFps });
  const bounds = [0, ...cuts.filter((c) => c < info.duration - 0.1), info.duration];
  const shots: ShotSegment[] = [];
  if (outDir) fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = bounds[i], end = bounds[i + 1];
    const st = shotStats(frames, sampleFps, start, end);
    const shot: ShotSegment = {
      index: i + 1,
      start: Math.round(start * 1000) / 1000,
      end: Math.round(end * 1000) / 1000,
      duration: Math.round((end - start) * 1000) / 1000,
      frames: Math.max(1, Math.round((end - start) * info.fps)),
      ...st,
      motionLabel: motionLabel(st.motion),
    };
    if (outDir) {
      const rel = path.join('shots', `shot-${String(i + 1).padStart(2, '0')}.png`);
      await extractFrame(file, start + (end - start) / 2, path.join(outDir, rel));
      shot.keyframe = rel.split(path.sep).join('/');
    }
    shots.push(shot);
  }
  let beats: number[] = [];
  let bpm: number | null = null;
  if (info.hasAudio) {
    const { env, hop } = await audioEnvelope(file);
    beats = onsets(env, hop);
    bpm = estimateBpm(beats);
  }
  const result: VideoAnalysis = {
    source: path.basename(file), ...info, cuts, shots, beats, bpm,
    cutsOnBeat: beats.length ? cuts.filter((c) => beats.some((b) => Math.abs(b - c) <= 0.08)).length : 0,
    generator: 'remake-anything@0.1.0',
  };
  if (outDir) {
    fs.writeFileSync(path.join(outDir, 'analysis.json'), JSON.stringify(result, null, 2) + '\n');
    fs.writeFileSync(path.join(outDir, 'REMAKE.md'), brief(result));
  }
  return result;
}

export { analyze as analyzeVideo };

/** Human / agent readable shot list. */
export function brief(a: VideoAnalysis): string {
  const lines = [
    `# Remake brief: ${a.source}`, '',
    `${a.width}×${a.height} · ${a.fps} fps · ${a.duration.toFixed(2)}s · ${a.shots.length} shots${a.bpm ? ` · ~${a.bpm} BPM` : ''}${a.hasAudio ? '' : ' · no audio'}`, '',
    a.beats.length ? `${a.cutsOnBeat}/${a.cuts.length} cuts land on an audio beat. Beat times: ${a.beats.slice(0, 40).map((b) => b.toFixed(2)).join(', ')}${a.beats.length > 40 ? ' …' : ''}` : '', '',
    '| # | Time | Frames | Motion | Brightness | Palette | Keyframe |', '|---|---|---|---|---|---|---|',
    ...a.shots.map((s) => `| ${s.index} | ${s.start.toFixed(2)}–${s.end.toFixed(2)}s | ${s.frames} | ${s.motionLabel} | ${Math.round(s.brightness * 100)}% | ${s.palette.slice(0, 4).map((p) => `\`${p.hex}\``).join(' ')} | ${s.keyframe ? `![](${s.keyframe})` : ''} |`),
    '', '## How to use this brief', '',
    '- Recreate each shot as its own component with the same duration (frames column). Timing is what makes a video feel the same.',
    '- Match the palette and brightness first, then layout, then motion.',
    '- Use your own text, footage, logo and brand: copy the structure and rhythm, not someone else\'s content.',
    '- Render, then run `remake-anything score <reference> <your-render>` and fix the lowest-scoring shots first.', '',
  ];
  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n');
}
