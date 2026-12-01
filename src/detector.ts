/*
Copyright (c) 2020 Damiano Falcioni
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
- "ArUco: a minimal library for Augmented Reality applications based on OpenCv"
  http://www.uco.es/investiga/grupos/ava/node/26
- "js-aruco: a port to JavaScript of the ArUco library"
  https://github.com/jcmellado/js-aruco
*/

import * as CV from './cv';
import type { Contour, ImageLike, Point } from './cv';
import { Dictionary, type DictionaryDefinition, type DictionaryMatch } from './dictionary';

export interface DetectorConfig {
  /** Name of a dictionary in `DICTIONARIES`. Defaults to 'ARUCO_MIP_36h12'. Ignored when `dictionary` is set. */
  dictionaryName?: string;
  /** A dictionary definition, such as one imported from 'js-aruco2/dictionaries'. */
  dictionary?: DictionaryDefinition;
  /**
   * Accept markers whose bits differ from a code in fewer than this many
   * bits. Defaults to the dictionary's `tau`. Lower values give fewer false
   * detections and miss more damaged or blurry markers.
   */
  maxHammingDistance?: number;
}

/** Receives each frame decoded from a stream and the markers found in it. */
export type DetectionCallback = (image: ImageLike, markers: Marker[]) => void;

/** Decodes one JPEG image into RGBA bytes of the size given to `detectMJPEGStreamInit`. */
export type JpegDecoder = (jpeg: Uint8Array) => ArrayLike<number>;

interface StreamState {
  width: number;
  height: number;
  imageSize: number;
  index: number;
  imageData: Uint8ClampedArray;
  callback: DetectionCallback;
}

interface MJPEGState {
  decoderFn: JpegDecoder;
  /** Pieces of the JPEG image being received. */
  parts: Uint8Array[];
  inFrame: boolean;
  /** Last byte seen, to find markers split across chunks. */
  previous: number;
}

/** A detected marker. */
export class Marker {
  id: number;
  /** Outer corners in image coordinates, clockwise from the marker's top-left corner. */
  corners: Point[];
  /** Number of bits that differ from the dictionary code; 0 for a perfect read. */
  hammingDistance: number;

  constructor(id: number, corners: Point[], hammingDistance: number) {
    this.id = id;
    this.corners = corners;
    this.hammingDistance = hammingDistance;
  }
}

/** Copies `chunk[start, end)` into a new byte array. */
function copyBytes(chunk: ArrayLike<number>, start: number, end: number): Uint8Array {
  // Not chunk.slice(): Node's Buffer#slice returns a view, not a copy.
  if (chunk instanceof Uint8Array) return Uint8Array.prototype.slice.call(chunk, start, end);
  const bytes = new Uint8Array(end - start);
  for (let i = start; i < end; i++) bytes[i - start] = chunk[i];
  return bytes;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.length;
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

/**
 * Finds square markers of one dictionary in images. The intermediate results
 * of the last detection (`grey`, `thres`, `contours`, `polys`, `candidates`)
 * stay available for debugging.
 */
export class Detector {
  grey: CV.Image;
  thres: CV.Image;
  homography: CV.Image;
  binary: number[];
  contours: Contour[];
  polys: Point[][];
  candidates: Point[][];
  dictionary: Dictionary;
  private streamConfig?: StreamState;
  private mjpeg?: MJPEGState;

  constructor(config?: DetectorConfig | null) {
    const options = config || {};
    this.grey = new CV.Image();
    this.thres = new CV.Image();
    this.homography = new CV.Image();
    this.binary = [];
    this.contours = [];
    this.polys = [];
    this.candidates = [];
    this.dictionary = new Dictionary(options.dictionary || options.dictionaryName || 'ARUCO_MIP_36h12');
    this.dictionary.tau = options.maxHammingDistance != null ? options.maxHammingDistance : this.dictionary.tau;
  }

  /** Detects markers in raw RGBA pixels (4 bytes per pixel, row by row). */
  detectImage(width: number, height: number, data: ArrayLike<number>): Marker[] {
    return this.detect({
      width: width,
      height: height,
      data: data
    });
  }

  /**
   * Prepares {@link detectStream} for a raw RGBA video stream of
   * `width` x `height` frames. `callback` runs after each complete frame.
   */
  detectStreamInit(width: number, height: number, callback?: DetectionCallback): void {
    const imageSize = width * height * 4; //provided image must be a sequence of rgba bytes (4 bytes represent a pixel)
    this.streamConfig = {
      width: width,
      height: height,
      imageSize: imageSize,
      index: 0,
      imageData: new Uint8ClampedArray(imageSize),
      callback: callback || function () {},
    };
  }

  /**
   * Feeds the next chunk of a raw RGBA video stream. Chunks can have any
   * size; the callback passed to {@link detectStreamInit} runs once per
   * complete frame. The frame buffer is reused for the next frame.
   */
  detectStream(data: ArrayLike<number>): void {
    const stream = this.streamConfig;
    if (!stream) throw new Error('Call detectStreamInit() before detectStream().');
    for (let i = 0; i < data.length; i++) {
      stream.imageData[stream.index] = data[i];
      stream.index = (stream.index + 1) % stream.imageSize;
      if (stream.index == 0) {
        const image = {
          width: stream.width,
          height: stream.height,
          data: stream.imageData
        };
        const markerList = this.detect(image);
        stream.callback(image, markerList);
      }
    }
  }

  /**
   * Prepares {@link detectMJPEGStream} for an MJPEG stream (concatenated JPEG
   * images). `decoderFn` turns each JPEG into RGBA bytes of a
   * `width` x `height` frame, and `callback` runs after each frame.
   */
  detectMJPEGStreamInit(width: number, height: number, callback: DetectionCallback, decoderFn: JpegDecoder): void {
    this.mjpeg = {
      decoderFn: decoderFn,
      parts: [],
      inFrame: false,
      previous: -1,
    };
    this.detectStreamInit(width, height, callback);
  }

  /**
   * Feeds the next chunk of an MJPEG stream. Each image runs from its start
   * marker (FF D8) to the next end marker (FF D9); chunks can split or hold
   * several images.
   */
  detectMJPEGStream(chunk: ArrayLike<number>): void {
    const state = this.mjpeg;
    if (!state) throw new Error('Call detectMJPEGStreamInit() before detectMJPEGStream().');
    let start = 0;
    for (let i = 0; i < chunk.length; i++) {
      const byte = chunk[i];
      if (state.previous === 0xff) {
        if (!state.inFrame && byte === 0xd8) {
          state.inFrame = true;
          state.parts = [Uint8Array.of(0xff, 0xd8)];
          start = i + 1;
        } else if (state.inFrame && byte === 0xd9) {
          state.parts.push(copyBytes(chunk, start, i + 1));
          const jpeg = concatBytes(state.parts);
          state.parts = [];
          state.inFrame = false;
          state.previous = byte;
          this.detectStream(state.decoderFn(jpeg));
          continue;
        }
      }
      state.previous = byte;
    }
    if (state.inFrame && start < chunk.length) state.parts.push(copyBytes(chunk, start, chunk.length));
  }

  /** Detects markers in an RGBA image, such as a canvas `ImageData`. */
  detect(image: ImageLike): Marker[] {
    CV.grayscale(image, this.grey);
    CV.adaptiveThreshold(this.grey, this.thres, 2, 7);

    this.contours = CV.findContours(this.thres, this.binary);
    //Scale Fix: https://stackoverflow.com/questions/35936397/marker-detection-on-paper-sheet-using-javascript
    //this.candidates = this.findCandidates(this.contours, image.width * 0.20, 0.05, 10);
    this.candidates = this.findCandidates(this.contours, image.width * 0.01, 0.05, 10);
    this.candidates = this.clockwiseCorners(this.candidates);
    this.candidates = this.notTooNear(this.candidates, 10);

    return this.findMarkers(this.grey, this.candidates, this.warpSize());
  }

  /**
   * Side, in pixels, of the square that candidates are warped to before their
   * cells are read: 49, or 6 pixels per cell for markers of more than 8 cells.
   */
  warpSize(): number {
    // getMarker() samples cells floor(warpSize / markSize) pixels wide, so a
    // fixed 49 px warp left the grid short of the marker's edge for 9+ cells
    // (40 of 49 px for CHILITAGS, which never matched). Markers of up to 8
    // cells keep 49 px, so their results are unchanged.
    return Math.max(49, this.dictionary.markSize * 6);
  }

  /** Keeps the contours that simplify to large enough convex quadrilaterals. */
  findCandidates(contours: Contour[], minSize: number, epsilon: number, minLength: number): Point[][] {
    const candidates: Point[][] = [], len = contours.length;
    let contour: Contour, poly: Point[], i: number;

    this.polys = [];

    for (i = 0; i < len; ++i) {
      contour = contours[i];

      if (contour.length >= minSize) {
        poly = CV.approxPolyDP(contour, contour.length * epsilon);

        this.polys.push(poly);

        if ((4 === poly.length) && (CV.isContourConvex(poly))) {

          if (CV.minEdgeLength(poly) >= minLength) {
            candidates.push(poly);
          }
        }
      }
    }

    return candidates;
  }

  /** Reorders each quadrilateral's corners clockwise, in place. */
  clockwiseCorners(candidates: Point[][]): Point[][] {
    const len = candidates.length;
    let dx1: number, dx2: number, dy1: number, dy2: number, swap: Point, i: number;

    for (i = 0; i < len; ++i) {
      dx1 = candidates[i][1].x - candidates[i][0].x;
      dy1 = candidates[i][1].y - candidates[i][0].y;
      dx2 = candidates[i][2].x - candidates[i][0].x;
      dy2 = candidates[i][2].y - candidates[i][0].y;

      if ((dx1 * dy2 - dy1 * dx2) < 0) {
        swap = candidates[i][1];
        candidates[i][1] = candidates[i][3];
        candidates[i][3] = swap;
      }
    }

    return candidates;
  }

  /** Of each pair of candidates closer than `minDist`, keeps the one with the larger perimeter. */
  notTooNear(candidates: Point[][], minDist: number): Point[][] {
    const notTooNear: Point[][] = [], tooNear: boolean[] = [],
      len = candidates.length;
    let dist: number, dx: number, dy: number, i: number, j: number, k: number;

    for (i = 0; i < len; ++i) {

      for (j = i + 1; j < len; ++j) {
        dist = 0;

        for (k = 0; k < 4; ++k) {
          dx = candidates[i][k].x - candidates[j][k].x;
          dy = candidates[i][k].y - candidates[j][k].y;

          dist += dx * dx + dy * dy;
        }

        if ((dist / 4) < (minDist * minDist)) {

          if (CV.perimeter(candidates[i]) < CV.perimeter(candidates[j])) {
            tooNear[i] = true;
          } else {
            tooNear[j] = true;
          }
        }
      }
    }

    for (i = 0; i < len; ++i) {
      if (!tooNear[i]) {
        notTooNear.push(candidates[i]);
      }
    }

    return notTooNear;
  }

  /** Reads the bits inside each candidate and keeps those that match the dictionary. */
  findMarkers(imageSrc: CV.Image, candidates: Point[][], warpSize: number): Marker[] {
    const markers: Marker[] = [], len = candidates.length;
    let candidate: Point[], marker: Marker | null, i: number;

    for (i = 0; i < len; ++i) {
      candidate = candidates[i];

      CV.warp(imageSrc, this.homography, candidate, warpSize);

      CV.threshold(this.homography, this.homography, CV.otsu(this.homography));

      marker = this.getMarker(this.homography, candidate);
      if (marker) {
        markers.push(marker);
      }
    }

    return markers;
  }

  /** Decodes a warped, binarized candidate; null unless it has a black border and matches a code. */
  getMarker(imageSrc: CV.Image, candidate: Point[]): Marker | null {
    const markSize = this.dictionary.markSize;
    const width = (imageSrc.width / markSize) >>> 0,
      minZero = (width * width) >> 1,
      bits: number[][] = [],
      rotations: number[][][] = [];
    let square: CV.Rect, inc: number, i: number, j: number;

    for (i = 0; i < markSize; ++i) {
      inc = (0 === i || (markSize - 1) === i) ? 1 : (markSize - 1);

      for (j = 0; j < markSize; j += inc) {
        square = {
          x: j * width,
          y: i * width,
          width: width,
          height: width
        };
        if (CV.countNonZero(imageSrc, square) > minZero) {
          return null;
        }
      }
    }

    for (i = 0; i < markSize - 2; ++i) {
      bits[i] = [];

      for (j = 0; j < markSize - 2; ++j) {
        square = {
          x: (j + 1) * width,
          y: (i + 1) * width,
          width: width,
          height: width
        };

        bits[i][j] = CV.countNonZero(imageSrc, square) > minZero ? 1 : 0;
      }
    }

    rotations[0] = bits;

    let foundMin: DictionaryMatch | null = null;
    let rot = 0;
    for (i = 0; i < 4; i++) {
      const found = this.dictionary.find(rotations[i]);
      if (found && (foundMin === null || found.distance < foundMin.distance)) {
        foundMin = found;
        rot = i;
        if (foundMin.distance === 0)
          break;
      }
      rotations[i + 1] = this.rotate(rotations[i]);
    }

    if (foundMin)
      return new Marker(foundMin.id, this.rotate2(candidate, 4 - rot), foundMin.distance);

    return null;
  }

  /** Rotates a square bit matrix by 90°. */
  rotate(src: number[][]): number[][] {
    const dst: number[][] = [], len = src.length;
    let i: number, j: number;

    for (i = 0; i < len; ++i) {
      dst[i] = [];
      for (j = 0; j < src[i].length; ++j) {
        dst[i][j] = src[src[i].length - j - 1][i];
      }
    }

    return dst;
  }

  /** Cyclically shifts `src` left by `rotation` positions. */
  rotate2<T>(src: T[], rotation: number): T[] {
    const dst: T[] = [], len = src.length;
    let i: number;

    for (i = 0; i < len; ++i) {
      dst[i] = src[(rotation + i) % len];
    }

    return dst;
  }
}
