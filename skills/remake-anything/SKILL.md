---
name: remake-anything
description: Recreate the structure of a reference video (shots, timing, palette, motion) as an editable Remotion project and iterate with a similarity score. Use when the user shares a video they like and wants one "like this" with their own brand, or asks to match a reference edit.
---

# remake-anything

## Steps

1. `npx remake-anything <reference> -o <name>-remake` (needs ffmpeg). Show the user the shot table it prints.
2. `cd <name>-remake && npm install`. Read `REMAKE.md` and look at `public/reference/shot-*.png`.
3. Ask the user for their content: brand name, colours (or keep the reference palette), one line of text per shot, logo or footage. Put it in `src/brand.ts` and `public/`.
4. Rebuild each shot in `src/shots/ShotNN.tsx`. Keep every frame count from `src/timeline.ts`.
5. `npm run loop` (render + score). Read `out/score/score.json`: fix the shot with the lowest score first, following `advice`. Repeat.
6. Stop at score ≥ 85 or when the user is happy. Report the score, what changed, and the remaining advice. Offer `remake-anything compare reference.mp4 out/remake.mp4` for a side-by-side video.

## Rules

- Copy structure, never content: no frames, logos, text or music from the reference in the output.
- Do not change shot durations to chase the score; timing is the point.
