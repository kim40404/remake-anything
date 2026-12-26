import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { analyze, type VideoAnalysis } from './analyze.js';
import { scaffold } from './scaffold.js';
import { score, type SimilarityReport } from './score.js';

export type WizardChoice = '1' | '2' | '3';

export interface WizardOptions {
  input?: NodeJS.ReadableStream;
  output?: NodeJS.WritableStream;
  errorOutput?: NodeJS.WritableStream;
}

const WIZARD_MENU = `remake-anything — Interactive Guided Wizard
For Motion Designers, Prompt Engineers & Vibe Coders

Choose a workflow:
  1) Deconstruct a reference .mp4 & scaffold an editable Remotion TSX project
  2) Analyze a reference .mp4 into scene cuts, CIELAB palettes & audio beats (analyze)
  3) Score a candidate remake .mp4 against a reference .mp4 across 6 perceptual axes (score)
`;

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function requireExistingFile(rawPath: string, label: string): string {
  const cleaned = stripQuotes(rawPath);
  if (!cleaned) {
    throw new Error(`${label} path is required.`);
  }
  const resolved = path.resolve(cleaned);
  if (!fs.existsSync(resolved)) {
    throw new Error(`file not found: ${cleaned}`);
  }
  return resolved;
}

function formatAnalysisSummary(r: VideoAnalysis): string {
  const header = `${r.width}×${r.height} · ${r.fps} fps · ${r.duration.toFixed(2)}s · ${r.shots.length} shots${r.bpm ? ` · ~${r.bpm} BPM` : ''}`;
  const rows = r.shots.map(
    (s) =>
      `  #${String(s.index).padEnd(3)} ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padEnd(6)} ${String(s.frames).padStart(4)}f  ${s.motionLabel.padEnd(13)} ${s.palette.slice(0, 3).map((p) => p.hex).join(' ')}`,
  );
  return [header, ...rows].join('\n');
}

function formatScoreSummary(r: SimilarityReport): string {
  const compStr = (Object.entries(r.components) as Array<[string, number | null]>)
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .map(([k, v]) => `${k} ${Math.round(v * 100)}`)
    .join(' · ');
  const lines = [
    `Score ${r.score}/100  (${compStr})`,
    ...r.shots.map(
      (s) => `  shot ${String(s.index).padEnd(3)} ${String(s.score).padStart(3)}/100  ${s.start}–${s.end}s`,
    ),
  ];
  if (r.advice.length > 0) {
    lines.push('', 'Fix next:', ...r.advice.map((x) => `  - ${x}`));
  }
  return lines.join('\n');
}

/**
 * Interactive guided CLI wizard built on `node:readline/promises` (zero external dependencies).
 * Works both in interactive TTY sessions and with piped newline-delimited `stdin`.
 */
export async function runWizard(options: WizardOptions = {}): Promise<number> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const errorOutput = options.errorOutput ?? process.stderr;
  const isInteractiveTty = Boolean(
    (input as { isTTY?: boolean }).isTTY && (output as { isTTY?: boolean }).isTTY,
  );

  const rl = createInterface({
    input,
    output: isInteractiveTty ? output : undefined,
    crlfDelay: Infinity,
    terminal: isInteractiveTty,
  });

  const nonTtyIterator = isInteractiveTty ? null : rl[Symbol.asyncIterator]();

  const ask = async (prompt: string): Promise<string> => {
    if (isInteractiveTty) {
      const answer = await rl.question(prompt);
      return answer.trim();
    }
    output.write(prompt);
    const next = await nonTtyIterator!.next();
    output.write('\n');
    if (next.done || typeof next.value !== 'string') {
      return '';
    }
    return next.value.trim();
  };

  try {
    output.write(`${WIZARD_MENU}\n`);
    const rawChoice = (await ask('Select an option [1-3] (default: 1): ')) || '1';
    if (rawChoice !== '1' && rawChoice !== '2' && rawChoice !== '3') {
      errorOutput.write(`✖ Invalid selection "${rawChoice}". Please choose 1, 2, or 3.\n`);
      return 1;
    }
    const choice: WizardChoice = rawChoice;

    if (choice === '1') {
      output.write('\nStep 1/2 — Point to the reference video whose cut timing, color mood, and energy you want to match.\n');
      const refAnswer = await ask('Reference video path (.mp4 / .mov / .webm): ');
      const refFile = requireExistingFile(refAnswer, 'Reference video');

      const defaultOut = `${path.parse(refFile).name}-remake`;
      output.write('\nStep 2/2 — Choose where to scaffold your editable Remotion TSX project.\n');
      const outAnswer = stripQuotes(await ask(`Output project folder (default: ${defaultOut}): `));
      const outDir = path.resolve(outAnswer || defaultOut);
      const analysisDir = path.join(outDir, '.analysis');

      output.write(`\nAnalyzing ${path.basename(refFile)} & scaffolding Remotion project...\n`);
      const analysis = await analyze(refFile, { outDir: analysisDir });
      output.write(`${formatAnalysisSummary(analysis)}\n`);
      scaffold(analysis, analysisDir, outDir);

      const ext = path.extname(refFile) || '.mp4';
      const refDest = path.join(outDir, `reference${ext}`);
      if (path.resolve(refFile) !== path.resolve(refDest)) {
        fs.copyFileSync(refFile, refDest);
      }
      if (ext !== '.mp4') {
        const pkgFile = path.join(outDir, 'package.json');
        fs.writeFileSync(
          pkgFile,
          fs.readFileSync(pkgFile, 'utf8').replace('reference.mp4', `reference${ext}`),
        );
      }
      fs.appendFileSync(path.join(outDir, '.gitignore'), `reference${ext}\n.analysis/\n`);

      const relOut = path.relative(process.cwd(), outDir) || '.';
      output.write(
        `\n✔ Scaffolded Remotion project at ${outDir}\n` +
          `  Next steps:\n` +
          `    cd ${relOut} && npm install && npm run dev   (preview & edit shots in src/shots/)\n` +
          `    npm run loop                                  (render candidate + run 6-axis score)\n`,
      );
      return 0;
    }

    if (choice === '2') {
      output.write('\nStep 1/2 — Point to the reference video you want to deconstruct into shots, palettes, and beats.\n');
      const refAnswer = await ask('Reference video path (.mp4 / .mov / .webm): ');
      const refFile = requireExistingFile(refAnswer, 'Reference video');

      const defaultOut = `${path.parse(refFile).name}-analysis`;
      output.write('\nStep 2/2 — Choose where to save analysis.json, REMAKE.md, and shot keyframes.\n');
      const outAnswer = stripQuotes(await ask(`Output analysis folder (default: ${defaultOut}): `));
      const outDir = path.resolve(outAnswer || defaultOut);

      output.write(`\nAnalyzing ${path.basename(refFile)}...\n`);
      const analysis = await analyze(refFile, { outDir });
      output.write(
        `${formatAnalysisSummary(analysis)}\n\n` +
          `✔ ${path.join(outDir, 'analysis.json')}\n` +
          `✔ ${path.join(outDir, 'REMAKE.md')}\n`,
      );
      return 0;
    }

    output.write('\nStep 1/3 — Point to the original reference video.\n');
    const refAnswer = await ask('Reference video path (.mp4): ');
    const refFile = requireExistingFile(refAnswer, 'Reference video');

    output.write('\nStep 2/3 — Point to your rendered candidate remake video.\n');
    const candAnswer = await ask('Candidate remake video path (.mp4): ');
    const candFile = requireExistingFile(candAnswer, 'Candidate video');

    const defaultScoreDir = 'remake-score';
    output.write('\nStep 3/3 — Choose where to write score.html, score.json, and side-by-side frame diffs.\n');
    const outAnswer = stripQuotes(await ask(`Output report folder (default: ${defaultScoreDir}): `));
    const outDir = path.resolve(outAnswer || defaultScoreDir);

    output.write(`\nScoring ${path.basename(candFile)} against ${path.basename(refFile)} across 6 perceptual axes...\n`);
    const report = await score(refFile, candFile, { outDir });
    output.write(
      `\n${formatScoreSummary(report)}\n\n` +
        `✔ Visual report: ${path.join(outDir, 'score.html')}\n` +
        `✔ JSON metrics:  ${path.join(outDir, 'score.json')}\n`,
    );
    return 0;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    errorOutput.write(`✖ ${message}\n`);
    return 1;
  } finally {
    rl.close();
  }
}

export { runWizard as wizard };
