import fs from 'node:fs';
import path from 'node:path';
import type { MotionLabel, ShotSegment, VideoAnalysis } from './analyze.js';

const pad = (n: number): string => String(n).padStart(2, '0');

export interface BrandPalette {
  background: string;
  primary: string;
  accent: string;
  palette: string[];
}

export type ScaffoldTarget = 'remotion' | 'hyperframes';

export interface ScaffoldOptions {
  name?: string;
  target?: ScaffoldTarget;
}

const MOTION_INTENSITY: Record<MotionLabel, number> = {
  static: 0,
  'subtle motion': 0.4,
  moving: 0.8,
  'fast motion': 1.2,
};

/** Pick readable brand colours from the reference palette: background, foreground, accent. */
export function brandFromAnalysis(a: Pick<VideoAnalysis, 'shots'>): BrandPalette {
  const all = a.shots.flatMap((s) => s.palette);
  const byWeight: Record<string, number> = {};
  for (const p of all) byWeight[p.hex] = (byWeight[p.hex] || 0) + p.weight;
  const colors = Object.entries(byWeight).sort((x, y) => y[1] - x[1]).map(([hex]) => hex);
  return { background: colors[0] || '#111111', primary: colors[1] || '#ffffff', accent: colors[2] || colors[1] || '#7c9cff', palette: colors.slice(0, 8) };
}

function shotComponent(s: ShotSegment, n: number): string {
  const intensity = MOTION_INTENSITY[s.motionLabel] ?? 0.5;
  return `import React from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { brand } from '../brand';

// Shot ${s.index}: ${s.start.toFixed(2)}–${s.end.toFixed(2)}s (${s.frames} frames), ${s.motionLabel}, brightness ${Math.round(s.brightness * 100)}%.
// Reference palette: ${s.palette.map((p) => `${p.hex} (${Math.round(p.weight * 100)}%)`).join(', ')}
// This is a starting point. Rebuild the shot with YOUR content; keep the timing, colours and energy.
export const Shot${pad(n)}: React.FC<{ showReference?: boolean }> = ({ showReference }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const drift = interpolate(frame, [0, durationInFrames], [0, ${intensity} * width * 0.15]);
  return (
    <AbsoluteFill style={{ backgroundColor: ${JSON.stringify(s.palette[0]?.hex || '#000')}, fontFamily: brand.font }}>
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div
          style={{
            transform: \`translateX(\${drift}px) scale(\${0.9 + 0.1 * enter})\`,
            opacity: enter,
            color: ${JSON.stringify(s.palette[1]?.hex || '#fff')},
            fontSize: width * 0.06,
            fontWeight: 800,
            textAlign: 'center',
            padding: '0 8%',
          }}
        >
          {brand.shots[${n - 1}] ?? brand.name}
        </div>
      </AbsoluteFill>
      {showReference ? (
        <Img src={staticFile('reference/shot-${pad(n)}.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35 }} />
      ) : null}
    </AbsoluteFill>
  );
};
`;
}

type TimedShot = ShotSegment & { frames: number; startFrame: number };

function hyperframesHtml(a: VideoAnalysis, shots: TimedShot[], fps: number, brand: BrandPalette, total: number, name: string): string {
  const vars = brand.palette.map((hex, i) => `    --palette-${i + 1}: ${hex};`).join('\n');
  const sections = shots.map((s) => `  <section class="shot" data-shot="${s.index}" data-start-frame="${s.startFrame}" data-duration-frames="${s.frames}" data-start="${(s.startFrame / fps).toFixed(6)}" data-duration="${(s.frames / fps).toFixed(6)}" data-motion="${s.motionLabel}" style="--shot-bg: ${s.palette[0]?.hex || brand.background}; --shot-fg: ${s.palette[1]?.hex || brand.primary}"><h2>Shot ${s.index}</h2></section>`).join('\n');
  const timeline = shots.map((s) => `  tl.set('[data-shot="${s.index}"]', { autoAlpha: 1 }, ${(s.startFrame / fps).toFixed(6)}).fromTo('[data-shot="${s.index}"]', { x: ${Math.round((MOTION_INTENSITY[s.motionLabel] ?? 0.5) * 40)} }, { x: 0, duration: ${(s.frames / fps).toFixed(6)}, ease: 'none' }, ${(s.startFrame / fps).toFixed(6)}).set('[data-shot="${s.index}"]', { autoAlpha: 0 }, ${((s.startFrame + s.frames) / fps).toFixed(6)});`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=${a.width}, initial-scale=1">
<title>${name.replace(/[<>&"]/g, '')}</title><style>
  :root { --background: ${brand.background}; --primary: ${brand.primary}; --accent: ${brand.accent};
${vars} }
  body { margin: 0; background: var(--background); color: var(--primary); font-family: Inter, system-ui, sans-serif; }
  main { position: relative; width: ${a.width}px; height: ${a.height}px; overflow: hidden; }
  .shot { position: absolute; inset: 0; display: grid; place-items: center; background: var(--shot-bg); color: var(--shot-fg); opacity: 0; visibility: hidden; }</style></head><body>
<main data-fps="${fps}" data-total-frames="${total}" data-duration="${(total / fps).toFixed(6)}">
${sections}</main>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
<script>const tl = gsap.timeline({ paused: true });
${timeline}
window.__hyperframes = { fps: ${fps}, totalFrames: ${total}, timeline: tl };</script>
</body></html>
`;
}

function writeFiles(outDir: string, files: Record<string, string>): string[] {
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return Object.keys(files);
}

/**
 * Write an editable project whose timeline matches the reference shot for shot.
 * @returns files written (relative)
 */
export function scaffold(a: VideoAnalysis, analysisDir: string, outDir: string, { name = 'remake', target = 'remotion' }: ScaffoldOptions = {}): string[] {
  const files: Record<string, string> = {};
  const brand = brandFromAnalysis(a);
  const fps = Math.round(a.fps) || 30;
  const shots = a.shots.map((s) => ({ ...s, frames: Math.max(1, Math.round(s.duration * fps)) }));
  const total = shots.reduce((n, s) => n + s.frames, 0);
  if (target === 'hyperframes') {
    let startFrame = 0;
    const timed = shots.map((s) => { const t = { ...s, startFrame }; startFrame += s.frames; return t; });
    files['index.html'] = hyperframesHtml(a, timed, fps, brand, total, name);
    files['.gitignore'] = 'out/\n';
    return writeFiles(outDir, files);
  }

  files['package.json'] = JSON.stringify({
    name, private: true, type: 'module',
    scripts: {
      dev: 'remotion studio',
      render: 'remotion render Remake out/remake.mp4',
      score: `remake-anything score reference.mp4 out/remake.mp4 -o out/score`,
      loop: 'npm run render && npm run score',
    },
    dependencies: { remotion: '^4.0.0', '@remotion/cli': '^4.0.0', react: '^19.0.0', 'react-dom': '^19.0.0' },
    devDependencies: { typescript: '^5.6.0', '@types/react': '^19.0.0' },
  }, null, 2) + '\n';
  files['tsconfig.json'] = JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', jsx: 'react-jsx', strict: true, skipLibCheck: true, noEmit: true, esModuleInterop: true }, include: ['src'] }, null, 2) + '\n';
  files['remotion.config.ts'] = `import { Config } from '@remotion/cli/config';\n\nConfig.setVideoImageFormat('jpeg');\nConfig.setOverwriteOutput(true);\n`;
  files['src/index.ts'] = `import { registerRoot } from 'remotion';\nimport { RemotionRoot } from './Root';\n\nregisterRoot(RemotionRoot);\n`;
  files['src/timeline.ts'] = `// Generated from the reference by remake-anything. Durations are in frames at ${fps} fps.
export const FPS = ${fps};
export const WIDTH = ${a.width};
export const HEIGHT = ${a.height};
export const SHOTS = ${JSON.stringify(shots.map((s) => ({ index: s.index, start: s.start, frames: s.frames, motion: s.motionLabel, palette: s.palette.map((p) => p.hex) })), null, 2)} as const;
export const TOTAL_FRAMES = ${total};
/** Audio onsets of the reference in seconds: put your own music hits here. */
export const BEATS: number[] = ${JSON.stringify(a.beats)};
`;
  files['src/brand.ts'] = `// Swap this file to re-brand the whole video in one place.
export const brand = {
  name: 'YOUR BRAND',
  font: 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
  colors: ${JSON.stringify({ background: brand.background, primary: brand.primary, accent: brand.accent }, null, 2).replace(/\n/g, '\n  ')},
  /** Reference palette, most used first. */
  palette: ${JSON.stringify(brand.palette)},
  /** One line of on-screen text per shot. */
  shots: ${JSON.stringify(shots.map((s) => `Shot ${s.index}`))} as string[],
};
`;
  files['src/Root.tsx'] = `import React from 'react';
import { Composition } from 'remotion';
import { Remake } from './Remake';
import { FPS, HEIGHT, TOTAL_FRAMES, WIDTH } from './timeline';

export const RemotionRoot: React.FC = () => (
  <Composition id="Remake" component={Remake} durationInFrames={TOTAL_FRAMES} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ showReference: false }} />
);
`;
  files['src/Remake.tsx'] = `import React from 'react';
import { AbsoluteFill, Series } from 'remotion';
import { SHOTS } from './timeline';
${shots.map((_, i) => `import { Shot${pad(i + 1)} } from './shots/Shot${pad(i + 1)}';`).join('\n')}

const COMPONENTS = [${shots.map((_, i) => `Shot${pad(i + 1)}`).join(', ')}];

/** showReference overlays the reference keyframe (onion skin) while you work in Remotion Studio. */
export const Remake: React.FC<{ showReference?: boolean }> = ({ showReference = false }) => (
  <AbsoluteFill style={{ backgroundColor: 'black' }}>
    <Series>
      {SHOTS.map((s, i) => {
        const C = COMPONENTS[i];
        return (
          <Series.Sequence key={s.index} durationInFrames={s.frames} name={\`Shot \${s.index}\`}>
            <C showReference={showReference} />
          </Series.Sequence>
        );
      })}
    </Series>
  </AbsoluteFill>
);
`;
  shots.forEach((s, i) => { files[`src/shots/Shot${pad(i + 1)}.tsx`] = shotComponent(s, i + 1); });
  const briefText = fs.existsSync(path.join(analysisDir, 'REMAKE.md')) ? fs.readFileSync(path.join(analysisDir, 'REMAKE.md'), 'utf8') : '';
  files['REMAKE.md'] = briefText.replace(/\]\(shots\//g, '](public/reference/');
  files['CLAUDE.md'] = `# Remake loop

Goal: make \`out/remake.mp4\` match the reference's structure, timing, colours and energy, with the user's own content.

1. Read REMAKE.md (shot list) and look at public/reference/shot-*.png.
2. Edit one shot at a time in src/shots/ (brand text and colours live in src/brand.ts). Keep frame counts from src/timeline.ts.
3. \`npm run loop\` renders and scores. Open out/score/score.html. Fix the lowest-scoring shot first, following the advice list.
4. Stop at a score ≥ 85 or when the user is happy. Report the score and the remaining advice.

Do not copy the reference's footage, logos, text or music. Recreate the look with original assets.
`;
  files['.gitignore'] = 'node_modules/\nout/\n';

  const written = writeFiles(outDir, files);
  fs.mkdirSync(path.join(outDir, 'public', 'reference'), { recursive: true });
  for (const s of a.shots) {
    if (!s.keyframe) continue;
    const src = path.join(analysisDir, s.keyframe);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(outDir, 'public', 'reference', path.basename(s.keyframe)));
  }
  return written;
}

export { scaffold as scaffoldRemotionProject };
