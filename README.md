<div align="center">

# remake-anything

**Closed-loop perceptual video deconstruction, typed Remotion TSX scaffolding, and 6-axis similarity scoring for autonomous coding agents.**

[![CI](https://github.com/kim40404/remake-anything/actions/workflows/ci.yml/badge.svg)](https://github.com/kim40404/remake-anything/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/kim40404/remake-anything/badge)](https://scorecard.dev/viewer/?uri=github.com/kim40404/remake-anything)
[![npm version](https://img.shields.io/npm/v/remake-anything?color=cb3837&logo=npm)](https://www.npmjs.com/package/remake-anything)
[![Live Showcase](https://img.shields.io/badge/live%20demo-vercel-000000?logo=vercel)](https://kimsang-agent-suite.vercel.app/#remake-anything)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8%20(strict)-3178C6?logo=typescript&logoColor=white)
![Runtime Dependencies](https://img.shields.io/badge/runtime%20dependencies-0%20(%2B%20ffmpeg)-16a34a)
![Node](https://img.shields.io/badge/node-%3E%3D18.17-339933?logo=node.js&logoColor=white)
![Output](https://img.shields.io/badge/output-Remotion%20TSX-7c3aed)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Most video tools stop at a prose summary of a clip. `remake-anything` closes the engineering loop: it segments a reference video into frame-accurate shots, extracts perceptual CIELAB palettes and audio beat timings, scaffolds a strict TypeScript **Remotion** project locked to the exact cut timeline, and evaluates every candidate render across six objective signal-processing axes so a human or coding agent can iterate until the remake converges.

```bash
npx remake-anything reference.mp4 -o my-remake
cd my-remake && npm install && npm run loop      # render candidate + run 6-axis perceptual scorer
```

</div>

<p align="center">
  <a href="./docs/media/remake-anything-motion.mp4">
    <img src="./docs/media/remake-anything-motion.gif" alt="remake-anything — Closed-Loop Video Deconstruction & Remotion Scoring Walkthrough" width="100%" />
  </a>
  <br/>
  <sub>▶ Scene deconstruction, Remotion TSX scaffolding & perceptual SSIM/CIELAB scoring loop walkthrough — <a href="./docs/media/remake-anything-motion.mp4">watch full HD MP4</a></sub>
</p>

```text
$ npx remake-anything reference.mp4 -o my-remake
640×360 · 30 fps · 6.00s · 3 shots
  #1     0.00–2.00     60f  subtle motion #fc0000 #fdfafb
  #2     2.00–3.50     45f  subtle motion #0000fd #fcfcfd
  #3     3.50–6.00     75f  subtle motion #007f00 #fafdfa

$ npm run loop        # first render of the untouched Remotion TSX scaffold
Score 91/100  (visual 95 · color 95 · cuts 100 · motion 45 · duration 100)
  shot 1     86/100  0–2s
  shot 2     85/100  2–3.5s
  shot 3     84/100  3.5–6s

Fix next:
  - Shot 3 (3.5–6s, 84/100): add more movement (reference is busier).
  - Shot 2 (2–3.5s, 85/100): add more movement (reference is busier).
  - Shot 1 (0–2s, 86/100): add more movement (reference is busier).
```

---

## In Plain English — What Problem Does This Solve?

### The Real Problem

Suppose you see a 15-second product launch video, SaaS promo, or motion-design reel whose **cut rhythm, pacing, color mood, and visual energy** are spot-on, and you want to build an original, editable **Remotion (React + TypeScript)** version for your own brand.

If you hand a video to an AI coding agent in one shot and say *"recreate this in Remotion"*, it breaks down immediately:
- **Guessed timing**: Vision models guess timestamps from sparse screenshots, so cuts drift off the music beat within seconds.
- **Wrong colors & flat motion**: Guessed hex codes look washed out, and animations either sit frozen or move far too aggressively.
- **Blind iteration**: After generating React code, the AI **cannot objectively see how close its rendered MP4 is to the reference** — forcing a human to manually scrub two video players side by side after every single edit.

### How `remake-anything` Solves It

`remake-anything` replaces blind one-shot prompting with a **deterministic, local feedback loop** powered by `ffmpeg` (zero cloud APIs, zero npm runtime dependencies):

1. **Measure & Scaffold (`remake-anything reference.mp4 -o my-remake`)**: Measures the exact frame of every cut, extracts dominant perceptual color palettes, and detects audio beats — then generates a modular, strict-TypeScript **Remotion** project (`timeline.ts`, `brand.ts`, `Shot01.tsx`…`ShotNN.tsx`) where every shot is already locked to the exact frame budget.
2. **Render & Grade (`remake-anything score`)**: Compares your rendered candidate MP4 against the reference across **six signal-processing axes** — layout structure (SSIM), perceptual color ($\text{CIELAB }\Delta E$), cut alignment, motion energy, audio sync, and duration — producing a **0–100 score**, side-by-side frame diffs (`score.html`), and plain-English fix instructions naming the exact shot to edit next.

### How the Agent Loop Reaches 90+/100

Because the generated Remotion scaffold starts with exact cut frame counts and extracted palettes out of the box, **iteration 1 typically scores 80–91/100 before a single edit**. From there, you or a coding agent (Claude Code, Cursor, Codex) climb smoothly to **90+/100**:

1. **Render & Score**: Run `npm run loop` (or [`scripts/remake-loop.sh`](./scripts/remake-loop.sh)) to render `out/remake.mp4` and evaluate `out/score/score.json`.
2. **Refine the Weakest Shot**: Read the prioritized `advice` list (e.g., *"Shot 3: add more movement; ΔE 14"*), compare `public/reference/shot-03.png` with your candidate frame, and refine `src/shots/Shot03.tsx` while leaving `src/timeline.ts` untouched.
3. **Verify Convergence**: Track multi-iteration progress with [`python/remake_convergence.py`](./python/remake_convergence.py) — flagging any stalled shots or regressing axes and plotting `convergence.svg` — until `score --min 90` exits `0` and emits a side-by-side `compare.mp4`.

---

## Zero-Code Quickstart (For Prompt Engineers, Vibe Coders & Beginners)

You do not need to memorize CLI flags or write shell scripts to use `remake-anything`. Pick whichever zero-code path fits how you work:

### 1. Copy-Paste 1 Prompt (Claude Code / Cursor / Windsurf / Codex)

Drop a `reference.mp4` into your folder and paste this single prompt into your coding agent:

```text
Use `npx -y remake-anything ./reference.mp4 -o ./my-remake` to analyze the reference video's scene cuts, CIELAB color palettes, and audio beats and scaffold an editable Remotion TSX project. Install dependencies in `./my-remake`, replace the placeholder brand copy in `src/brand.ts` with our product story, and run `npm run loop` repeatedly — editing only the lowest-scoring `src/shots/ShotNN.tsx` files while keeping `src/timeline.ts` frame counts intact — until the 6-axis perceptual similarity score reaches >= 90/100.
```

### 2. 1-Line Chat Plugin (Built-in Stdio MCP Server)

Give Claude Code, Claude Desktop, or Cursor native tools (`remake_anything_analyze_video`, `remake_anything_scaffold_project`, and `remake_anything_score_videos`) with zero extra dependencies:

```bash
claude mcp add remake-anything -- npx -y remake-anything mcp
```

Or add this to your **Claude Desktop** (`claude_desktop_config.json`) or **Cursor** (`.cursor/mcp.json`) config:

```json
{
  "mcpServers": {
    "remake-anything": {
      "command": "npx",
      "args": ["-y", "remake-anything", "mcp"]
    }
  }
}
```

### 3. Interactive Guided Wizard

Prefer a step-by-step terminal menu? Run `remake-anything` with no flags (or `wizard`) and follow the plain-English prompts to scaffold a Remotion project, extract a scene/palette/beat brief, or score a candidate render:

```bash
npx remake-anything wizard
# (or simply `npx remake-anything` inside any interactive terminal)
```

### 4. 3-Line GitHub Action (CI Video Regression Gate)

Gate pull requests in CI so Remotion animation tweaks never accidentally break cut sync, palette fidelity, or layout SSIM:

```yaml
- uses: kim40404/remake-anything@v0.1.2
  with:
    reference: fixtures/reference.mp4
    candidate: out/remake.mp4
    min-score: "85"
```

---

## Table of Contents

- [In Plain English — What Problem Does This Solve?](#in-plain-english--what-problem-does-this-solve)
- [Zero-Code Quickstart (For Prompt Engineers, Vibe Coders & Beginners)](#zero-code-quickstart-for-prompt-engineers-vibe-coders--beginners)
- [Before vs. After](#before-vs-after)
- [System Architecture](#system-architecture)
- [Mathematical & Perceptual Scoring Model](#mathematical--perceptual-scoring-model)
- [Generated Remotion Project Anatomy](#generated-remotion-project-anatomy)
- [Full CLI Reference](#full-cli-reference)
- [Programmatic TypeScript API](#programmatic-typescript-api)
- [CI & Headless Agent Loop Integration](#ci--headless-agent-loop-integration)
- [Copyright & Responsible Use](#copyright--responsible-use)
- [Development & Verification](#development--verification)
- [Roadmap](#roadmap)
- [License](#license)

---

## Before vs. After

| Dimension | Before: One-Shot Multimodal Prompting / Manual Frame-Counting | After: Closed-Loop Perceptual Reconstruction (`remake-anything`) |
|---|---|---|
| **Temporal Cut Accuracy** | Guessed timestamps from downsampled VLM keyframes; cumulative drift across shots ruins pacing and beat sync. | Deterministic FFmpeg scene-change segmentation (`select='gt(scene,θ)'`) converted into exact integer frame budgets inside `<Series.Sequence>`. |
| **Chromatic Fidelity** | Eyeballed or hallucinated hex strings biased by JPEG/MP4 compression artifacts. | Deterministic farthest-point k-means++ palette clustering + linearized sRGB → CIE XYZ (D65) → CIELAB ($L^*a^*b^*$) perceptual $\Delta E$ evaluation. |
| **Audio & Rhythm Alignment** | Silent guesswork; cuts miss musical transients and downbeats. | $8\text{ kHz}$ PCM RMS loudness envelope extraction, spectral-flux onset peak picking, BPM estimation, and cut-on-beat correlation. |
| **Code Structure** | Monolithic single-file React dump with magic numbers and hardcoded strings. | Modular, strict-TypeScript Remotion project: `timeline.ts` (immutable rhythm), `brand.ts` (single-file re-skinning), `ShotNN.tsx` per cut, and toggleable `showReference` onion-skin overlays. |
| **Iteration & Convergence** | Zero objective feedback loop — human must manually scrub two video players side by side after every edit. | 6-axis `score` engine outputs a 0–100 composite score, machine-readable `score.json`, visual `score.html` diff report, side-by-side `compare.mp4`, and prioritized per-shot remediation advice gated by `--min 85`. |
| **Runtime Footprint** | Cloud API keys, heavyweight Python ML environments, or external SaaS uploads. | **0 npm runtime dependencies** — pure strict TypeScript on Node.js `>=18.17` driving local `ffmpeg` / `ffprobe` binaries. |

---

## System Architecture

### 1. Closed-Loop Reconstruction Pipeline

```mermaid
flowchart LR
  Ref["Reference Video (MP4 / MOV / WebM)"] --> Analyzer["FFmpeg Perceptual Analyzer (Scene Cuts + CIELAB Palettes + Motion Energy + Audio RMS)"]
  Analyzer --> Brief["Analysis Artifacts (analysis.json + REMAKE.md + shot-NN.png)"]
  Brief --> Scaffolder["Typed Remotion TSX Scaffolder (timeline.ts, brand.ts, ShotNN.tsx, CLAUDE.md)"]
  Scaffolder --> Render["Candidate Render (remotion render out/remake.mp4)"]
  Render --> Scorer["6-Axis Similarity Scorer & Diagnostic Advisor (SSIM, CIELAB dE, Cut-F1, Motion, Audio, Duration)"]
  Ref --> Scorer
  Scorer --> Gate{"Score >= --min 85?"}
  Gate -- "No: Read out/score/score.json advice" --> Agent["Autonomous Agent / Developer Edits Worst ShotNN.tsx"]
  Agent --> Render
  Gate -- "Yes: Exit 0" --> Converged["Converged Branded Remake + Side-by-Side compare.mp4"]
```

### 2. Autonomous Agent Convergence Loop

Every scaffolded workspace includes a pre-wired `CLAUDE.md` contract and an `npm run loop` script (`remotion render && remake-anything score`), turning visual video reconstruction into a deterministic hill-climbing loop:

```mermaid
sequenceDiagram
  autonumber
  participant Agent as Coding Agent (Claude Code)
  participant CLI as remake-anything CLI
  participant FF as FFmpeg / FFprobe
  participant Remotion as Remotion Renderer

  Agent->>CLI: remake-anything reference.mp4 -o my-remake
  CLI->>FF: probe streams + detectCuts(threshold=0.3) + rgbFrames(10fps) + audioEnvelope(8kHz)
  FF-->>CLI: Cut timestamps, RGB buffers, PCM s16le samples, midpoint keyframes
  CLI-->>Agent: Scaffold timeline.ts, brand.ts, Remake.tsx, Shot01..ShotNN.tsx, REMAKE.md, CLAUDE.md

  loop Until Score >= 85 (exit code 0)
    Agent->>Remotion: npm run render (Remake -> out/remake.mp4)
    Remotion-->>Agent: Candidate MP4 rendered with frame-exact Series durations
    Agent->>CLI: remake-anything score reference.mp4 out/remake.mp4 -o out/score --min 85
    CLI->>FF: Per-frame SSIM (320x180@10fps) + CIELAB dE + Cut-F1 + Motion L1 + Audio Pearson r
    FF-->>CLI: Raw signal metrics
    CLI-->>Agent: score.json + score.html + Per-Shot Delta Advice (exit 1 if < 85)
    Agent->>Agent: Inspect lowest-scoring ShotNN.tsx & public/reference/shot-NN.png, refine layout/palette/motion
  end
```

---

## Mathematical & Perceptual Scoring Model

All measurements execute locally via `ffmpeg` and deterministic TypeScript signal routines in [`src/score.ts`](./src/score.ts), [`src/color.ts`](./src/color.ts), and [`src/analyze.ts`](./src/analyze.ts) — no external models, network calls, or non-deterministic sampling.

| Axis | Weight | Signal Extraction & Normalization Formula | Purpose |
|---|---:|---|---|
| **Visual (`visual`)** | **35%** | Resamples both streams to $320 \times 180$ luma grayscale at $10\text{ fps}$ (`flags=area, setsar=1`), computes per-frame FFmpeg structural similarity $\text{SSIM}_t \in [0, 1]$, averages per reference shot window, and weights by shot duration. | Spatial layout, typography placement, silhouette, and contrast structure. |
| **Color (`color`)** | **20%** | Linearizes sRGB via IEC 61966-2-1 ($\gamma = 2.4$), transforms to CIE XYZ (D65) and CIELAB ($L^*a^*b^*$). Computes Euclidean $\Delta E^*_{ab} = \lVert \overline{\text{Lab}}_{\text{ref}} - \overline{\text{Lab}}_{\text{cand}} \rVert_2$ per shot, normalized as $s_{\text{color}} = \max(0, 1 - \Delta E^*_{ab} / 50)$. | Perceptually uniform chromatic and luminance fidelity per shot. |
| **Cuts (`cuts`)** | **20%** | Runs hard-cut detection (`gt(scene, 0.3)`, minimum shot length $0.25\text{ s}$) on both videos and performs greedy bipartite matching within $\pm 0.25\text{ s}$ tolerance: $F_1 = \frac{2PR}{P + R}$. | Editorial rhythm, cut boundary precision, and absence of spurious transitions. |
| **Motion (`motion`)** | **10%** | Computes mean normalized $L_1$ frame-to-frame pixel difference $m = \frac{1}{(N-1) \cdot 3WH \cdot 255}\sum_t \lVert I_t - I_{t-1} \rVert_1$ on $64 \times 36$ RGB frames at $10\text{ fps}$: $s_{\text{motion}} = 1 - \min\!\left(1, \frac{\lvert m_{\text{ref}} - m_{\text{cand}} \rvert}{\max(m_{\text{ref}}, m_{\text{cand}}, 0.01)}\right)$. | Kinetic energy parity (`static`, `subtle motion`, `moving`, `fast motion`). |
| **Audio (`audio`)** | **10%** | Decodes mono `s16le` PCM at $8\text{ kHz}$, computes RMS amplitude over $50\text{ ms}$ hops, and evaluates clamped Pearson correlation $s_{\text{audio}} = \max(0, r(E_{\text{ref}}, E_{\text{cand}}))$. *Automatically omitted and remaining weights re-normalized to 100% if either video has no audio track.* | Dynamic loudness contour and musical hit synchronization. |
| **Duration (`duration`)** | **5%** | $s_{\text{duration}} = \frac{\min(T_{\text{ref}}, T_{\text{cand}})}{\max(T_{\text{ref}}, T_{\text{cand}})}$. | Total runtime invariance. |

### Per-Shot Ranking & Diagnostic Advice Generation

To prevent agents from chasing frame-level noise, candidate frames are partitioned strictly along the **reference video's shot boundaries**. Each shot $k$ receives a localized composite score:

$$S_{\text{shot}, k} = \operatorname{round}\!\Big(100 \times \big(0.50 \cdot s_{\text{visual}, k} + 0.30 \cdot s_{\text{color}, k} + 0.20 \cdot s_{\text{motion}, k}\big)\Big)$$

The scorer sorts shots ascending by $S_{\text{shot}, k}$ and emits concrete remediation instructions for the three weakest shots alongside global structural diagnostics:
- **Chromatic drift** ($s_{\text{color}, k} < 0.70$): reports exact $\Delta E$ magnitude and dominant hex swatches (`reference #fc0000 #fdfafb vs yours #ffff00`).
- **Structural divergence** ($s_{\text{visual}, k} < 0.60$): flags layout/shape mismatch for side-by-side keyframe inspection.
- **Kinetic mismatch** ($s_{\text{motion}, k} < 0.60$): specifies directionality (`add more movement (reference is busier)` vs. `calm it down (reference moves less)`).
- **Editorial & container checks**: flags duration drift ($> 0.20\text{ s}$), aspect-ratio mismatch, missing/extra cut timestamps, and low audio envelope correlation ($< 0.50$).

---

## Generated Remotion Project Anatomy

Running `remake-anything reference.mp4 -o my-remake` generates a self-contained, type-safe Remotion v4 + React 19 workspace:

```text
my-remake/
├── package.json                 # Scripts: dev (Remotion Studio), render, score, loop
├── tsconfig.json                # Strict ES2022 + react-jsx configuration
├── remotion.config.ts           # Deterministic JPEG frame output & overwrite config
├── REMAKE.md                    # Shot-by-shot markdown brief (timestamps, frames, palettes, BPM)
├── CLAUDE.md                    # Autonomous convergence instructions for Claude Code / agents
├── reference.mp4                # Local copy of reference video (automatically git-ignored)
├── public/
│   └── reference/
│       ├── shot-01.png          # Midpoint reference keyframes for onion-skin alignment
│       └── shot-NN.png
└── src/
    ├── index.ts                 # registerRoot(RemotionRoot)
    ├── Root.tsx                 # <Composition id="Remake" ... defaultProps={{ showReference: false }} />
    ├── timeline.ts              # Immutable FPS, WIDTH, HEIGHT, TOTAL_FRAMES, SHOTS, and BEATS[]
    ├── brand.ts                 # Centralized brand name, font stack, extracted palette, per-shot copy
    ├── Remake.tsx               # <Series> orchestrator locking each ShotNN to exact frame counts
    └── shots/
        ├── Shot01.tsx           # Editable per-shot React component seeded with reference palette & motion
        └── ShotNN.tsx
```

Key architectural invariants of the generated project:
1. **Frame-Locked `<Series>` Timeline (`src/timeline.ts` & `src/Remake.tsx`)**: Cut boundaries are Structural Constants. Editing animations inside `Shot02.tsx` cannot accidentally shift the cut timing of `Shot03.tsx`.
2. **Onion-Skin Reference Overlay (`showReference` prop)**: Every generated `ShotNN.tsx` supports `<Remake showReference={true} />` in Remotion Studio, rendering `public/reference/shot-NN.png` at `35%` opacity over your live React canvas for pixel-accurate layout alignment while keeping final renders 100% clean (`showReference: false`).
3. **Single-File Re-Branding (`src/brand.ts`)**: Aggregates palette weights across all shots to surface primary, background, and accent tokens alongside an array of per-shot text lines.

---

## Full CLI Reference

Requires **Node.js `>= 18.17`** and **`ffmpeg` + `ffprobe`** on `PATH` (or pointed to via `FFMPEG_PATH` and `FFPROBE_PATH` environment variables).

```bash
# 1. One-step initialize: analyze reference + scaffold Remotion project + copy git-ignored reference
remake-anything <video> [-o <project-dir>] [--threshold <0..1>]
remake-anything init <video> [-o <project-dir>] [--threshold <0..1>]

# 2. Analyze only: emit analysis.json, REMAKE.md, and shots/shot-NN.png keyframes
remake-anything analyze <video> [-o <analysis-dir>] [--threshold 0.3]

# 3. Scaffold Remotion TSX workspace from an existing analysis directory
remake-anything scaffold <analysis-dir> [-o <project-dir>] [--target remotion|hyperframes]

# 4. Score a candidate render against the reference (writes score.json + score.html when -o is set)
remake-anything score <reference> <candidate> [-o <report-dir>] [--min <0..100>] [--video <compare.mp4>]

# 5. Render a synchronized 30fps side-by-side comparison MP4 (reference left, candidate right)
remake-anything compare <reference> <candidate> [-o <compare.mp4>]

# 6. Launch the interactive guided menu (also auto-launches when invoked with 0 args in a TTY)
remake-anything wizard

# 7. Start the zero-dependency JSON-RPC 2.0 stdio Model Context Protocol (MCP) server
remake-anything mcp
```

### Flags & Exit Codes

| Flag / Env | Applicable Commands | Default | Description |
|---|---|---|---|
| `-o <path>` | `init`, `analyze`, `scaffold`, `score`, `compare` | Derived from input | Output directory (for projects/reports) or output `.mp4` path (for `compare`). |
| `--target <name>` | `init`, `scaffold` | `remotion` | Scaffold target: `remotion` (typed TSX project) or `hyperframes` (single `index.html` with a GSAP timeline locked to the same shot frames and palette). |
| `--threshold <num>` | `init`, `analyze` | `0.3` | FFmpeg scene-cut sensitivity (`0.0`–`1.0`). Lower values detect subtler cuts (`0.18`–`0.25`). |
| `--min <score>` | `score` | *unset* | Minimum passing composite score (`0`–`100`). Exits with code `1` if `score < min`. |
| `--video [path]` | `score` | `compare.mp4` | Also render a side-by-side comparison video alongside scoring. |
| `FFMPEG_PATH` | All | `ffmpeg` | Custom path to `ffmpeg` executable. |
| `FFPROBE_PATH` | All | `ffprobe` | Custom path to `ffprobe` executable. |

- **Exit `0`**: Command succeeded (and `score >= --min` when `--min` is specified).
- **Exit `1`**: Missing input file, `ffmpeg` execution error, or candidate score fell below `--min`.
- **Exit `2`**: Unknown CLI subcommand.

---

## Programmatic TypeScript API

`remake-anything` ships complete ESM builds and strict `.d.ts` type declarations (`./dist/index.d.ts`) with zero runtime dependencies.

```typescript
import {
  analyzeVideo,
  scaffoldRemotionProject,
  scoreVideos,
  renderComparisonVideo,
  rgbToLab,
  deltaE,
  WEIGHTS,
  type VideoAnalysis,
  type SimilarityReport,
  type ShotScore,
} from 'remake-anything';

// 1. Deconstruct a reference video into shots, palettes, motion energy, and audio beats
const analysis: VideoAnalysis = await analyzeVideo('./reference.mp4', {
  outDir: './.analysis',
  threshold: 0.3,
  sampleFps: 10,
});

console.log(`Detected ${analysis.shots.length} shots at ${analysis.fps} fps (BPM: ${analysis.bpm ?? 'n/a'})`);

// 2. Scaffold an editable Remotion TSX project locked to the reference timeline
const writtenFiles: string[] = scaffoldRemotionProject(analysis, './.analysis', './my-remake', {
  name: 'branded-product-launch',
});

// 3. Score a rendered candidate video against the reference
const report: SimilarityReport = await scoreVideos('./reference.mp4', './my-remake/out/remake.mp4', {
  outDir: './my-remake/out/score',
  sampleFps: 10,
});

if (report.score < 85) {
  const worst: ShotScore = [...report.shots].sort((a, b) => a.score - b.score)[0];
  console.warn(`Score ${report.score}/100 — prioritize Shot #${worst.index}:`, report.advice);
}

// 4. Render a side-by-side H.264 comparison video
await renderComparisonVideo('./reference.mp4', './my-remake/out/remake.mp4', './compare.mp4', {
  height: 540,
});

// 5. Direct perceptual CIELAB colour utilities
const dE = deltaE(rgbToLab([252, 0, 0]), rgbToLab([224, 16, 16]));
```

### Core Exported Types

| Exported Type / Function | Module | Description |
|---|---|---|
| `analyzeVideo` / `analyze` | `analyze` | Full reference deconstruction (`VideoAnalysis`), writing `analysis.json`, `REMAKE.md`, and `shots/shot-NN.png`. |
| `detectCuts`, `onsets`, `estimateBpm`, `shotStats`, `brief` | `analyze` | Scene boundary detector, spectral-flux audio onset picker, median IOI BPM estimator, and Markdown brief formatter. |
| `scaffoldRemotionProject` / `scaffold`, `brandFromAnalysis` | `scaffold` | Remotion TSX code generator and weighted brand palette extractor (`ScaffoldOptions`, `BrandPalette`). |
| `scoreVideos` / `score`, `renderComparisonVideo` / `compareVideo` | `score` | 6-axis perceptual similarity evaluator (`SimilarityReport`) and `hstack` side-by-side MP4 renderer. |
| `ssimSeries`, `cutF1`, `pearson`, `renderScoreHtml`, `WEIGHTS` | `score` | Per-frame luma SSIM runner, tolerance-window cut F1 matcher, Pearson correlation, and dark-mode HTML report builder. |
| `rgbToLab`, `deltaE`, `kmeans`, `meanLab`, `luma`, `toHex`, `hexToRgb` | `color` | Linearized sRGB → CIELAB transforms, $\Delta E^*_{ab}$, Rec. 709 luma, and deterministic k-means++ clustering. |
| `probe`, `rgbFrames`, `audioEnvelope`, `extractFrame`, `exec` | `ff` | Low-level `ffprobe` stream metadata (`VideoMetadata`) and raw RGB24 / PCM `s16le` buffer decoders. |
| `runWizard` / `wizard` | `wizard` | Zero-dependency interactive guided menu (`node:readline/promises`) supporting live TTYs and piped `stdin`. |
| `startMcpServer`, `handleMcpMessage`, `MCP_TOOLS` | `mcp-server` | Built-in newline-delimited JSON-RPC 2.0 stdio MCP server exposing analyze, scaffold, and 6-axis score tools. |

---

## CI & Headless Agent Loop Integration

### Turnkey Shell Loop Runner (`scripts/remake-loop.sh`)

Use [`scripts/remake-loop.sh`](./scripts/remake-loop.sh) to automate `npm run render` → `remake-anything score` → `remake_convergence.py` tracking up to `--max-iters` until `--min` similarity is reached:

```bash
npx remake-anything ./reference.mp4 -o ./my-remake
(cd ./my-remake && npm install)

bash ./scripts/remake-loop.sh \
  --project ./my-remake \
  --ref reference.mp4 \
  --min 90 \
  --max-iters 6 \
  --compare \
  --agent-cmd 'claude -p "Read CLAUDE.md, out/convergence/convergence.md, and latest score.json; refine the lowest-scoring src/shots/ShotNN.tsx without changing src/timeline.ts."'
```

Each iteration snapshots `score-iter-NN/score.json`, appends to `out/convergence/history.jsonl`, updates `out/convergence/convergence.md` + `out/convergence/convergence.svg`, and renders `out/compare.mp4` automatically as soon as the score crosses `--min`.

### Multi-Iteration Convergence Tracker & SVG Plotter (`python/remake_convergence.py`)

[`python/remake_convergence.py`](./python/remake_convergence.py) is a zero-dependency, type-annotated Python 3.9+ analyzer that tracks `score.json` snapshots across iterations, alerts on **stalled shots** or **regressing perceptual axes** (`SSIM` vs. `CIELAB ΔE` vs. `Motion`), and generates a standalone dark-mode **`convergence.svg`** curve plus a Markdown summary:

```bash
# Append a new iteration's score.json to JSONL history and regenerate SVG + Markdown reports
python python/remake_convergence.py \
  --history out/convergence/history.jsonl \
  --append out/score/score.json \
  --label iter-3 \
  --target 90 \
  --svg out/convergence/convergence.svg \
  --markdown out/convergence/convergence.md

# Or analyze multiple standalone score.json snapshots directly
python python/remake_convergence.py iter1/score.json iter2/score.json iter3/score.json --svg convergence.svg

# Run built-in zero-dependency self-test
python python/remake_convergence.py --self-test
```

### Custom Autonomous Headless Agent Convergence Script

Combine `remake-anything score --min 85` with Claude Code (or any CLI coding agent) to iterate automatically until the perceptual quality bar is met:

```bash
#!/usr/bin/env bash
set -euo pipefail

npx remake-anything ./reference.mp4 -o ./remake-workspace
cd ./remake-workspace
npm install

MAX_ITERS=6
for ((i=1; i<=MAX_ITERS; i++)); do
  echo "=== Iteration $i/$MAX_ITERS ==="
  npm run render
  if npx remake-anything score reference.mp4 out/remake.mp4 -o out/score --min 85; then
    echo "Converged at >= 85/100 on iteration $i!"
    npx remake-anything compare reference.mp4 out/remake.mp4 -o out/compare.mp4
    exit 0
  fi
  claude -p "Read CLAUDE.md, REMAKE.md, and out/score/score.json. Inspect public/reference/ and out/score/frames/, then update the lowest-scoring src/shots/ShotNN.tsx to resolve the advice while keeping exact timeline.ts frame counts."
done

echo "Did not reach --min 85 within $MAX_ITERS iterations." >&2
exit 1
```

### Bundled Agent Skill (`SKILL.md`)

This repository ships an agent skill definition at [`skills/remake-anything/SKILL.md`](./skills/remake-anything/SKILL.md) compatible with Claude Code and agent skill loaders, encoding the non-negotiable structural rules (preserve `timeline.ts` frame counts, re-skin via `brand.ts`, never copy reference content).

### GitHub Actions Regression Gate

Use the official composite action `kim40404/remake-anything@v0.1.2` (or `remake-anything score --min` directly) in CI to ensure edits to shared Remotion components never regress timing, cut F1, or brand palette fidelity:

```yaml
- name: Render Remotion Candidate
  run: npm run render

- name: Gate 6-Axis Perceptual Similarity
  uses: kim40404/remake-anything@v0.1.2
  with:
    reference: fixtures/reference.mp4
    candidate: out/remake.mp4
    min-score: "85"
    out-dir: out/score
```

---

## Copyright & Responsible Use

`remake-anything` is an **editorial structure and motion-system analysis tool**, not a content cloner:

- **Recreate structure, never copyrighted content**: Study and match shot cadence, cut rhythm, chromatic balance, and kinetic energy — always supply your own brand copy, typography, original footage, illustrations, and licensed audio.
- **Zero reference media leakage**: `reference.mp4` and `.analysis/` are automatically added to the generated project's `.gitignore`. Extracted keyframes in `public/reference/` exist strictly for local Remotion Studio onion-skinning (`showReference={true}`) and are disabled by default (`showReference: false`) in production renders.

---

## Development & Verification

```bash
git clone https://github.com/kim40404/remake-anything.git
cd remake-anything
npm install
npm run typecheck                             # tsc --noEmit (strict TypeScript 5.8+)
npm test                                      # builds dist/ + synthesizes test MP4s via ffmpeg + runs full test suite
python python/remake_convergence.py --self-test  # verifies multi-iteration history, stall/regression detection & SVG output
```

The automated test suite ([`test/remake.test.js`](./test/remake.test.js)) synthesizes multi-shot H.264 + AAC test fixtures on the fly with `ffmpeg` and verifies:
- Public TypeScript barrel exports and strict declaration outputs (`dist/*.d.ts`).
- CIELAB D65 white-point accuracy, $\Delta E^*_{ab}$ symmetry, and deterministic k-means++ cluster weights.
- Cut-boundary $F_1$ tolerance matching, Pearson correlation, spectral-flux onset detection, and 120 BPM estimation.
- Frame-exact scene detection (`2.00s`, `3.50s` → `[60, 45, 75]` frames), dominant RGB swatch extraction, beat-aligned cut counting, and `REMAKE.md` table generation.
- Identity scoring (`score(ref, ref) === 100`), high-similarity scoring (`>= 80`), divergent candidate rejection (`<= 50`) with missing-cut and $\Delta E$ advice, HTML report generation, and side-by-side MP4 rendering.
- End-to-end Remotion TSX project scaffolding and CLI `--min` exit-code gating (plus full Remotion `tsc` + headless render verification when `REMAKE_TEST_NODE_MODULES` is set).

---

## Roadmap

- [ ] Soft-transition detection (cross-dissolves, fades, and whip-pans alongside hard scene cuts)
- [ ] Per-shot on-screen text OCR to pre-populate `src/brand.ts` layout slots and typography scale
- [ ] Homography / optical-flow camera motion classification (static vs. pan, zoom, and handheld shake)
- [ ] Built-in `remake-anything iterate` command driving headless coding agents automatically until `--min` converges
- [ ] Additional output targets alongside Remotion TSX (e.g., HyperFrames HTML compositions)

---

## License

Released under the [MIT License](./LICENSE).
