/*
Copyright (c) 2011 Juan Mellado

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/

/*
References:
- "OpenCV: Open Computer Vision Library"
  http://sourceforge.net/projects/opencvlibrary/
- "Stack Blur: Fast But Goodlooking"
  https://web.archive.org/web/20200728135337/http://incubator.quasimondo.com/processing/fast_blur_deluxe.php
*/

export interface Point {
  x: number;
  y: number;
}

/** Writable pixel storage: a plain array or any typed array. */
export interface PixelBuffer {
  [index: number]: number;
  readonly length: number;
}

/** Any image with pixel data, such as a canvas `ImageData` (RGBA) or a `CV.Image` (grayscale). */
export interface ImageLike {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** A contour traced by {@link findContours}; `hole` is true for inner borders. */
export type Contour = Point[] & { hole?: boolean };

/** A rectangular region of an image. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Single-channel image. The default `data` is a plain array that grows as functions write to it. */
export class Image {
  width: number;
  height: number;
  data: PixelBuffer;

  constructor(width?: number, height?: number, data?: PixelBuffer) {
    this.width = width || 0;
    this.height = height || 0;
    this.data = data || [];
  }
}

/** Converts an RGBA image to grayscale (BT.601 luma). */
export function grayscale(imageSrc: ImageLike, imageDst: Image): Image {
  const src = imageSrc.data, dst = imageDst.data, len = src.length;
  let i = 0, j = 0;

  for (; i < len; i += 4) {
    dst[j++] =
      (src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114 + 0.5) & 0xff;
  }

  imageDst.width = imageSrc.width;
  imageDst.height = imageSrc.height;

  return imageDst;
}

/** Binarizes a grayscale image: pixels above `threshold` become 255, the rest 0. */
export function threshold(imageSrc: ImageLike, imageDst: Image, threshold: number): Image {
  const src = imageSrc.data, dst = imageDst.data, len = src.length, tab: number[] = [];
  let i: number;

  for (i = 0; i < 256; ++i) {
    tab[i] = i <= threshold ? 0 : 255;
  }

  for (i = 0; i < len; ++i) {
    dst[i] = tab[src[i]];
  }

  imageDst.width = imageSrc.width;
  imageDst.height = imageSrc.height;

  return imageDst;
}

/**
 * Binarizes a grayscale image against its local mean (a stack box blur of
 * radius `kernelSize`): pixels darker than the mean by at least `threshold`
 * become 255, the rest 0.
 */
export function adaptiveThreshold(imageSrc: Image, imageDst: Image, kernelSize: number, threshold: number): Image {
  const src = imageSrc.data, dst = imageDst.data, len = src.length, tab: number[] = [];
  let i: number;

  stackBoxBlur(imageSrc, imageDst, kernelSize);

  for (i = 0; i < 768; ++i) {
    tab[i] = (i - 255 <= -threshold) ? 255 : 0;
  }

  for (i = 0; i < len; ++i) {
    dst[i] = tab[src[i] - dst[i] + 255];
  }

  imageDst.width = imageSrc.width;
  imageDst.height = imageSrc.height;

  return imageDst;
}

/** Computes the Otsu threshold of a grayscale image. */
export function otsu(imageSrc: ImageLike): number {
  const src = imageSrc.data, len = src.length, hist: number[] = [];
  let threshold = 0, sum = 0, sumB = 0, wB = 0, wF = 0, max = 0,
    mu: number, between: number, i: number;

  for (i = 0; i < 256; ++i) {
    hist[i] = 0;
  }

  for (i = 0; i < len; ++i) {
    hist[src[i]]++;
  }

  for (i = 0; i < 256; ++i) {
    sum += hist[i] * i;
  }

  for (i = 0; i < 256; ++i) {
    wB += hist[i];
    if (0 !== wB) {

      wF = len - wB;
      if (0 === wF) {
        break;
      }

      sumB += hist[i] * i;

      mu = (sumB / wB) - ((sum - sumB) / wF);

      between = wB * wF * mu * mu;

      if (between > max) {
        max = between;
        threshold = i;
      }
    }
  }

  return threshold;
}

export const stackBoxBlurMult: number[] =
  [1, 171, 205, 293, 57, 373, 79, 137, 241, 27, 391, 357, 41, 19, 283, 265];

export const stackBoxBlurShift: number[] =
  [0, 9, 10, 11, 9, 12, 10, 11, 12, 9, 13, 13, 10, 9, 13, 13];

/** Node of the circular buffer used by {@link stackBoxBlur}. */
export class BlurStack {
  color = 0;
  next: BlurStack | null = null;
}

/** Box blur of radius `kernelSize` (0-15), implemented as a stack blur. */
export function stackBoxBlur(imageSrc: Image, imageDst: Image, kernelSize: number): Image {
  const src = imageSrc.data, dst = imageDst.data,
    height = imageSrc.height, width = imageSrc.width,
    heightMinus1 = height - 1, widthMinus1 = width - 1,
    size = kernelSize + kernelSize + 1, radius = kernelSize + 1,
    mult = stackBoxBlurMult[kernelSize],
    shift = stackBoxBlurShift[kernelSize];
  let stack: BlurStack, color: number, sum: number, pos: number, start: number, p: number,
    x: number, y: number, i: number;

  const stackStart = stack = new BlurStack();
  for (i = 1; i < size; ++i) {
    stack = stack.next = new BlurStack();
  }
  stack.next = stackStart;

  pos = 0;

  for (y = 0; y < height; ++y) {
    start = pos;

    color = src[pos];
    sum = radius * color;

    stack = stackStart;
    for (i = 0; i < radius; ++i) {
      stack.color = color;
      stack = stack.next!;
    }
    for (i = 1; i < radius; ++i) {
      stack.color = src[pos + i];
      sum += stack.color;
      stack = stack.next!;
    }

    stack = stackStart;
    for (x = 0; x < width; ++x) {
      dst[pos++] = (sum * mult) >>> shift;

      p = x + radius;
      p = start + (p < widthMinus1 ? p : widthMinus1);
      sum -= stack.color - src[p];

      stack.color = src[p];
      stack = stack.next!;
    }
  }

  for (x = 0; x < width; ++x) {
    pos = x;
    start = pos + width;

    color = dst[pos];
    sum = radius * color;

    stack = stackStart;
    for (i = 0; i < radius; ++i) {
      stack.color = color;
      stack = stack.next!;
    }
    for (i = 1; i < radius; ++i) {
      stack.color = dst[start];
      sum += stack.color;
      stack = stack.next!;

      start += width;
    }

    stack = stackStart;
    for (y = 0; y < height; ++y) {
      dst[pos] = (sum * mult) >>> shift;

      p = y + radius;
      p = x + ((p < heightMinus1 ? p : heightMinus1) * width);
      sum -= stack.color - dst[p];

      stack.color = dst[p];
      stack = stack.next!;

      pos += width;
    }
  }

  return imageDst;
}

/** Gaussian blur; `imageMean` receives the intermediate horizontal pass. */
export function gaussianBlur(imageSrc: Image, imageDst: Image, imageMean: Image, kernelSize: number): Image {
  const kernel = gaussianKernel(kernelSize);

  imageDst.width = imageSrc.width;
  imageDst.height = imageSrc.height;

  imageMean.width = imageSrc.width;
  imageMean.height = imageSrc.height;

  gaussianBlurFilter(imageSrc, imageMean, kernel, true);
  gaussianBlurFilter(imageMean, imageDst, kernel, false);

  return imageDst;
}

/** One separable pass of {@link gaussianBlur}. */
export function gaussianBlurFilter(imageSrc: Image, imageDst: Image, kernel: number[], horizontal: boolean): Image {
  const src = imageSrc.data, dst = imageDst.data,
    height = imageSrc.height, width = imageSrc.width,
    limit = kernel.length >> 1;
  let pos = 0, cur: number, value: number, i: number, j: number, k: number;

  for (i = 0; i < height; ++i) {

    for (j = 0; j < width; ++j) {
      value = 0.0;

      for (k = -limit; k <= limit; ++k) {

        if (horizontal) {
          cur = pos + k;
          if (j + k < 0) {
            cur = pos;
          }
          else if (j + k >= width) {
            cur = pos;
          }
        } else {
          cur = pos + (k * width);
          if (i + k < 0) {
            cur = pos;
          }
          else if (i + k >= height) {
            cur = pos;
          }
        }

        value += kernel[limit + k] * src[cur];
      }

      dst[pos++] = horizontal ? value : (value + 0.5) & 0xff;
    }
  }

  return imageDst;
}

/** Normalized 1D Gaussian kernel of `kernelSize` taps. */
export function gaussianKernel(kernelSize: number): number[] {
  const tab =
    [[1],
      [0.25, 0.5, 0.25],
      [0.0625, 0.25, 0.375, 0.25, 0.0625],
      [0.03125, 0.109375, 0.21875, 0.28125, 0.21875, 0.109375, 0.03125]];
  let kernel: number[] = [], center: number, sigma: number, scale2X: number, sum: number,
    x: number, i: number;

  if ((kernelSize <= 7) && (kernelSize % 2 === 1)) {
    kernel = tab[kernelSize >> 1];
  } else {
    center = (kernelSize - 1.0) * 0.5;
    sigma = 0.8 + (0.3 * (center - 1.0));
    scale2X = -0.5 / (sigma * sigma);
    sum = 0.0;
    for (i = 0; i < kernelSize; ++i) {
      x = i - center;
      sum += kernel[i] = Math.exp(scale2X * x * x);
    }
    sum = 1 / sum;
    for (i = 0; i < kernelSize; ++i) {
      kernel[i] *= sum;
    }
  }

  return kernel;
}

/**
 * Traces the borders of a binary image (Suzuki-Abe). `binary` is scratch
 * space for a bordered copy of the image; it must accept negative values
 * (a plain array or an `Int32Array`).
 */
export function findContours(imageSrc: ImageLike, binary: PixelBuffer): Contour[] {
  const width = imageSrc.width, height = imageSrc.height, contours: Contour[] = [];
  let pos: number, pix: number, nbd: number, outer: boolean, hole: boolean, i: number, j: number;

  const src = binaryBorder(imageSrc, binary);

  const deltas = neighborhoodDeltas(width + 2);

  pos = width + 3;
  nbd = 1;

  for (i = 0; i < height; ++i, pos += 2) {

    for (j = 0; j < width; ++j, ++pos) {
      pix = src[pos];

      if (0 !== pix) {
        outer = hole = false;

        if (1 === pix && 0 === src[pos - 1]) {
          outer = true;
        }
        else if (pix >= 1 && 0 === src[pos + 1]) {
          hole = true;
        }

        if (outer || hole) {
          ++nbd;

          contours.push(borderFollowing(src, pos, nbd, { x: j, y: i }, hole, deltas));
        }
      }
    }
  }

  return contours;
}

/** Follows one border starting at `pos`, marking visited pixels with `nbd`. */
export function borderFollowing(src: PixelBuffer, pos: number, nbd: number, point: Point, hole: boolean, deltas: number[]): Contour {
  const contour: Contour = [];
  let pos1 = 0, pos3: number, pos4: number, s: number, s_end: number;

  contour.hole = hole;

  s = s_end = hole ? 0 : 4;
  do {
    s = (s - 1) & 7;
    pos1 = pos + deltas[s];
    if (src[pos1] !== 0) {
      break;
    }
  } while (s !== s_end);

  if (s === s_end) {
    src[pos] = -nbd;
    contour.push({ x: point.x, y: point.y });

  } else {
    pos3 = pos;

    while (true) {
      s_end = s;

      do {
        pos4 = pos3 + deltas[++s];
      } while (src[pos4] === 0);

      s &= 7;

      if (((s - 1) >>> 0) < (s_end >>> 0)) {
        src[pos3] = -nbd;
      }
      else if (src[pos3] === 1) {
        src[pos3] = nbd;
      }

      contour.push({ x: point.x, y: point.y });

      point.x += neighborhood[s][0];
      point.y += neighborhood[s][1];

      if ((pos4 === pos) && (pos3 === pos1)) {
        break;
      }

      pos3 = pos4;
      s = (s + 4) & 7;
    }
  }

  return contour;
}

/** The 8-neighbourhood offsets, counter-clockwise from east. */
export const neighborhood: number[][] =
  [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]];

/** {@link neighborhood} as index offsets in a row-major buffer `width` wide, repeated twice. */
export function neighborhoodDeltas(width: number): number[] {
  const deltas: number[] = [], len = neighborhood.length;
  let i = 0;

  for (; i < len; ++i) {
    deltas[i] = neighborhood[i][0] + (neighborhood[i][1] * width);
  }

  return deltas.concat(deltas);
}

interface Slice {
  start_index: number;
  end_index: number;
}

/** Simplifies a closed contour with the Douglas-Peucker algorithm. */
export function approxPolyDP(contour: Point[], epsilon: number): Point[] {
  let slice: Slice = { start_index: 0, end_index: 0 };
  const right_slice: Slice = { start_index: 0, end_index: 0 },
    poly: Point[] = [], stack: Slice[] = [], len = contour.length;
  let pt: Point, start_pt: Point = contour[0], end_pt: Point, dist: number, max_dist = 0, le_eps: boolean,
    dx: number, dy: number, i: number, j: number, k: number;

  epsilon *= epsilon;

  k = 0;

  for (i = 0; i < 3; ++i) {
    max_dist = 0;

    k = (k + right_slice.start_index) % len;
    start_pt = contour[k];
    if (++k === len) { k = 0; }

    for (j = 1; j < len; ++j) {
      pt = contour[k];
      if (++k === len) { k = 0; }

      dx = pt.x - start_pt.x;
      dy = pt.y - start_pt.y;
      dist = dx * dx + dy * dy;

      if (dist > max_dist) {
        max_dist = dist;
        right_slice.start_index = j;
      }
    }
  }

  if (max_dist <= epsilon) {
    poly.push({ x: start_pt.x, y: start_pt.y });

  } else {
    slice.start_index = k;
    slice.end_index = (right_slice.start_index += slice.start_index);

    right_slice.start_index -= right_slice.start_index >= len ? len : 0;
    right_slice.end_index = slice.start_index;
    if (right_slice.end_index < right_slice.start_index) {
      right_slice.end_index += len;
    }

    stack.push({ start_index: right_slice.start_index, end_index: right_slice.end_index });
    stack.push({ start_index: slice.start_index, end_index: slice.end_index });
  }

  while (stack.length !== 0) {
    slice = stack.pop()!;

    end_pt = contour[slice.end_index % len];
    start_pt = contour[k = slice.start_index % len];
    if (++k === len) { k = 0; }

    if (slice.end_index <= slice.start_index + 1) {
      le_eps = true;

    } else {
      max_dist = 0;

      dx = end_pt.x - start_pt.x;
      dy = end_pt.y - start_pt.y;

      for (i = slice.start_index + 1; i < slice.end_index; ++i) {
        pt = contour[k];
        if (++k === len) { k = 0; }

        dist = Math.abs((pt.y - start_pt.y) * dx - (pt.x - start_pt.x) * dy);

        if (dist > max_dist) {
          max_dist = dist;
          right_slice.start_index = i;
        }
      }

      le_eps = max_dist * max_dist <= epsilon * (dx * dx + dy * dy);
    }

    if (le_eps) {
      poly.push({ x: start_pt.x, y: start_pt.y });

    } else {
      right_slice.end_index = slice.end_index;
      slice.end_index = right_slice.start_index;

      stack.push({ start_index: right_slice.start_index, end_index: right_slice.end_index });
      stack.push({ start_index: slice.start_index, end_index: slice.end_index });
    }
  }

  return poly;
}

/**
 * Warps the quadrilateral `contour` of `imageSrc` into a `warpSize` x
 * `warpSize` square, with bilinear interpolation.
 */
export function warp(imageSrc: ImageLike, imageDst: Image, contour: Point[], warpSize: number): Image {
  const src = imageSrc.data, dst = imageDst.data,
    width = imageSrc.width, height = imageSrc.height;
  let pos = 0,
    sx1: number, sx2: number, dx1: number, dx2: number, sy1: number, sy2: number, dy1: number, dy2: number,
    p1: number, p2: number, p3: number, p4: number,
    r: number, s: number, t: number, u: number, v: number, w: number, x: number, y: number, i: number, j: number;

  const m = getPerspectiveTransform(contour, warpSize - 1);

  r = m[8];
  s = m[2];
  t = m[5];

  for (i = 0; i < warpSize; ++i) {
    r += m[7];
    s += m[1];
    t += m[4];

    u = r;
    v = s;
    w = t;

    for (j = 0; j < warpSize; ++j) {
      u += m[6];
      v += m[0];
      w += m[3];

      x = v / u;
      y = w / u;

      sx1 = x >>> 0;
      sx2 = (sx1 === width - 1) ? sx1 : sx1 + 1;
      dx1 = x - sx1;
      dx2 = 1.0 - dx1;

      sy1 = y >>> 0;
      sy2 = (sy1 === height - 1) ? sy1 : sy1 + 1;
      dy1 = y - sy1;
      dy2 = 1.0 - dy1;

      p1 = p2 = sy1 * width;
      p3 = p4 = sy2 * width;

      dst[pos++] =
        (dy2 * (dx2 * src[p1 + sx1] + dx1 * src[p2 + sx2]) +
          dy1 * (dx2 * src[p3 + sx1] + dx1 * src[p4 + sx2])) & 0xff;

    }
  }

  imageDst.width = warpSize;
  imageDst.height = warpSize;

  return imageDst;
}

/** Projective transform (3x3, row-major) from a `size` x `size` square onto `src`. */
export function getPerspectiveTransform(src: Point[], size: number): number[] {
  const rq = square2quad(src);

  rq[0] /= size;
  rq[1] /= size;
  rq[3] /= size;
  rq[4] /= size;
  rq[6] /= size;
  rq[7] /= size;

  return rq;
}

/** Projective transform (3x3, row-major) from the unit square onto the quadrilateral `src`. */
export function square2quad(src: Point[]): number[] {
  const sq: number[] = [];
  let dx1: number, dx2: number, dy1: number, dy2: number, den: number;

  const px = src[0].x - src[1].x + src[2].x - src[3].x;
  const py = src[0].y - src[1].y + src[2].y - src[3].y;

  if (0 === px && 0 === py) {
    sq[0] = src[1].x - src[0].x;
    sq[1] = src[2].x - src[1].x;
    sq[2] = src[0].x;
    sq[3] = src[1].y - src[0].y;
    sq[4] = src[2].y - src[1].y;
    sq[5] = src[0].y;
    sq[6] = 0;
    sq[7] = 0;
    sq[8] = 1;

  } else {
    dx1 = src[1].x - src[2].x;
    dx2 = src[3].x - src[2].x;
    dy1 = src[1].y - src[2].y;
    dy2 = src[3].y - src[2].y;
    den = dx1 * dy2 - dx2 * dy1;

    sq[6] = (px * dy2 - dx2 * py) / den;
    sq[7] = (dx1 * py - px * dy1) / den;
    sq[8] = 1;
    sq[0] = src[1].x - src[0].x + sq[6] * src[1].x;
    sq[1] = src[3].x - src[0].x + sq[7] * src[3].x;
    sq[2] = src[0].x;
    sq[3] = src[1].y - src[0].y + sq[6] * src[1].y;
    sq[4] = src[3].y - src[0].y + sq[7] * src[3].y;
    sq[5] = src[0].y;
  }

  return sq;
}

export function isContourConvex(contour: Point[]): boolean {
  const len = contour.length;
  let orientation = 0, convex = true, i = 0, j = 0,
    cur_pt: Point, prev_pt: Point, dxdy0: number, dydx0: number, dx0: number, dy0: number, dx: number, dy: number;

  prev_pt = contour[len - 1];
  cur_pt = contour[0];

  dx0 = cur_pt.x - prev_pt.x;
  dy0 = cur_pt.y - prev_pt.y;

  for (; i < len; ++i) {
    if (++j === len) { j = 0; }

    prev_pt = cur_pt;
    cur_pt = contour[j];

    dx = cur_pt.x - prev_pt.x;
    dy = cur_pt.y - prev_pt.y;
    dxdy0 = dx * dy0;
    dydx0 = dy * dx0;

    orientation |= dydx0 > dxdy0 ? 1 : (dydx0 < dxdy0 ? 2 : 3);

    if (3 === orientation) {
      convex = false;
      break;
    }

    dx0 = dx;
    dy0 = dy;
  }

  return convex;
}

export function perimeter(poly: Point[]): number {
  const len = poly.length;
  let i = 0, j = len - 1, p = 0.0, dx: number, dy: number;

  for (; i < len; j = i++) {
    dx = poly[i].x - poly[j].x;
    dy = poly[i].y - poly[j].y;

    p += Math.sqrt(dx * dx + dy * dy);
  }

  return p;
}

export function minEdgeLength(poly: Point[]): number {
  const len = poly.length;
  let i = 0, j = len - 1, min = Infinity, d: number, dx: number, dy: number;

  for (; i < len; j = i++) {
    dx = poly[i].x - poly[j].x;
    dy = poly[i].y - poly[j].y;

    d = dx * dx + dy * dy;

    if (d < min) {
      min = d;
    }
  }

  return Math.sqrt(min);
}

/** Counts the non-zero pixels of `imageSrc` inside `square`. */
export function countNonZero(imageSrc: ImageLike, square: Rect): number {
  const src = imageSrc.data, height = square.height, width = square.width,
    span = imageSrc.width - width;
  let pos = square.x + (square.y * imageSrc.width), nz = 0, i: number, j: number;

  for (i = 0; i < height; ++i) {

    for (j = 0; j < width; ++j) {

      if (0 !== src[pos++]) {
        ++nz;
      }
    }

    pos += span;
  }

  return nz;
}

/** Copies `imageSrc` into `dst` as 0/1 values, surrounded by a one-pixel border of zeros. */
export function binaryBorder(imageSrc: ImageLike, dst: PixelBuffer): PixelBuffer {
  const src = imageSrc.data, height = imageSrc.height, width = imageSrc.width;
  let posSrc = 0, posDst = 0, i: number, j: number;

  for (j = -2; j < width; ++j) {
    dst[posDst++] = 0;
  }

  for (i = 0; i < height; ++i) {
    dst[posDst++] = 0;

    for (j = 0; j < width; ++j) {
      dst[posDst++] = (0 === src[posSrc++] ? 0 : 1);
    }

    dst[posDst++] = 0;
  }

  for (j = -2; j < width; ++j) {
    dst[posDst++] = 0;
  }

  return dst;
}
