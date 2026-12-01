/*
Deterministic synthetic inputs for the tests: markers rendered through a
perspective transform onto an RGBA canvas, and projected marker corners for the
pose estimators. Noise comes from a seeded PRNG, so every render is reproducible.
*/

export interface Point {
  x: number;
  y: number;
}

/** Image positions of a marker's top-left, top-right, bottom-right and bottom-left outer corners. */
export type Quad = [Point, Point, Point, Point];

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface SceneMarker {
  dictionary: string;
  id: number;
  quad: Quad;
  /** Bit indices to invert before rendering, to simulate read errors. */
  flipBits?: number[];
}

export interface Scene {
  name: string;
  width: number;
  height: number;
  markers: SceneMarker[];
  /** Amplitude of uniform pixel noise (0-255), drawn from a PRNG seeded with `seed`. */
  noise?: number;
  seed?: number;
  maxHammingDistance?: number;
}

/** Returns the bit string of a marker, in `Dictionary.codeList` format ('1' = white cell). */
export type BitsLookup = (dictionary: string, id: number) => string;

/** Corners of a `size` x `size` square centred on (cx, cy), rotated clockwise by `angle` degrees. */
export function squareQuad(cx: number, cy: number, size: number, angle = 0): Quad {
  const half = size / 2;
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corner = (dx: number, dy: number): Point => ({
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  });
  return [corner(-half, -half), corner(half, -half), corner(half, half), corner(-half, half)];
}

/** Coefficients [a, b, c, d, e, f, g, h] of the projective map from the unit square onto `quad`. */
function unitSquareToQuad(quad: Quad): number[] {
  const [p0, p1, p2, p3] = quad;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0;
  let h = 0;
  if (sx !== 0 || sy !== 0) {
    const dx1 = p1.x - p2.x;
    const dx2 = p3.x - p2.x;
    const dy1 = p1.y - p2.y;
    const dy2 = p3.y - p2.y;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  return [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + h * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + h * p3.y,
    p0.y,
    g,
    h,
  ];
}

function invert3x3(m: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det,
  ];
}

/** Small, fast, seedable PRNG (mulberry32) so noisy scenes are reproducible. */
export function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Renders a scene on a white canvas. Each marker is a grid of
 * (sqrt(nBits) + 2)^2 cells: a one-cell black border around the payload bits.
 * Every pixel averages 3 x 3 sub-samples, so edges are anti-aliased.
 */
export function renderScene(scene: Scene, bitsFor: BitsLookup): RGBAImage {
  const { width, height } = scene;
  const samples = 3;
  const markers = scene.markers.map((marker) => {
    let bits = bitsFor(marker.dictionary, marker.id);
    for (const index of marker.flipBits ?? []) {
      bits = bits.slice(0, index) + (bits[index] === '1' ? '0' : '1') + bits.slice(index + 1);
    }
    const inner = Math.sqrt(bits.length);
    if (!Number.isInteger(inner)) throw new Error(`bit string of length ${bits.length} is not square`);
    const [a, b, c, d, e, f, g, h] = unitSquareToQuad(marker.quad);
    return { bits, inner, cells: inner + 2, inverse: invert3x3([a, b, c, d, e, f, g, h, 1]) };
  });

  const random = prng(scene.seed ?? 1);
  const noise = scene.noise ?? 0;
  const data = new Uint8ClampedArray(width * height * 4);

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let sum = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = px + (sx + 0.5) / samples;
          const y = py + (sy + 0.5) / samples;
          let value = 255;
          for (const { bits, inner, cells, inverse: m } of markers) {
            const w = m[6] * x + m[7] * y + m[8];
            const u = (m[0] * x + m[1] * y + m[2]) / w;
            const v = (m[3] * x + m[4] * y + m[5]) / w;
            if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
            const col = Math.floor(u * cells);
            const row = Math.floor(v * cells);
            const border = row === 0 || col === 0 || row === cells - 1 || col === cells - 1;
            value = !border && bits[(row - 1) * inner + (col - 1)] === '1' ? 255 : 0;
          }
          sum += value;
        }
      }
      let gray = sum / (samples * samples);
      if (noise) gray += (random() * 2 - 1) * noise;
      const offset = (py * width + px) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = gray;
      data[offset + 3] = 255;
    }
  }

  return { width, height, data };
}

/** Rotation matrix for rotations about x, then y, then z (radians). */
export function rotationMatrix(ax: number, ay: number, az: number): number[][] {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
  return [
    [cy * cz, sx * sy * cz - cx * sz, cx * sy * cz + sx * sz],
    [cy * sz, sx * sy * sz + cx * cz, cx * sy * sz - sx * cz],
    [-sy, sx * cy, cx * cy],
  ];
}

/**
 * Projects the four corners of a square marker (side `modelSize`, in the posit
 * model order) with a pinhole camera of focal length `focalLength`. The result
 * is in the centred, y-up image coordinates that `Posit.pose` expects.
 */
export function projectMarker(modelSize: number, focalLength: number, rotation: number[][], translation: number[]): Point[] {
  const half = modelSize / 2;
  const model = [
    [-half, half, 0],
    [half, half, 0],
    [half, -half, 0],
    [-half, -half, 0],
  ];
  return model.map((p) => {
    const cam = [0, 1, 2].map((r) => rotation[r][0] * p[0] + rotation[r][1] * p[1] + rotation[r][2] * p[2] + translation[r]);
    return { x: (focalLength * cam[0]) / cam[2], y: (focalLength * cam[1]) / cam[2] };
  });
}

export interface ReferencePose {
  name: string;
  rotation: [number, number, number];
  translation: [number, number, number];
}

/** Poses for the pose estimation tests. */
export const referencePoses: ReferencePose[] = [
  { name: 'fronto-parallel', rotation: [0, 0, 0], translation: [0, 0, 500] },
  { name: 'slight-tilt', rotation: [0.3, -0.2, 0.1], translation: [20, -15, 400] },
  { name: 'strong-tilt', rotation: [-0.5, 0.4, 1.2], translation: [-30, 40, 800] },
  { name: 'rolled', rotation: [0.1, 0.6, -2.0], translation: [5, 5, 300] },
  { name: 'far', rotation: [0.8, 0, 0.5], translation: [0, 0, 1000] },
];
