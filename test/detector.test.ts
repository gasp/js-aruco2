import { describe, expect, test } from 'vitest';
import { Detector, DICTIONARIES, Marker, registerDictionary, type DictionaryDefinition } from '../src/aruco';
import { ARUCO_4X4_1000 } from '../src/dictionaries/aruco_4x4_1000';
import { ARUCO_MIP_36h12 } from '../src/dictionaries/aruco_mip_36h12';
import { bitsFor, definitions, dictionary } from './helpers/dictionaries';
import { renderScene, squareQuad, type Point, type Quad, type Scene } from './helpers/synthetic';

function scene(markers: Scene['markers'], extra: Partial<Scene> = {}): Scene {
  return { name: 'test', width: 160, height: 160, markers, ...extra };
}

function detect(s: Scene, detector = new Detector({ dictionary: definitions[s.markers[0]?.dictionary ?? 'ARUCO_MIP_36h12'] })): Marker[] {
  return detector.detect(renderScene(s, bitsFor));
}

/** Corners come from traced border pixels, so they sit within a pixel or two of the true outline. */
function expectCornersNear(corners: Point[], quad: Quad, tolerance = 2): void {
  expect(corners).toHaveLength(4);
  corners.forEach((corner, i) => {
    expect(Math.hypot(corner.x - quad[i].x, corner.y - quad[i].y), `corner ${i}`).toBeLessThanOrEqual(tolerance);
  });
}

describe('every dictionary', () => {
  test.each(Object.keys(definitions))('%s: first, middle and last markers', (name) => {
    const size = dictionary(name).codeList.length;
    // ARTAG ids 57 and 1023 share a code, so 1023 is reported for both.
    for (const id of [0, Math.floor(size / 2), size - 1]) {
      const quad = squareQuad(80, 80, 100, 0);
      const markers = detect(scene([{ dictionary: name, id, quad }]));
      expect(markers.map((m) => [m.id, m.hammingDistance]), `id ${id}`).toContainEqual([id, 0]);
      expectCornersNear(markers.find((m) => m.id === id)!.corners, quad);
    }
  });
});

describe('large markers (9 and 10 cells per side)', () => {
  // 2.0.0 warped every candidate to 49 px, which is too small to sample these
  // markers: CHILITAGS was never detected and ARUCO_7X7_1000 read 1-4 wrong bits.
  test.each(['CHILITAGS', 'ARUCO_7X7_1000'])('%s markers decode without bit errors', (name) => {
    for (const [id, angle] of [[0, 0], [5, 90], [321, 17], [999, 200]] as const) {
      const quad = squareQuad(80, 80, 100, angle);
      const [marker] = detect(scene([{ dictionary: name, id, quad }]));
      expect(marker, `id ${id} at ${angle}°`).toMatchObject({ id, hammingDistance: 0 });
      expectCornersNear(marker.corners, quad);
    }
  });

  test('warp size grows only for markers larger than 8 cells', () => {
    expect(new Detector({ dictionary: definitions.ARUCO_4X4_1000 }).warpSize()).toBe(49);
    expect(new Detector({ dictionary: definitions.ARUCO_MIP_36h12 }).warpSize()).toBe(49);
    expect(new Detector({ dictionary: definitions.ARUCO_7X7_1000 }).warpSize()).toBe(54);
    expect(new Detector({ dictionary: definitions.CHILITAGS }).warpSize()).toBe(60);
  });
});

describe('geometry', () => {
  test.each([0, 90, 180, 270, 17, -40])('recovers the orientation of a marker rotated by %i°', (angle) => {
    const quad = squareQuad(80, 80, 100, angle);
    const [marker] = detect(scene([{ dictionary: 'ARUCO_MIP_36h12', id: 42, quad }]));
    expect(marker.id).toBe(42);
    // corners[0] is the marker's own top-left corner, wherever it ends up in the image.
    expectCornersNear(marker.corners, quad);
  });

  test('handles perspective distortion', () => {
    const quad: Quad = [{ x: 30, y: 40 }, { x: 135, y: 25 }, { x: 125, y: 140 }, { x: 40, y: 120 }];
    const [marker] = detect(scene([{ dictionary: 'ARUCO', id: 77, quad }]));
    expect(marker.id).toBe(77);
    expectCornersNear(marker.corners, quad, 2.5);
  });

  test('finds several markers in one image', () => {
    const markers = detect(scene([
      { dictionary: 'ARUCO_4X4_1000', id: 3, quad: squareQuad(80, 80, 100, 0) },
      { dictionary: 'ARUCO_4X4_1000', id: 17, quad: squareQuad(240, 80, 90, 45) },
      { dictionary: 'ARUCO_4X4_1000', id: 500, quad: squareQuad(400, 90, 110, -100) },
    ], { width: 480 }));
    expect(markers.map((m) => m.id).sort((a, b) => a - b)).toEqual([3, 17, 500]);
  });

  test('works on noisy images', () => {
    const [marker] = detect(scene([{ dictionary: 'APRILTAG_36h11', id: 12, quad: squareQuad(80, 80, 100, 10) }], { noise: 50, seed: 2 }));
    expect(marker).toMatchObject({ id: 12, hammingDistance: 0 });
  });

  test('returns nothing for images without markers', () => {
    expect(detect(scene([]))).toEqual([]);
    expect(detect(scene([], { noise: 80 }))).toEqual([]);
  });
});

describe('bit errors', () => {
  const damaged = scene([{ dictionary: 'ARUCO_MIP_36h12', id: 0, quad: squareQuad(80, 80, 100, 0), flipBits: [0, 5] }]);

  test('reports the Hamming distance of a damaged marker', () => {
    expect(detect(damaged)).toEqual([expect.objectContaining({ id: 0, hammingDistance: 2 })]);
  });

  test('maxHammingDistance rejects markers that differ in that many bits or more', () => {
    expect(detect(damaged, new Detector({ maxHammingDistance: 3 }))).toHaveLength(1);
    expect(detect(damaged, new Detector({ maxHammingDistance: 2 }))).toEqual([]);
  });
});

describe('configuration', () => {
  test('uses ARUCO_MIP_36h12 by default', () => {
    expect(new Detector().dictionary.dicName).toBe('ARUCO_MIP_36h12');
    expect(new Detector(null).dictionary.codeList).toEqual(dictionary('ARUCO_MIP_36h12').codeList);
  });

  test('accepts a dictionary definition, which wins over dictionaryName', () => {
    const detector = new Detector({ dictionary: ARUCO_4X4_1000, dictionaryName: 'ARUCO' });
    expect(detector.dictionary.dicName).toBe('ARUCO_4X4_1000');
    expect(detector.dictionary.nBits).toBe(16);
  });

  test('looks up built-in and registered dictionaries by name', () => {
    expect(new Detector({ dictionaryName: 'ARUCO' }).dictionary.nBits).toBe(25);
    expect(() => new Detector({ dictionaryName: 'ARUCO_4X4_1000' })).toThrow('The dictionary "ARUCO_4X4_1000" is not recognized.');

    registerDictionary('TEST_4X4', ARUCO_4X4_1000);
    try {
      const markers = detect(scene([{ dictionary: 'ARUCO_4X4_1000', id: 9, quad: squareQuad(80, 80, 100, 0) }]), new Detector({ dictionaryName: 'TEST_4X4' }));
      expect(markers.map((m) => m.id)).toEqual([9]);
    } finally {
      delete DICTIONARIES.TEST_4X4;
    }
  });

  test('does not modify the config object', () => {
    const config = Object.freeze({ maxHammingDistance: 4 });
    const detector = new Detector(config);
    expect(config).toEqual({ maxHammingDistance: 4 });
    expect(detector.dictionary.tau).toBe(4);
  });

  test('maxHammingDistance defaults to the dictionary tau and does not change the shared definition', () => {
    const definition: DictionaryDefinition = ARUCO_MIP_36h12;
    expect(new Detector({ dictionary: definition }).dictionary.tau).toBe(12);
    expect(new Detector({ dictionary: definition, maxHammingDistance: 0 }).dictionary.tau).toBe(0);
    expect(definition.tau).toBe(12);
  });
});

describe('inputs and outputs', () => {
  const s = scene([{ dictionary: 'ARUCO_MIP_36h12', id: 7, quad: squareQuad(80, 80, 100, 30) }]);
  const image = renderScene(s, bitsFor);

  test('detectImage takes raw RGBA bytes', () => {
    const detector = new Detector();
    expect(detector.detectImage(image.width, image.height, image.data)).toEqual(detector.detect(image));
    expect(detector.detectImage(image.width, image.height, Array.from(image.data)).map((m) => m.id)).toEqual([7]);
  });

  test('returns Marker instances', () => {
    const [marker] = new Detector().detect(image);
    expect(marker).toBeInstanceOf(Marker);
    expect(Object.keys(marker)).toEqual(['id', 'corners', 'hammingDistance']);
  });

  test('keeps the intermediate images of the last detection', () => {
    const detector = new Detector();
    detector.detect(image);
    expect(detector.grey).toMatchObject({ width: 160, height: 160 });
    expect(detector.thres).toMatchObject({ width: 160, height: 160 });
    expect(detector.contours.length).toBeGreaterThan(0);
    expect(detector.polys.length).toBeGreaterThan(0);
    expect(detector.candidates.length).toBeGreaterThan(0);
  });

  test('can be reused for images of different sizes', () => {
    const detector = new Detector();
    const big = renderScene({ ...s, width: 320, height: 240, markers: [{ ...s.markers[0], quad: squareQuad(200, 120, 150, 0) }] }, bitsFor);
    expect(detector.detect(big).map((m) => m.id)).toEqual([7]);
    expect(detector.detect(image).map((m) => m.id)).toEqual([7]);
  });
});
