import fs from 'node:fs';
import path from 'node:path';
import { analyze, type VideoAnalysis } from './analyze.js';
import { scaffold, type ScaffoldTarget } from './scaffold.js';
import { score, compareVideo, type SimilarityReport } from './score.js';
import { runWizard } from './wizard.js';
import { startMcpServer } from './mcp-server.js';

const HELP = `remake-anything — reference video → editable Remotion project → similarity score, until it matches

  remake-anything <video> [-o project]            analyze + scaffold in one go (same as "init")
  remake-anything wizard                          interactive guided wizard (auto-runs on 0 args in TTY)
  remake-anything mcp                             start built-in stdio Model Context Protocol (MCP) server
  remake-anything analyze <video> [-o dir] [--threshold 0.3]
  remake-anything scaffold <analysis-dir> [-o project] [--target remotion|hyperframes]
  remake-anything score <reference> <candidate> [-o dir] [--min 85] [--video compare.mp4]
  remake-anything compare <reference> <candidate> [-o compare.mp4]

Needs ffmpeg + ffprobe on PATH (or FFMPEG_PATH / FFPROBE_PATH).`;

export interface ParsedArgs {
  _: string[];
  out?: string;
  threshold?: string | boolean;
  min?: string | boolean;
  video?: string | boolean;
  [key: string]: string | boolean | string[] | undefined;
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const a: ParsedArgs = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '-o') { a.out = argv[++i]; continue; }
    if (x.startsWith('--')) {
      const k = x.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) a[k] = true; else a[k] = argv[++i];
      continue;
    }
    a._.push(x);
  }
  return a;
}

const targetOf = (v: string | boolean | undefined): ScaffoldTarget => {
  if (v === undefined || v === 'remotion') return 'remotion';
  if (v === 'hyperframes') return 'hyperframes';
  throw new Error(`unknown --target "${String(v)}" (use remotion or hyperframes)`);
};

const need = (f: string | undefined): string => {
  if (!f || !fs.existsSync(f)) throw new Error(`file not found: ${f}`);
  return path.resolve(f);
};

function printAnalysis(r: VideoAnalysis): void {
  console.log(`${r.width}×${r.height} · ${r.fps} fps · ${r.duration.toFixed(2)}s · ${r.shots.length} shots${r.bpm ? ` · ~${r.bpm} BPM` : ''}`);
  for (const s of r.shots) console.log(`  #${String(s.index).padEnd(3)} ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padEnd(6)} ${String(s.frames).padStart(4)}f  ${s.motionLabel.padEnd(13)} ${s.palette.slice(0, 3).map((p) => p.hex).join(' ')}`);
}

function printScore(r: SimilarityReport): void {
  const compStr = (Object.entries(r.components) as Array<[string, number | null]>)
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .map(([k, v]) => `${k} ${Math.round(v * 100)}`)
    .join(' · ');
  console.log(`\nScore ${r.score}/100  (${compStr})`);
  for (const s of r.shots) console.log(`  shot ${String(s.index).padEnd(3)} ${String(s.score).padStart(3)}/100  ${s.start}–${s.end}s`);
  if (r.advice.length) { console.log('\nFix next:'); for (const x of r.advice) console.log(`  - ${x}`); }
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  if (argv.length === 0 && Boolean(process.stdin.isTTY && process.stdout.isTTY)) {
    return runWizard();
  }
  const a = parseArgs(argv);
  let [cmd, x, y] = a._;
  if (
    cmd &&
    fs.existsSync(cmd) &&
    !['analyze', 'scaffold', 'score', 'compare', 'init', 'wizard', 'mcp', 'help'].includes(cmd)
  ) {
    x = cmd;
    cmd = 'init';
  }
  try {
    switch (cmd) {
      case 'wizard':
        return await runWizard();
      case 'mcp': {
        const origLog = console.log;
        console.log = (...args: unknown[]) => {
          console.error(...args);
        };
        try {
          return await startMcpServer();
        } finally {
          console.log = origLog;
        }
      }
      case 'analyze': {
        const file = need(x);
        const out = path.resolve(typeof a.out === 'string' ? a.out : `${path.parse(file).name}-analysis`);
        const r = await analyze(file, { outDir: out, threshold: a.threshold ? Number(a.threshold) : 0.3 });
        printAnalysis(r);
        console.log(`\n✔ ${path.join(out, 'analysis.json')}\n✔ ${path.join(out, 'REMAKE.md')}`);
        return 0;
      }
      case 'scaffold': {
        const dir = path.resolve(x || '.');
        const an = JSON.parse(fs.readFileSync(path.join(dir, 'analysis.json'), 'utf8')) as VideoAnalysis;
        const out = path.resolve(typeof a.out === 'string' ? a.out : 'remake');
        const target = targetOf(a.target);
        const files = scaffold(an, dir, out, { target });
        console.log(`✔ ${target === 'hyperframes' ? 'HyperFrames' : 'Remotion'} project with ${an.shots.length} shots: ${out} (${files.length} files)` + (target === 'hyperframes' ? `\n  open ${path.join(out, 'index.html')}` : `\n  cd ${path.relative(process.cwd(), out) || '.'} && npm install && npm run dev`));
        return 0;
      }
      case 'init': {
        const file = need(x);
        const out = path.resolve(typeof a.out === 'string' ? a.out : `${path.parse(file).name}-remake`);
        const anDir = path.join(out, '.analysis');
        const r = await analyze(file, { outDir: anDir, threshold: a.threshold ? Number(a.threshold) : 0.3 });
        printAnalysis(r);
        const target = targetOf(a.target);
        scaffold(r, anDir, out, { target });
        fs.copyFileSync(file, path.join(out, 'reference' + path.extname(file)));
        if (target === 'remotion' && path.extname(file) !== '.mp4') {
          const pkgFile = path.join(out, 'package.json');
          fs.writeFileSync(pkgFile, fs.readFileSync(pkgFile, 'utf8').replace('reference.mp4', 'reference' + path.extname(file)));
        }
        fs.appendFileSync(path.join(out, '.gitignore'), `reference${path.extname(file)}\n.analysis/\n`);
        console.log(target === 'hyperframes' ? `\n✔ ${out}\n  open ${path.join(out, 'index.html')}     (edit the shot sections in index.html)` : `\n✔ ${out}\n  cd ${path.relative(process.cwd(), out)} && npm install && npm run dev     (edit shots in src/shots/)\n  npm run loop                                      (render + score)`);
        return 0;
      }
      case 'score': {
        const ref = need(x), cand = need(y);
        const out = typeof a.out === 'string' ? path.resolve(a.out) : null;
        const r = await score(ref, cand, { outDir: out });
        printScore(r);
        if (out) console.log(`\nReport: ${path.join(out, 'score.html')}`);
        if (a.video) {
          const videoOut = path.resolve(typeof a.video === 'string' ? a.video : 'compare.mp4');
          await compareVideo(ref, cand, videoOut);
          console.log(`Side by side: ${videoOut}`);
        }
        const min = a.min ? Number(a.min) : null;
        return min !== null && r.score < min ? 1 : 0;
      }
      case 'compare': {
        const out = path.resolve(typeof a.out === 'string' ? a.out : 'compare.mp4');
        await compareVideo(need(x), need(y), out);
        console.log(`✔ ${out}`);
        return 0;
      }
      case undefined: case 'help': case '--help':
        console.log(HELP);
        return 0;
      default:
        console.error(`unknown command or missing file "${cmd}"\n\n${HELP}`);
        return 2;
    }
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`✖ ${message}`);
    return 1;
  }
}
