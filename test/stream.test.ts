import { describe, expect, test, vi } from 'vitest';
import { Detector, type DetectionCallback, type ImageLike, type Marker } from '../src/aruco';
import { bitsFor } from './helpers/dictionaries';
import { renderScene, squareQuad } from './helpers/synthetic';

const WIDTH = 120;
const HEIGHT = 100;

/** RGBA frames that each show one ARUCO_MIP_36h12 marker with the given id. */
function frame(id: number): Uint8ClampedArray {
  return renderScene({
    name: `frame ${id}`, width: WIDTH, height: HEIGHT,
    markers: [{ dictionary: 'ARUCO_MIP_36h12', id, quad: squareQuad(60, 50, 60, id * 7) }],
  }, bitsFor).data;
}

const frames = [frame(3), frame(40), frame(111)];

function recorder(): { callback: DetectionCallback; ids: () => number[][]; images: ImageLike[] } {
  const ids: number[][] = [];
  const images: ImageLike[] = [];
  return {
    callback: (image, markers: Marker[]) => {
      images.push({ ...image });
      ids.push(markers.map((m) => m.id));
    },
    ids: () => ids,
    images,
  };
}

/** Splits `data` into chunks of the given sizes, cycling through them. */
function* chunks<T extends ArrayLike<number> & { slice(start: number, end: number): T }>(data: T, sizes: number[]): Generator<T> {
  for (let offset = 0, i = 0; offset < data.length; i++) {
    const size = sizes[i % sizes.length];
    yield data.slice(offset, offset + size);
    offset += size;
  }
}

describe('raw RGBA streams', () => {
  const stream = new Uint8ClampedArray(frames.length * WIDTH * HEIGHT * 4);
  frames.forEach((f, i) => stream.set(f, i * f.length));

  test.each([
    ['whole frames', [WIDTH * HEIGHT * 4]],
    ['odd chunk sizes', [1, 7, 1000, 33333]],
    ['chunks spanning frames', [WIDTH * HEIGHT * 4 + 13]],
  ])('detects one result per frame from %s', (_, sizes) => {
    const { callback, ids, images } = recorder();
    const detector = new Detector();
    detector.detectStreamInit(WIDTH, HEIGHT, callback);
    for (const chunk of chunks(stream, sizes)) detector.detectStream(chunk);
    expect(ids()).toEqual([[3], [40], [111]]);
    expect(images.map(({ width, height }) => [width, height])).toEqual([[WIDTH, HEIGHT], [WIDTH, HEIGHT], [WIDTH, HEIGHT]]);
  });

  test('accepts plain arrays and Node buffers', () => {
    const { callback, ids } = recorder();
    const detector = new Detector();
    detector.detectStreamInit(WIDTH, HEIGHT, callback);
    detector.detectStream(Array.from(frames[0]));
    detector.detectStream(Buffer.from(frames[1]));
    expect(ids()).toEqual([[3], [40]]);
  });

  test('works without a callback', () => {
    const detector = new Detector();
    detector.detectStreamInit(WIDTH, HEIGHT);
    expect(() => detector.detectStream(frames[0])).not.toThrow();
  });

  test('requires detectStreamInit first', () => {
    expect(() => new Detector().detectStream([1, 2, 3])).toThrow('Call detectStreamInit() before detectStream().');
  });
});

describe('MJPEG streams', () => {
  // Stand-in for JPEG: start marker, the frame index, end marker. The decoder
  // looks the frame up instead of decoding real JPEG data.
  const SOI = [0xff, 0xd8];
  const EOI = [0xff, 0xd9];
  const jpeg = (index: number): number[] => [...SOI, 0x00, index, 0x42, ...EOI];
  const decoder = vi.fn((bytes: Uint8Array) => frames[bytes[3]]);

  function run(stream: number[], sizes: number[], wrap: (bytes: number[]) => ArrayLike<number> = (b) => b): number[][] {
    decoder.mockClear();
    const { callback, ids } = recorder();
    const detector = new Detector();
    detector.detectMJPEGStreamInit(WIDTH, HEIGHT, callback, decoder);
    for (const chunk of chunks(stream, sizes)) detector.detectMJPEGStream(wrap(chunk));
    return ids();
  }

  const stream = [...jpeg(0), ...jpeg(1), ...jpeg(2)];

  test('decodes each image and detects its markers', () => {
    expect(run(stream, [jpeg(0).length])).toEqual([[3], [40], [111]]);
    expect(decoder.mock.calls.map(([bytes]) => Array.from(bytes))).toEqual([jpeg(0), jpeg(1), jpeg(2)]);
    expect(decoder.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
  });

  test('handles several images in one chunk', () => {
    expect(run(stream, [stream.length])).toEqual([[3], [40], [111]]);
  });

  test.each([1, 2, 3, 5])('handles chunks of %i byte(s), including markers split across chunks', (size) => {
    expect(run(stream, [size])).toEqual([[3], [40], [111]]);
    expect(decoder.mock.calls.map(([bytes]) => Array.from(bytes))).toEqual([jpeg(0), jpeg(1), jpeg(2)]);
  });

  test('ignores bytes outside images', () => {
    const noisy = [0x12, 0xff, 0x00, ...jpeg(0), 0xff, 0xff, 0x77, ...jpeg(2), 0xff];
    expect(run(noisy, [4])).toEqual([[3], [111]]);
  });

  test('accepts Node buffers', () => {
    expect(run(stream, [4], (bytes) => Buffer.from(bytes))).toEqual([[3], [40], [111]]);
  });

  test('requires detectMJPEGStreamInit first', () => {
    expect(() => new Detector().detectMJPEGStream([0xff, 0xd8])).toThrow('Call detectMJPEGStreamInit() before detectMJPEGStream().');
  });
});
