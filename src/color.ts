/** Colour helpers: sRGB → CIELAB, ΔE76, a tiny deterministic k-means. */

export type RgbTuple = [number, number, number];
export type LabTuple = [number, number, number];

export interface PaletteSwatch {
  hex: string;
  weight: number;
}

export interface KMeansCluster {
  center: RgbTuple;
  weight: number;
}

function lin(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab([r, g, b]: readonly [number, number, number] | readonly number[]): LabTuple {
  const R = lin(r), G = lin(g), B = lin(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function deltaE(
  a: readonly [number, number, number] | readonly number[],
  b: readonly [number, number, number] | readonly number[],
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function toHex([r, g, b]: readonly [number, number, number] | readonly number[]): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function hexToRgb(hex: string): RgbTuple {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/** Mean Lab colour of a list of RGB frames (Buffers). */
export function meanLab(frames: readonly Uint8Array[]): LabTuple {
  if (!frames.length) return [0, 0, 0];
  let L = 0, A = 0, B = 0, n = 0;
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 3 * 3) {
      const [l, a, b] = rgbToLab([f[i], f[i + 1], f[i + 2]]);
      L += l; A += a; B += b; n++;
    }
  }
  if (!n) return [0, 0, 0];
  return [L / n, A / n, B / n].map((v) => Math.round(v * 100) / 100) as LabTuple;
}

export function luma(f: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < f.length; i += 3) s += 0.2126 * f[i] + 0.7152 * f[i + 1] + 0.0722 * f[i + 2];
  return s / (f.length / 3) / 255;
}

/** Deterministic k-means++-ish on RGB points. Returns [{ center:[r,g,b], weight }]. */
export function kmeans(
  points: ReadonlyArray<RgbTuple | readonly number[]>,
  k = 5,
  iters = 12,
): KMeansCluster[] {
  if (!points.length) return [];
  // init: farthest-point from the mean, deterministic
  const mid = points[Math.floor(points.length / 2)];
  const centers: RgbTuple[] = [[mid[0], mid[1], mid[2]]];
  while (centers.length < Math.min(k, points.length)) {
    let best: RgbTuple | readonly number[] | null = null;
    let bestD = -1;
    for (let i = 0; i < points.length; i += Math.max(1, Math.floor(points.length / 2000))) {
      const p = points[i];
      const d = Math.min(...centers.map((c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2));
      if (d > bestD) { bestD = d; best = p; }
    }
    if (bestD <= 0 || !best) break;
    centers.push([best[0], best[1], best[2]]);
  }
  let counts: number[] = [];
  for (let it = 0; it < iters; it++) {
    const sums: RgbTuple[] = centers.map(() => [0, 0, 0]);
    counts = centers.map(() => 0);
    for (const p of points) {
      let bi = 0, bd = Infinity;
      for (let j = 0; j < centers.length; j++) {
        const c = centers[j];
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      sums[bi][0] += p[0]; sums[bi][1] += p[1]; sums[bi][2] += p[2]; counts[bi]++;
    }
    for (let j = 0; j < centers.length; j++) {
      if (counts[j]) {
        centers[j] = [
          sums[j][0] / counts[j],
          sums[j][1] / counts[j],
          sums[j][2] / counts[j],
        ];
      }
    }
  }
  return centers
    .map((c, j): KMeansCluster => ({
      center: [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])],
      weight: counts[j] / points.length,
    }))
    .filter((c) => c.weight > 0.01);
}
