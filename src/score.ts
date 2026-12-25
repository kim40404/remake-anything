import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exec, FFMPEG, probe, rgbFrames, audioEnvelope, extractFrame, type VideoMetadata } from './ff.js';
import { detectCuts, frameDiff, type VideoAnalysis } from './analyze.js';
import { meanLab, deltaE, toHex, kmeans, type RgbTuple } from './color.js';

export interface ComponentScores {
  visual: number;
  color: number;
  cuts: number;
  motion: number;
  audio: number | null;
  duration: number;
}

export interface ComponentWeights {
  visual: number;
  color: number;
  cuts: number;
  motion: number;
  audio?: number;
  duration: number;
}

export interface SsimOptions {
  fps?: number;
  w?: number;
  h?: number;
}

export interface CutF1Result {
  f1: number;
  matched: number;
  missing: number[];
  extra: number[];
}

export interface CutComparison extends CutF1Result {
  reference: number[];
  candidate: number[];
}

export interface ShotScore {
  index: number;
  start: number;
  end: number;
  visual: number;
  color: number;
  deltaE: number;
  motion: number;
  refMotion: number;
  candMotion: number;
  refPalette: string[];
  candPalette: string[];
  score: number;
  tips: string[];
  refFrame?: string;
  candFrame?: string | null;
}

export interface ScoreOptions {
  outDir?: string | null;
  sampleFps?: number;
  analysis?: VideoAnalysis | null;
}

export interface CompareVideoOptions {
  height?: number;
}

export interface SimilarityReport {
  reference: string;
  candidate: string;
  score: number;
  components: ComponentScores;
  weights: ComponentWeights;
  cuts: CutComparison;
  reference_info: VideoMetadata;
  candidate_info: VideoMetadata;
  shots: ShotScore[];
  advice: string[];
}

export const WEIGHTS: Required<ComponentWeights> = {
  visual: 35,
  color: 20,
  cuts: 20,
  motion: 10,
  audio: 10,
  duration: 5,
};

/** Per-frame SSIM (luma) between two videos, resampled to the same size and frame rate. */
export async function ssimSeries(ref: string, cand: string, { fps = 10, w = 320, h = 180 }: SsimOptions = {}): Promise<number[]> {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'remake-ssim-')), 'ssim.log');
  const graph = `[0:v]fps=${fps},scale=${w}:${h}:flags=area,format=gray,setsar=1[a];[1:v]fps=${fps},scale=${w}:${h}:flags=area,format=gray,setsar=1[b];[a][b]ssim=stats_file='${tmp.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}'`;
  await exec(FFMPEG, ['-v', 'error', '-i', ref, '-i', cand, '-lavfi', graph, '-f', 'null', '-']);
  const text = fs.readFileSync(tmp, 'utf8');
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  return [...text.matchAll(/All:([0-9.]+|inf)/g)].map((m) => (m[1] === 'inf' ? 1 : Number(m[1])));
}

/** Cut-timing F1 with a tolerance (seconds). */
export function cutF1(a: readonly number[], b: readonly number[], tol = 0.25): CutF1Result {
  if (!a.length && !b.length) return { f1: 1, matched: 0, missing: [], extra: [] };
  const used = new Set<number>();
  const missing: number[] = [];
  let matched = 0;
  for (const t of a) {
    let bi = -1, bd = Infinity;
    b.forEach((u, j) => { if (!used.has(j) && Math.abs(u - t) < bd) { bd = Math.abs(u - t); bi = j; } });
    if (bi >= 0 && bd <= tol) { used.add(bi); matched++; } else missing.push(t);
  }
  const extra = b.filter((_, j) => !used.has(j));
  const p = b.length ? matched / b.length : 0;
  const r = a.length ? matched / a.length : 0;
  return { f1: p + r ? (2 * p * r) / (p + r) : 0, matched, missing, extra };
}

export function pearson(x: readonly number[], y: readonly number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 3) return 0;
  let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
  mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

type ShotHintInput = Pick<ShotScore, 'color' | 'deltaE' | 'refPalette' | 'candPalette' | 'visual' | 'motion' | 'candMotion' | 'refMotion'>;

function hint(s: ShotHintInput): string[] {
  const tips: string[] = [];
  if (s.color < 0.7) tips.push(`colours are off (ΔE ${s.deltaE.toFixed(0)}): reference ${s.refPalette.join(' ')} vs yours ${s.candPalette.join(' ')}`);
  if (s.visual < 0.6) tips.push('layout / shapes differ: compare the keyframes side by side');
  if (s.motion < 0.6) tips.push(s.candMotion < s.refMotion ? 'add more movement (reference is busier)' : 'calm it down (reference moves less)');
  return tips;
}

/**
 * Compare a candidate render to the reference. Returns an overall 0–100 score, components and per-shot advice.
 * Shots come from the reference's cuts so feedback points at "shot 3", not frame 47.
 */
export async function score(ref: string, cand: string, { outDir = null, sampleFps = 10 }: ScoreOptions = {}): Promise<SimilarityReport> {
  const [ri, ci] = await Promise.all([probe(ref), probe(cand)]);
  const [rCuts, cCuts] = await Promise.all([detectCuts(ref), detectCuts(cand)]);
  const [rF, cF] = await Promise.all([rgbFrames(ref, { fps: sampleFps }), rgbFrames(cand, { fps: sampleFps })]);
  const ssim = await ssimSeries(ref, cand, { fps: sampleFps });

  const bounds = [0, ...rCuts.filter((c) => c < ri.duration - 0.1), ri.duration];
  const shots: ShotScore[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const s0 = bounds[i], s1 = bounds[i + 1];
    const i0 = Math.floor(s0 * sampleFps), i1 = Math.max(i0 + 1, Math.ceil(s1 * sampleFps));
    const rf = rF.frames.slice(i0, i1), cf = cF.frames.slice(i0, i1);
    const sv = ssim.slice(i0, i1);
    const visual = sv.length ? sv.reduce((a, b) => a + b, 0) / sv.length : 0;
    const dE = cf.length ? deltaE(meanLab(rf), meanLab(cf)) : 100;
    const mot = (fr: readonly Uint8Array[]): number => (fr.length > 1 ? fr.slice(1).reduce((s, f, j) => s + frameDiff(fr[j], f), 0) / (fr.length - 1) : 0);
    const rm = mot(rf), cm = mot(cf);
    const motion = cf.length ? 1 - Math.min(1, Math.abs(rm - cm) / Math.max(rm, cm, 0.01)) : 0;
    const pal = (fr: readonly Uint8Array[]): string[] => {
      const px: RgbTuple[] = [];
      for (const f of fr) for (let k = 0; k < f.length; k += 3 * 8) px.push([f[k], f[k + 1], f[k + 2]]);
      return kmeans(px, 3).sort((a, b) => b.weight - a.weight).map((c) => toHex(c.center));
    };
    const base = {
      index: i + 1,
      start: Math.round(s0 * 100) / 100,
      end: Math.round(s1 * 100) / 100,
      visual: round(visual),
      color: round(Math.max(0, 1 - dE / 50)),
      deltaE: round(dE),
      motion: round(motion),
      refMotion: round(rm, 4),
      candMotion: round(cm, 4),
      refPalette: pal(rf),
      candPalette: pal(cf),
    };
    const shotScore = Math.round(100 * (0.5 * base.visual + 0.3 * base.color + 0.2 * base.motion));
    shots.push({ ...base, score: shotScore, tips: hint(base) });
  }

  const weightOf = (s: ShotScore): number => s.end - s.start;
  const total = shots.reduce((a, s) => a + weightOf(s), 0) || 1;
  const avg = (k: 'visual' | 'color' | 'motion'): number => shots.reduce((a, s) => a + s[k] * weightOf(s), 0) / total;
  const cuts = cutF1(rCuts, cCuts);
  const duration = Math.min(ri.duration, ci.duration) / Math.max(ri.duration, ci.duration);
  let audio: number | null = null;
  if (ri.hasAudio && ci.hasAudio) {
    const [ra, ca] = await Promise.all([audioEnvelope(ref), audioEnvelope(cand)]);
    audio = round(Math.max(0, pearson(ra.env, ca.env)));
  }
  const components: ComponentScores = {
    visual: round(avg('visual')),
    color: round(avg('color')),
    cuts: round(cuts.f1),
    motion: round(avg('motion')),
    audio,
    duration: round(duration),
  };
  const w: ComponentWeights = { ...WEIGHTS };
  if (audio === null) delete w.audio;
  const wEntries = (Object.entries(w) as Array<[keyof ComponentScores, number | undefined]>).filter(
    (entry): entry is [keyof ComponentScores, number] => entry[1] !== undefined,
  );
  const wsum = wEntries.reduce((a, [, v]) => a + v, 0);
  const overall = Math.round((wEntries.reduce((a, [k, v]) => a + (components[k] ?? 0) * v, 0) / wsum) * 100);

  const advice: string[] = [];
  if (Math.abs(ri.duration - ci.duration) > 0.2) advice.push(`Length: reference ${ri.duration.toFixed(2)}s, yours ${ci.duration.toFixed(2)}s.`);
  if (ri.width / ri.height !== ci.width / ci.height) advice.push(`Aspect ratio: reference ${ri.width}×${ri.height}, yours ${ci.width}×${ci.height}.`);
  if (cuts.missing.length) advice.push(`Missing cuts at ${cuts.missing.map((t) => t.toFixed(2) + 's').join(', ')}.`);
  if (cuts.extra.length) advice.push(`Extra cuts at ${cuts.extra.map((t) => t.toFixed(2) + 's').join(', ')}.`);
  for (const s of shots.slice().sort((a, b) => a.score - b.score).slice(0, 3)) if (s.tips.length) advice.push(`Shot ${s.index} (${s.start}–${s.end}s, ${s.score}/100): ${s.tips.join('; ')}.`);
  if (audio !== null && audio < 0.5) advice.push('Audio energy does not follow the reference: align music hits with the cuts.');

  const result: SimilarityReport = {
    reference: path.basename(ref),
    candidate: path.basename(cand),
    score: overall,
    components,
    weights: w,
    cuts: { reference: rCuts, candidate: cCuts, ...cuts, f1: round(cuts.f1) },
    reference_info: ri,
    candidate_info: ci,
    shots,
    advice,
  };

  if (outDir) {
    fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });
    for (const s of shots) {
      const t = s.start + (s.end - s.start) / 2;
      const refRel = `frames/ref-${s.index}.png`;
      const candRel = `frames/cand-${s.index}.png`;
      s.refFrame = refRel;
      s.candFrame = candRel;
      await extractFrame(ref, t, path.join(outDir, refRel), { width: 480 });
      await extractFrame(cand, Math.min(t, ci.duration - 0.05), path.join(outDir, candRel), { width: 480 }).catch(() => { s.candFrame = null; });
    }
    fs.writeFileSync(path.join(outDir, 'score.json'), JSON.stringify(result, null, 2) + '\n');
    fs.writeFileSync(path.join(outDir, 'score.html'), renderScoreHtml(result));
  }
  return result;
}

/** Side-by-side comparison video: reference left, candidate right. */
export async function compareVideo(ref: string, cand: string, out: string, { height = 360 }: CompareVideoOptions = {}): Promise<string> {
  await exec(FFMPEG, ['-v', 'error', '-y', '-i', ref, '-i', cand, '-filter_complex',
    `[0:v]scale=-2:${height},setsar=1,fps=30[a];[1:v]scale=-2:${height},setsar=1,fps=30[b];[a][b]hstack=inputs=2:shortest=1[v]`,
    '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-shortest', out]);
  return out;
}

export { score as scoreVideos, compareVideo as renderComparisonVideo };

function round(v: number, d = 3): number {
  return Math.round(v * 10 ** d) / 10 ** d;
}

const h = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function renderScoreHtml(r: SimilarityReport): string {
  const col = (v: number): string => (v >= 80 ? '#16a34a' : v >= 60 ? '#ca8a04' : '#dc2626');
  const comp = (Object.entries(r.components) as Array<[string, number | null]>)
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .map(([k, v]) => `<div class="c"><b>${Math.round(v * 100)}</b><span>${k}</span><i style="width:${Math.round(v * 100)}%"></i></div>`)
    .join('');
  const rows = r.shots.map((s) => `<tr><td>#${s.index}<br><small>${s.start}–${s.end}s</small></td>
    <td>${s.refFrame ? `<img src="${s.refFrame}">` : ''}</td><td>${s.candFrame ? `<img src="${s.candFrame}">` : ''}</td>
    <td><b style="color:${col(s.score)}">${s.score}</b><br><small>visual ${Math.round(s.visual * 100)} · colour ${Math.round(s.color * 100)} · motion ${Math.round(s.motion * 100)}</small>
    <div class="pal">${s.refPalette.map((c) => `<span style="background:${c}"></span>`).join('')} ref<br>${s.candPalette.map((c) => `<span style="background:${c}"></span>`).join('')} yours</div>
    ${s.tips.map((t) => `<p class="tip">${h(t)}</p>`).join('')}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>remake score ${r.score}</title><style>
body{margin:0;background:#0b0d10;color:#e8eaed;font:14px/1.5 ui-sans-serif,system-ui,sans-serif}main{max-width:1100px;margin:0 auto;padding:28px 18px}
.big{font-size:64px;font-weight:800;color:${col(r.score)};line-height:1}.cs{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:18px 0}
.c{background:#12151a;border:1px solid #23272e;border-radius:10px;padding:10px;position:relative;overflow:hidden}.c b{font-size:22px;display:block}.c span{color:#9aa0a6;font-size:12px;text-transform:uppercase}
.c i{position:absolute;left:0;bottom:0;height:3px;background:#7c9cff}table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #23272e;padding:10px;vertical-align:top}
td img{width:100%;max-width:300px;border-radius:6px;display:block}.pal span{display:inline-block;width:16px;height:16px;border-radius:3px;margin-right:3px;vertical-align:middle}
.tip{background:rgba(220,38,38,.12);border-radius:6px;padding:6px 8px;margin:6px 0 0}ul{padding-left:18px}small{color:#9aa0a6}
</style></head><body><main><div class="big">${r.score}<small style="font-size:20px">/100</small></div>
<div>${h(r.candidate)} vs reference ${h(r.reference)}</div><div class="cs">${comp}</div>
${r.advice.length ? `<h3>Fix next</h3><ul>${r.advice.map((a) => `<li>${h(a)}</li>`).join('')}</ul>` : '<p>Nothing major left to fix.</p>'}
<h3>Shot by shot</h3><table><tr><td></td><td><small>REFERENCE</small></td><td><small>YOURS</small></td><td></td></tr>${rows}</table></main></body></html>`;
}
