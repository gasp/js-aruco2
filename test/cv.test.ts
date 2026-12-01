import { describe, expect, test } from 'vitest';
import * as CV from '../src/cv';

/** A grayscale CV.Image from rows of pixel values. */
function image(rows: number[][]): CV.Image {
  return new CV.Image(rows[0].length, rows.length, rows.flat());
}

/** A binary image (0/255) with filled rectangles. */
function binary(width: number, height: number, rects: CV.Rect[], holes: CV.Rect[] = []): CV.Image {
  const data = new Array<number>(width * height).fill(0);
  const paint = (r: CV.Rect, value: number): void => {
    for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) data[y * width + x] = value;
  };
  rects.forEach((r) => paint(r, 255));
  holes.forEach((r) => paint(r, 0));
  return new CV.Image(width, height, data);
}

const uniform = (width: number, height: number, value: number): CV.Image =>
  new CV.Image(width, height, new Array<number>(width * height).fill(value));

test('Image defaults to an empty, growable image', () => {
  expect(new CV.Image()).toEqual({ width: 0, height: 0, data: [] });
  const data = new Uint8ClampedArray(6);
  expect(new CV.Image(3, 2, data).data).toBe(data);
});

describe('pixel operations', () => {
  test('grayscale uses BT.601 weights', () => {
    const rgba = { width: 4, height: 1, data: [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255] };
    const grey = CV.grayscale(rgba, new CV.Image());
    expect(grey).toEqual({ width: 4, height: 1, data: [76, 150, 29, 255] });
  });

  test('threshold maps values up to the threshold to 0 and the rest to 255', () => {
    expect(CV.threshold(image([[0, 99, 100, 101, 255]]), new CV.Image(), 100).data).toEqual([0, 0, 0, 255, 255]);
  });

  test('otsu separates a bimodal image', () => {
    const t = CV.otsu(image([[10, 12, 11, 10, 200, 210, 205, 199]]));
    expect(t).toBeGreaterThanOrEqual(12);
    expect(t).toBeLessThan(199);
  });

  test('adaptiveThreshold marks pixels darker than their neighbourhood', () => {
    const src = uniform(9, 9, 200);
    src.data[4 * 9 + 4] = 20;
    const out = CV.adaptiveThreshold(src, new CV.Image(), 2, 7);
    expect(out.data[4 * 9 + 4]).toBe(255);
    expect(Array.from(out.data).filter((v) => v === 255)).toHaveLength(1);
    expect(Array.from(CV.adaptiveThreshold(uniform(9, 9, 128), new CV.Image(), 2, 7).data).every((v) => v === 0)).toBe(true);
  });

  test('countNonZero counts inside a rectangle', () => {
    const img = binary(10, 10, [{ x: 2, y: 2, width: 4, height: 3 }]);
    expect(CV.countNonZero(img, { x: 0, y: 0, width: 10, height: 10 })).toBe(12);
    expect(CV.countNonZero(img, { x: 4, y: 3, width: 5, height: 5 })).toBe(4);
  });

  test('binaryBorder pads with zeros and maps non-zero pixels to 1', () => {
    expect(CV.binaryBorder(image([[0, 7], [255, 0]]), [])).toEqual([0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]);
  });
});

describe('blurs', () => {
  test.each([1, 2, 7])('stackBoxBlur of radius %i keeps uniform images uniform', (k) => {
    const out = CV.stackBoxBlur(uniform(20, 15, 90), new CV.Image(20, 15, []), k);
    expect(new Set(Array.from(out.data))).toEqual(new Set([90]));
  });

  test.each([1, 3, 5, 7, 9, 12])('gaussianKernel(%i) is normalized', (k) => {
    const kernel = CV.gaussianKernel(k);
    expect(kernel).toHaveLength(k);
    expect(kernel.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });

  test('gaussianBlur keeps uniform images uniform', () => {
    const out = CV.gaussianBlur(uniform(12, 8, 77), new CV.Image(), new CV.Image(), 5);
    expect(out).toMatchObject({ width: 12, height: 8 });
    expect(new Set(Array.from(out.data))).toEqual(new Set([77]));
  });
});

describe('contours', () => {
  test('traces the outer border of a filled square', () => {
    const contours = CV.findContours(binary(12, 12, [{ x: 3, y: 2, width: 5, height: 5 }]), []);
    expect(contours).toHaveLength(1);
    const [square] = contours;
    expect(square.hole).toBe(false);
    expect(Math.min(...square.map((p) => p.x))).toBe(3);
    expect(Math.max(...square.map((p) => p.x))).toBe(7);
    expect(Math.min(...square.map((p) => p.y))).toBe(2);
    expect(Math.max(...square.map((p) => p.y))).toBe(6);
    expect(CV.approxPolyDP(square, square.length * 0.05)).toEqual([{ x: 3, y: 2 }, { x: 3, y: 6 }, { x: 7, y: 6 }, { x: 7, y: 2 }]);
  });

  test('traces holes as separate contours', () => {
    const contours = CV.findContours(binary(14, 14, [{ x: 2, y: 2, width: 10, height: 10 }], [{ x: 5, y: 5, width: 4, height: 4 }]), []);
    expect(contours.map((c) => c.hole)).toEqual([false, true]);
  });

  test('isContourConvex', () => {
    const square = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];
    const dart = [{ x: 0, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 4 }, { x: 1, y: 2 }];
    expect(CV.isContourConvex(square)).toBe(true);
    expect(CV.isContourConvex(dart)).toBe(false);
  });

  test('perimeter and minEdgeLength', () => {
    const rect = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }, { x: 0, y: 4 }];
    expect(CV.perimeter(rect)).toBe(14);
    expect(CV.minEdgeLength(rect)).toBe(3);
  });

  test('neighborhoodDeltas lists the 8 neighbours twice', () => {
    expect(CV.neighborhoodDeltas(10)).toEqual([1, -9, -10, -11, -1, 9, 10, 11, 1, -9, -10, -11, -1, 9, 10, 11]);
  });
});

describe('perspective', () => {
  const apply = (m: number[], u: number, v: number): CV.Point => {
    const w = m[6] * u + m[7] * v + m[8];
    return { x: (m[0] * u + m[1] * v + m[2]) / w, y: (m[3] * u + m[4] * v + m[5]) / w };
  };

  test.each([
    ['a parallelogram', [{ x: 10, y: 5 }, { x: 30, y: 5 }, { x: 40, y: 25 }, { x: 20, y: 25 }]],
    ['a general quadrilateral', [{ x: 10, y: 5 }, { x: 50, y: 12 }, { x: 44, y: 60 }, { x: 3, y: 41 }]],
  ])('square2quad maps the unit square onto %s', (_, quad) => {
    const m = CV.square2quad(quad);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
      const p = apply(m, u, v);
      expect(p.x).toBeCloseTo(quad[i].x, 9);
      expect(p.y).toBeCloseTo(quad[i].y, 9);
    });
  });

  test('getPerspectiveTransform scales the source square to `size`', () => {
    const quad = [{ x: 10, y: 5 }, { x: 50, y: 12 }, { x: 44, y: 60 }, { x: 3, y: 41 }];
    const p = apply(CV.getPerspectiveTransform(quad, 48), 48, 48);
    expect(p.x).toBeCloseTo(44, 9);
    expect(p.y).toBeCloseTo(60, 9);
  });

  test('warp of an axis-aligned square copies the pixels', () => {
    const width = 16;
    const src = new CV.Image(width, width, Array.from({ length: width * width }, (_, i) => (i * 37) % 256));
    const out = CV.warp(src, new CV.Image(), [{ x: 4, y: 4 }, { x: 11, y: 4 }, { x: 11, y: 11 }, { x: 4, y: 11 }], 8);
    expect(out).toMatchObject({ width: 8, height: 8 });
    // As in js-aruco, sampling starts one step past the first corner: output
    // pixel (x, y) reads source pixel (x + 5, y + 5) here, not (x + 4, y + 4).
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) expect(out.data[y * 8 + x]).toBe(src.data[(y + 5) * width + x + 5]);
    }
  });
});
