/** Colour helpers: sRGB → CIELAB, ΔE76, a tiny deterministic k-means. */

function lin(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab([r, g, b]) {
  const R = lin(r), G = lin(g), B = lin(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function deltaE(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function toHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** Mean Lab colour of a list of RGB frames (Buffers). */
export function meanLab(frames) {
  if (!frames.length) return [0, 0, 0];
  let L = 0, A = 0, B = 0, n = 0;
  for (const f of frames) {
    for (let i = 0; i < f.length; i += 3 * 3) {
      const [l, a, b] = rgbToLab([f[i], f[i + 1], f[i + 2]]);
      L += l; A += a; B += b; n++;
    }
  }
  return [L / n, A / n, B / n].map((v) => Math.round(v * 100) / 100);
}

export function luma(f) {
  let s = 0;
  for (let i = 0; i < f.length; i += 3) s += 0.2126 * f[i] + 0.7152 * f[i + 1] + 0.0722 * f[i + 2];
  return s / (f.length / 3) / 255;
}

/** Deterministic k-means++-ish on RGB points. Returns [{ center:[r,g,b], weight }]. */
export function kmeans(points, k = 5, iters = 12) {
  if (!points.length) return [];
  // init: farthest-point from the mean, deterministic
  const centers = [points[Math.floor(points.length / 2)].slice()];
  while (centers.length < Math.min(k, points.length)) {
    let best = null, bestD = -1;
    for (let i = 0; i < points.length; i += Math.max(1, Math.floor(points.length / 2000))) {
      const p = points[i];
      const d = Math.min(...centers.map((c) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2));
      if (d > bestD) { bestD = d; best = p; }
    }
    if (bestD <= 0) break;
    centers.push(best.slice());
  }
  let counts = [];
  for (let it = 0; it < iters; it++) {
    const sums = centers.map(() => [0, 0, 0]);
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
    for (let j = 0; j < centers.length; j++) if (counts[j]) centers[j] = sums[j].map((s) => s / counts[j]);
  }
  return centers.map((c, j) => ({ center: c.map(Math.round), weight: counts[j] / points.length })).filter((c) => c.weight > 0.01);
}
