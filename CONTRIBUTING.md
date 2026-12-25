# Contributing to `remake-anything`

Thank you for contributing to `remake-anything`! This guide covers local setup, architectural invariants, and verification checks required before opening a pull request.

## Prerequisites

- **Node.js `>= 18.17`** (ESM + built-in `node:test` runner)
- **`ffmpeg` and `ffprobe`** available on `PATH` (or configured via `FFMPEG_PATH` / `FFPROBE_PATH`)
- **Python `>= 3.9`** *(optional, zero third-party packages)* — required when modifying or testing [`python/remake_convergence.py`](./python/remake_convergence.py)
- **POSIX Bash** *(optional)* — required when modifying [`scripts/remake-loop.sh`](./scripts/remake-loop.sh)

## Local Setup & Verification

```bash
git clone https://github.com/kim40404/remake-anything.git
cd remake-anything
npm install

# 1. Strict TypeScript typecheck (no emit)
npm run typecheck

# 2. Build dist/ + synthesize FFmpeg test fixtures + run full test suite
npm test

# 3. Verify the zero-dependency Python convergence tracker & SVG plotter
python python/remake_convergence.py --self-test
```

## Core Architectural Invariants

1. **Zero npm Runtime Dependencies**:
   `remake-anything` intentionally ships with `0` runtime dependencies in `package.json` (and `0` pip packages in `python/remake_convergence.py`). All video/audio decoding uses local `ffmpeg`/`ffprobe` stdio pipes and pure TypeScript/Python signal routines. Do not add runtime packages without prior maintainer agreement.
2. **Deterministic Signal Processing**:
   Given identical input streams, `analyze` and `score` must return identical results across runs. Avoid unseeded `Math.random()` calls (for example, `kmeans` in `src/color.ts` uses deterministic farthest-point initialization).
3. **Immutable Shot Frame Budgets**:
   Generated Remotion workspaces lock `TOTAL_FRAMES` and per-shot `frames` inside `src/timeline.ts`. Any changes to `src/scaffold.ts` must preserve exact frame summation (`sum(shots.map(s => s.frames)) === TOTAL_FRAMES`) and keep `showReference` disabled (`false`) by default.
4. **Strict TypeScript & Public Exports**:
   All source files under `src/` compile with `"strict": true` (`tsconfig.json`). Export public types and functions cleanly through [`src/index.ts`](./src/index.ts).
5. **No Copyrighted Media in Fixtures**:
   Never commit third-party copyrighted MP4s or keyframes. All automated tests synthesize deterministic multi-shot H.264 + AAC clips on the fly via [`fixtures/make-video.js`](./fixtures/make-video.js).

## Pull Request Checklist

- [ ] `npm run typecheck` passes with zero errors.
- [ ] `npm test` passes across synthesized FFmpeg fixtures and leaves zero untracked temporary files.
- [ ] `python python/remake_convergence.py --self-test` passes if touching `python/`, `scripts/`, or `score.json` schemas.
- [ ] Shell scripts under `scripts/` retain LF (`\n`) line endings (`.gitattributes` enforces `*.sh text eol=lf`).
- [ ] `README.md` CLI flags, exported types, or scoring documentation are updated if public behavior changed.

## License

By contributing to `remake-anything`, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
