<div align="center">

# remake-anything

**Reference video in. Editable Remotion project out. A score that tells your agent what to fix next.**

Other tools describe a video. remake-anything closes the loop: it cuts the reference into shots, builds a
Remotion project with the **same timeline, frame counts and palette**, then scores your render against the
reference, shot by shot, so you (or Claude Code) iterate until it matches.

[![CI](https://github.com/kim40404/remake-anything/actions/workflows/ci.yml/badge.svg)](https://github.com/kim40404/remake-anything/actions)
![deps](https://img.shields.io/badge/runtime%20deps-0%20(%2B%20ffmpeg)-brightgreen)
![license](https://img.shields.io/badge/license-MIT-blue)

```bash
npx remake-anything reference.mp4 -o my-remake
cd my-remake && npm install && npm run loop      # render + score
```

</div>

```
$ npx remake-anything reference.mp4 -o my-remake
640×360 · 30 fps · 6.00s · 3 shots
  #1     0.00–2.00     60f  subtle motion #fc0000 #fdfafb
  #2     2.00–3.50     45f  subtle motion #0000fd #fcfcfd
  #3     3.50–6.00     75f  subtle motion #007f00 #fafdfa

$ npm run loop        # first render of the untouched scaffold
Score 91/100  (visual 95 · color 95 · cuts 100 · motion 45 · duration 100)
  shot 1     86/100  0–2s
  shot 2     85/100  2–3.5s
  shot 3     84/100  3.5–6s

Fix next:
  - Shot 3 (3.5–6s, 84/100): add more movement (reference is busier).
  - Shot 2 (2–3.5s, 85/100): add more movement (reference is busier).
  - Shot 1 (0–2s, 86/100): add more movement (reference is busier).
```

(Real output on the synthetic test video from `npm test`. On real footage the first score is lower; that is what the loop is for.)

## The loop

```
reference.mp4 ──analyze──▶ shots, cuts, frame counts, palettes, motion, beats, keyframes (REMAKE.md)
                  │
               scaffold──▶ Remotion project: one component per shot, <Series> with exact frame counts,
                  │         brand.ts (swap colours/fonts/text in one place), onion-skin reference overlay
                  ▼
        you / Claude edit shots ──▶ npm run render ──▶ remake-anything score ──▶ advice per shot ──┐
                  ▲                                                                                 │
                  └─────────────────────────────── fix the worst shot ◀─────────────────────────────┘
```

The generated project includes a `CLAUDE.md`, so inside it you can just say *"make it match the reference"*.
Claude Code edits the worst shot, runs `npm run loop`, reads `out/score/score.json`, and repeats.

## What it measures

| Component | How | Weight |
|---|---|---|
| **visual** | per-frame SSIM (ffmpeg) after resampling both videos to the same size and 10 fps | 35 |
| **color** | ΔE (CIELAB) between mean colours of the same time window, per shot | 20 |
| **cuts** | F1 of cut times (scene detection), 0.25 s tolerance | 20 |
| **motion** | frame-to-frame energy per shot, reference vs yours | 10 |
| **audio** | correlation of loudness envelopes (if both have audio) | 10 |
| **duration** | length ratio | 5 |

Every number is reproducible and runs locally with ffmpeg: no model, no upload, no cost.

## Commands

```bash
remake-anything <video> [-o project]                    # analyze + scaffold (copies the reference as reference.mp4, git-ignored)
remake-anything analyze <video> [-o dir] [--threshold 0.3]   # analysis.json, REMAKE.md, shots/shot-NN.png
remake-anything scaffold <analysis-dir> [-o project]
remake-anything score <reference> <candidate> [-o dir] [--min 85] [--video compare.mp4]
remake-anything compare <reference> <candidate> [-o compare.mp4]   # side-by-side video
```

`score -o dir` writes `score.json` and `score.html` (reference vs your keyframe per shot, palettes, tips).
`--min` makes it exit 1 below a threshold, handy for an agent loop or CI.

## The generated project

```
my-remake/
├── src/timeline.ts      FPS, size, per-shot frame counts, palettes, beat times
├── src/brand.ts         name, font, colours, one text line per shot: re-brand everything here
├── src/Remake.tsx       <Series> of shots with the reference's exact durations
├── src/shots/ShotNN.tsx one editable component per shot (starts with the shot's colours and motion level)
├── public/reference/    keyframes; set showReference to overlay them while you work in Remotion Studio
├── REMAKE.md            the shot list
└── CLAUDE.md            instructions for the agent loop
```

## Use it responsibly

Remake the **structure**: timing, pacing, colour, layout, energy. Use your own footage, text, logos and
music. The tool never copies frames or audio into your render; keyframes are only a local reference.
Respect the copyright of the videos you study.

## Development

```bash
npm test   # builds synthetic reference / close / wrong videos with ffmpeg and checks: exact cut times
           # and frame counts, dominant colours, beats on cuts, score(identical)=100, close ≥ 80, wrong ≤ 50,
           # concrete advice, the scaffold. With REMAKE_TEST_NODE_MODULES set it also type-checks the
           # project, renders it with Remotion and scores the render (cuts match exactly).
```

Needs Node ≥ 18.17 and ffmpeg. The generated project needs Remotion (installed by `npm install`).

## Roadmap

- [ ] OCR of on-screen text per shot (titles, captions)
- [ ] Camera-move detection (pan / zoom / shake)
- [ ] HyperFrames output
- [ ] Auto-iterate mode that calls Claude Code headless until `--min` is reached

## License

MIT
