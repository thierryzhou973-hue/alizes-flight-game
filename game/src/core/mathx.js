// Small maths used by every other module. Deterministic, no DOM.
export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

/** mulberry32: small, fast, reproducible PRNG (same sequence on every run). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable pseudo-noise in [-1, 1] from a scalar: camera shake, flicker, terrain. */
export function noise1(x) {
  const s = Math.sin(x * 12.9898) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/** Cheap deterministic hash of an integer to [0,1) — segment variation. */
export function hash01(n) {
  let x = (n | 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 2246822519);
  x = Math.imul(x ^ (x >>> 13), 3266489917);
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

/** Attempt to convert "#rrggbb" to {r,g,b}; null when the input is not hex. */
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Mix two "#rrggbb" colours; t = 0 gives a, t = 1 gives b. */
export function mixHex(a, b, t) {
  const ca = hexToRgb(a), cb = hexToRgb(b);
  if (!ca || !cb) return a;
  const k = clamp(t, 0, 1);
  const r = Math.round(lerp(ca.r, cb.r, k));
  const g = Math.round(lerp(ca.g, cb.g, k));
  const bl = Math.round(lerp(ca.b, cb.b, k));
  return `rgb(${r},${g},${bl})`;
}

/** rgba() string from "#rrggbb" plus alpha. */
export function rgba(hex, alpha) {
  const c = hexToRgb(hex);
  if (!c) return hex;
  return `rgba(${c.r},${c.g},${c.b},${clamp(alpha, 0, 1)})`;
}
