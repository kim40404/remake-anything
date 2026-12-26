import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeVideo } from '../fixtures/make-video.js';
import { analyze, onsets, estimateBpm } from '../dist/analyze.js';
import { score, cutF1, pearson, compareVideo } from '../dist/score.js';
import { scaffold } from '../dist/scaffold.js';
import { rgbToLab, deltaE, kmeans, hexToRgb } from '../dist/color.js';
import * as api from '../dist/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const pythonBin = ['python', 'python3'].find((cmd) => {
  const res = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
  return !res.error && res.status === 0 && /Python 3\./i.test(`${res.stdout ?? ''}${res.stderr ?? ''}`);
}) ?? null;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remake-test-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const REF = [{ color: 'red', d: 2 }, { color: 'blue', d: 1.5 }, { color: 'green', d: 2.5 }];
let ref, good, bad;
if (hasFfmpeg) {
  ref = makeVideo(path.join(dir, 'ref.mp4'), REF);
  good = makeVideo(path.join(dir, 'good.mp4'), [{ color: '#e01010', d: 2.05 }, { color: '#1010e0', d: 1.45 }, { color: '#10a010', d: 2.5 }], { boxSpeed: 110 });
  bad = makeVideo(path.join(dir, 'bad.mp4'), [{ color: 'yellow', d: 3 }, { color: 'purple', d: 3 }], { boxSpeed: 0, audio: false });
}

test('public TypeScript barrel exports canonical and ergonomic API functions', () => {
  assert.equal(api.analyzeVideo, analyze);
  assert.equal(api.scaffoldRemotionProject, scaffold);
  assert.equal(api.scoreVideos, score);
  assert.equal(api.renderComparisonVideo, compareVideo);
  assert.equal(typeof api.probe, 'function');
  assert.equal(typeof api.rgbToLab, 'function');
  assert.equal(typeof api.deltaE, 'function');
  assert.deepEqual(api.WEIGHTS, { visual: 35, color: 20, cuts: 20, motion: 10, audio: 10, duration: 5 });
});

test('colour maths', () => {
  const white = rgbToLab([255, 255, 255]);
  assert.ok(Math.abs(white[0] - 100) < 0.1 && Math.abs(white[1]) < 0.1 && Math.abs(white[2]) < 0.1);
  assert.ok(deltaE(rgbToLab([255, 0, 0]), rgbToLab([0, 0, 255])) > 150);
  assert.equal(deltaE(rgbToLab([10, 20, 30]), rgbToLab([10, 20, 30])), 0);
  const pts = [...Array(300)].map((_, i) => (i % 3 ? [250, 10, 10] : [10, 10, 250]));
  const k = kmeans(pts, 4).sort((a, b) => b.weight - a.weight);
  assert.deepEqual(k[0].center, [250, 10, 10]);
  assert.ok(Math.abs(k[0].weight - 2 / 3) < 0.01);
  assert.deepEqual(hexToRgb('#ff8000'), [255, 128, 0]);
});

test('timing maths', () => {
  assert.deepEqual(cutF1([1, 2, 3], [1.1, 2.05, 3.4]).matched, 2);
  assert.equal(cutF1([1, 2], [1, 2]).f1, 1);
  assert.equal(cutF1([], []).f1, 1);
  assert.equal(cutF1([1], []).f1, 0);
  assert.ok(Math.abs(pearson([1, 2, 3, 4], [2, 4, 6, 8]) - 1) < 1e-9);
  assert.ok(pearson([1, 2, 3, 4], [4, 3, 2, 1]) < -0.99);
  const env = [...Array(200)].map((_, i) => (i % 10 === 0 ? 1 : 0.05));
  const b = onsets(env, 0.05);
  assert.ok(b.length >= 18, `found ${b.length} onsets`);
  assert.equal(estimateBpm(b), 120);
  assert.equal(estimateBpm([0.1, 0.9, 1.0, 2.7]), null);
});

test('analyze finds the exact shots, frames, colours and beats', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const out = path.join(dir, 'ana');
  const a = await analyze(ref, { outDir: out });
  assert.equal(a.width, 640); assert.equal(a.height, 360); assert.equal(a.fps, 30);
  assert.ok(Math.abs(a.duration - 6) < 0.05);
  assert.equal(a.cuts.length, 2);
  assert.ok(Math.abs(a.cuts[0] - 2) < 0.05 && Math.abs(a.cuts[1] - 3.5) < 0.05, `cuts ${a.cuts}`);
  assert.deepEqual(a.shots.map((s) => s.frames), [60, 45, 75]);
  const dominant = a.shots.map((s) => hexToRgb(s.palette[0].hex));
  assert.ok(dominant[0][0] > 200 && dominant[0][2] < 50, 'shot 1 is red');
  assert.ok(dominant[1][2] > 200 && dominant[1][0] < 50, 'shot 2 is blue');
  assert.ok(dominant[2][1] > 100 && dominant[2][0] < 50, 'shot 3 is green');
  assert.ok(a.shots.every((s) => s.motion > 0 && fs.existsSync(path.join(out, s.keyframe))));
  assert.ok(a.beats.some((b) => Math.abs(b - 2) < 0.1) && a.beats.some((b) => Math.abs(b - 3.5) < 0.1), `beats ${a.beats}`);
  assert.equal(a.cutsOnBeat, 2);
  const md = fs.readFileSync(path.join(out, 'REMAKE.md'), 'utf8');
  assert.match(md, /\| 2 \| 2\.00–3\.50s \| 45 \|/);
});

test('score: identical = 100, close remake scores high, wrong remake scores low with concrete advice', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const self = await score(ref, ref);
  assert.equal(self.score, 100);
  const g = await score(ref, good, { outDir: path.join(dir, 'sg') });
  const b = await score(ref, bad);
  assert.ok(g.score >= 80, `good ${g.score}`);
  assert.ok(b.score <= 50, `bad ${b.score}`);
  assert.equal(g.components.cuts, 1);
  assert.equal(b.components.audio, null, 'no audio in candidate: audio weight dropped');
  assert.ok(b.advice.some((x) => /Missing cuts at 2\.00s, 3\.50s/.test(x)));
  assert.ok(b.advice.some((x) => /colours are off/.test(x)));
  assert.ok(fs.existsSync(path.join(dir, 'sg', 'score.html')));
  assert.ok(g.shots.every((s) => fs.existsSync(path.join(dir, 'sg', s.refFrame))));
  const cmp = await compareVideo(ref, good, path.join(dir, 'cmp.mp4'));
  assert.ok(fs.statSync(cmp).size > 1000);
});

test('scaffold writes a Remotion project with the reference timeline', { skip: !hasFfmpeg && 'ffmpeg not installed' }, async () => {
  const anDir = path.join(dir, 'ana2');
  const a = await analyze(ref, { outDir: anDir });
  const out = path.join(dir, 'proj');
  const files = scaffold(a, anDir, out);
  for (const f of ['package.json', 'src/Root.tsx', 'src/Remake.tsx', 'src/timeline.ts', 'src/brand.ts', 'src/shots/Shot01.tsx', 'src/shots/Shot03.tsx', 'CLAUDE.md', 'REMAKE.md']) assert.ok(files.includes(f), f);
  assert.match(fs.readFileSync(path.join(out, 'src/timeline.ts'), 'utf8'), /TOTAL_FRAMES = 180;/);
  assert.ok(fs.existsSync(path.join(out, 'public/reference/shot-02.png')));
  assert.match(fs.readFileSync(path.join(out, 'REMAKE.md'), 'utf8'), /public\/reference\/shot-01\.png/);

  // Optional full loop: type-check, render with Remotion, score the render.
  const nm = process.env.REMAKE_TEST_NODE_MODULES; // a folder with remotion, @remotion/cli, react, typescript installed
  if (nm && fs.existsSync(nm)) {
    fs.symlinkSync(nm, path.join(out, 'node_modules'), 'junction');
    const tsc = spawnSync(path.join(nm, '.bin', 'tsc'), ['-p', '.'], { cwd: out, encoding: 'utf8' });
    assert.equal(tsc.status, 0, tsc.stdout + tsc.stderr);
    const args = ['render', 'Remake', 'out/remake.mp4', '--concurrency=2', '--log=error'];
    if (process.env.REMAKE_TEST_BROWSER) args.push(`--browser-executable=${process.env.REMAKE_TEST_BROWSER}`);
    const r = spawnSync(path.join(nm, '.bin', 'remotion'), args, { cwd: out, encoding: 'utf8', timeout: 240000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const s = await score(ref, path.join(out, 'out/remake.mp4'));
    assert.ok(s.score >= 80, `untouched scaffold scores ${s.score}`);
    assert.equal(s.components.cuts, 1, 'rendered cuts land exactly where the reference cuts');
  }
});

test('CLI: init, score with --min exit code', { skip: !hasFfmpeg && 'ffmpeg not installed' }, () => {
  const bin = path.join(ROOT, 'bin', 'remake-anything.js');
  const out = path.join(dir, 'cli-proj');
  const init = spawnSync(process.execPath, [bin, ref, '-o', out], { encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  assert.ok(fs.existsSync(path.join(out, 'reference.mp4')));
  assert.match(fs.readFileSync(path.join(out, '.gitignore'), 'utf8'), /reference\.mp4/);
  assert.equal(spawnSync(process.execPath, [bin, 'score', ref, bad, '--min', '85'], { encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync(process.execPath, [bin, 'score', ref, good, '--min', '80'], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [bin, 'analyze', 'nope.mp4'], { encoding: 'utf8' }).status, 1);
});

test('python convergence tracker passes --self-test and renders SVG + Markdown history', { skip: !pythonBin && 'python 3.9+ not installed' }, () => {
  const script = path.join(ROOT, 'python', 'remake_convergence.py');
  const selfTest = spawnSync(pythonBin, [script, '--self-test'], { encoding: 'utf8' });
  assert.equal(selfTest.status, 0, selfTest.stderr || selfTest.stdout);
  assert.match(selfTest.stdout, /SELF-TEST OK/);

  const convDir = path.join(dir, 'convergence');
  const hist = path.join(convDir, 'history.jsonl');
  const svg = path.join(convDir, 'convergence.svg');
  const md = path.join(convDir, 'convergence.md');
  const s1 = path.join(dir, 'iter-1-score.json');
  const s2 = path.join(dir, 'iter-2-score.json');
  fs.writeFileSync(s1, JSON.stringify({
    score: 74,
    components: { visual: 0.82, color: 0.8, cuts: 1, motion: 0.42, audio: null, duration: 1 },
    shots: [{ index: 1, start: 0, end: 2, score: 74, visual: 0.82, color: 0.8, deltaE: 10, motion: 0.42, tips: [] }],
  }));
  fs.writeFileSync(s2, JSON.stringify({
    score: 92,
    components: { visual: 0.94, color: 0.92, cuts: 1, motion: 0.86, audio: null, duration: 1 },
    shots: [{ index: 1, start: 0, end: 2, score: 92, visual: 0.94, color: 0.92, deltaE: 4, motion: 0.86, tips: [] }],
  }));
  assert.equal(spawnSync(pythonBin, [script, '--history', hist, '--append', s1, '--label', 'iter-1'], { encoding: 'utf8' }).status, 0);
  const res = spawnSync(pythonBin, [script, '--history', hist, '--append', s2, '--label', 'iter-2', '--target', '90', '--svg', svg, '--markdown', md], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(fs.readFileSync(svg, 'utf8'), /<svg[\s\S]*<polyline/);
  assert.match(fs.readFileSync(md, 'utf8'), /CONVERGED \(>= 90\)/);
});

test('hyperframes scaffold locks shot frames and palette into index.html', () => {
  const shot = (index, start, duration, hex) => ({ index, start, end: start + duration, duration,
    frames: Math.round(duration * 30), motionLabel: 'moving', motion: 0.5, brightness: 0.5, lab: [50, 0, 0],
    palette: [{ hex, weight: 0.7, lab: [50, 0, 0] }, { hex: '#ffffff', weight: 0.3, lab: [100, 0, 0] }] });
  const analysis = { source: 'ref.mp4', width: 640, height: 360, fps: 30, duration: 3.5, cuts: [2],
    shots: [shot(1, 0, 2, '#ff0000'), shot(2, 2, 1.5, '#0000ff')], beats: [], bpm: null, cutsOnBeat: 0, generator: 'test' };
  const out = path.join(dir, 'hyperframes');
  assert.deepEqual(scaffold(analysis, dir, out, { target: 'hyperframes' }), ['index.html', '.gitignore']);
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const attrs = [...html.matchAll(/data-start-frame="(\d+)" data-duration-frames="(\d+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(attrs, [[0, 60], [60, 45]]);
  assert.match(html, /data-total-frames="105"/);
  assert.match(html, /--palette-1: #ff0000;/);
  assert.match(html, /gsap\.timeline/);
  assert.match(html, /duration: 2\.000000/);
  assert.match(html, /duration: 1\.500000/);
});
