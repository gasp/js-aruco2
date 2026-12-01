/*
Copyright (c) 2012 Juan Mellado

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
- "3D Pose Estimation"
  Andrew Kirillow
  http://www.aforgenet.com/articles/posit/
*/

import type { Point } from './cv';
import { svdcmp } from './svd';

export type { Point };

/** The two candidate poses of a coplanar marker, best (lowest error) first. */
export class Pose {
  bestError: number;
  bestRotation: number[][];
  bestTranslation: number[];
  alternativeError: number;
  alternativeRotation: number[][];
  alternativeTranslation: number[];

  constructor(error1: number, rotation1: number[][], translation1: number[], error2: number, rotation2: number[][], translation2: number[]) {
    this.bestError = error1;
    this.bestRotation = rotation1;
    this.bestTranslation = translation1;
    this.alternativeError = error2;
    this.alternativeRotation = rotation2;
    this.alternativeTranslation = translation2;
  }
}

/**
 * Pose estimation of a square marker with the coplanar POSIT algorithm, as
 * described by Andrew Kirillov (AForge.NET). Errors are mean corner-angle
 * differences in degrees.
 */
export class Posit {
  model: Vec3[];
  focalLength: number;
  modelVectors!: Mat3;
  modelPseudoInverse!: Mat3;
  modelNormal!: Vec3;

  /**
   * @param modelSize Real side length of the marker (for example in millimetres).
   * @param focalLength Camera focal length in pixels; the canvas width is a usable approximation.
   */
  constructor(modelSize: number, focalLength: number) {
    this.model = this.buildModel(modelSize);
    this.focalLength = focalLength;

    this.init();
  }

  buildModel(modelSize: number): Vec3[] {
    const half = modelSize / 2.0;

    return [
      new Vec3(-half, half, 0.0),
      new Vec3(half, half, 0.0),
      new Vec3(half, -half, 0.0),
      new Vec3(-half, -half, 0.0)];
  }

  init(): void {
    const d = new Vec3(), v = new Mat3();

    this.modelVectors = Mat3.fromRows(
      Vec3.sub(this.model[1], this.model[0]),
      Vec3.sub(this.model[2], this.model[0]),
      Vec3.sub(this.model[3], this.model[0]));

    const u = Mat3.clone(this.modelVectors);

    svdcmp(u.m, 3, 3, d.v, v.m);

    this.modelPseudoInverse = Mat3.mult(
      Mat3.mult(v, Mat3.fromDiagonal(Vec3.inverse(d))), Mat3.transpose(u));

    this.modelNormal = v.column(d.minIndex());
  }

  /**
   * Estimates the pose from the marker corners, given in image coordinates
   * centred on the image centre with the y axis pointing up.
   */
  pose(points: Point[]): Pose {
    const eps = new Vec3(1.0, 1.0, 1.0),
      rotation1 = new Mat3(), rotation2 = new Mat3(),
      translation1 = new Vec3(), translation2 = new Vec3();

    this.pos(points, eps, rotation1, rotation2, translation1, translation2);

    const error1 = this.iterate(points, rotation1, translation1);
    const error2 = this.iterate(points, rotation2, translation2);

    return error1 < error2 ?
      new Pose(error1, rotation1.m, translation1.v, error2, rotation2.m, translation2.v) :
      new Pose(error2, rotation2.m, translation2.v, error1, rotation1.m, translation1.v);
  }

  pos(points: Point[], eps: Vec3, rotation1: Mat3, rotation2: Mat3, translation1: Vec3, translation2: Vec3): void {
    const xi = new Vec3(points[1].x, points[2].x, points[3].x),
      yi = new Vec3(points[1].y, points[2].y, points[3].y),
      xs = Vec3.addScalar(Vec3.mult(xi, eps), -points[0].x),
      ys = Vec3.addScalar(Vec3.mult(yi, eps), -points[0].y),
      i0 = Mat3.multVector(this.modelPseudoInverse, xs),
      j0 = Mat3.multVector(this.modelPseudoInverse, ys),
      s = j0.square() - i0.square(),
      ij = Vec3.dot(i0, j0);
    let r = 0.0, theta = 0.0,
      i: Vec3, j: Vec3, k: Vec3, inorm: number, jnorm: number, scale: number, temp: Vec3;

    if (0.0 === s) {
      r = Math.sqrt(Math.abs(2.0 * ij));
      theta = (-Math.PI / 2.0) * (ij < 0.0 ? -1 : (ij > 0.0 ? 1.0 : 0.0));
    } else {
      r = Math.sqrt(Math.sqrt(s * s + 4.0 * ij * ij));
      theta = Math.atan(-2.0 * ij / s);
      if (s < 0.0) {
        theta += Math.PI;
      }
      theta /= 2.0;
    }

    const lambda = r * Math.cos(theta);
    const mu = r * Math.sin(theta);

    //First possible rotation/translation
    i = Vec3.add(i0, Vec3.multScalar(this.modelNormal, lambda));
    j = Vec3.add(j0, Vec3.multScalar(this.modelNormal, mu));
    inorm = i.normalize();
    jnorm = j.normalize();
    k = Vec3.cross(i, j);
    rotation1.copy(Mat3.fromRows(i, j, k));

    scale = (inorm + jnorm) / 2.0;
    temp = Mat3.multVector(rotation1, this.model[0]);
    translation1.v = [
      points[0].x / scale - temp.v[0],
      points[0].y / scale - temp.v[1],
      this.focalLength / scale];

    //Second possible rotation/translation
    i = Vec3.sub(i0, Vec3.multScalar(this.modelNormal, lambda));
    j = Vec3.sub(j0, Vec3.multScalar(this.modelNormal, mu));
    inorm = i.normalize();
    jnorm = j.normalize();
    k = Vec3.cross(i, j);
    rotation2.copy(Mat3.fromRows(i, j, k));

    scale = (inorm + jnorm) / 2.0;
    temp = Mat3.multVector(rotation2, this.model[0]);
    translation2.v = [
      points[0].x / scale - temp.v[0],
      points[0].y / scale - temp.v[1],
      this.focalLength / scale];
  }

  iterate(points: Point[], rotation: Mat3, translation: Vec3): number {
    const rotation1 = new Mat3(), rotation2 = new Mat3(),
      translation1 = new Vec3(), translation2 = new Vec3();
    let prevError = Infinity, i = 0, eps: Vec3, error = 0, error1: number, error2: number;

    for (; i < 100; ++i) {
      eps = Vec3.addScalar(Vec3.multScalar(
        Mat3.multVector(this.modelVectors, rotation.row(2)), 1.0 / translation.v[2]), 1.0);

      this.pos(points, eps, rotation1, rotation2, translation1, translation2);

      error1 = this.getError(points, rotation1, translation1);
      error2 = this.getError(points, rotation2, translation2);

      if (error1 < error2) {
        rotation.copy(rotation1);
        translation.copy(translation1);
        error = error1;
      } else {
        rotation.copy(rotation2);
        translation.copy(translation2);
        error = error2;
      }

      if ((error <= 2.0) || (error > prevError)) {
        break;
      }

      prevError = error;
    }

    return error;
  }

  /** Mean difference, in degrees, between the corner angles of the image and of the reprojected model. */
  getError(points: Point[], rotation: Mat3, translation: Vec3): number {
    const v1 = Vec3.add(Mat3.multVector(rotation, this.model[0]), translation).v,
      v2 = Vec3.add(Mat3.multVector(rotation, this.model[1]), translation).v,
      v3 = Vec3.add(Mat3.multVector(rotation, this.model[2]), translation).v,
      v4 = Vec3.add(Mat3.multVector(rotation, this.model[3]), translation).v;

    v1[0] *= this.focalLength / v1[2];
    v1[1] *= this.focalLength / v1[2];
    v2[0] *= this.focalLength / v2[2];
    v2[1] *= this.focalLength / v2[2];
    v3[0] *= this.focalLength / v3[2];
    v3[1] *= this.focalLength / v3[2];
    v4[0] *= this.focalLength / v4[2];
    v4[1] *= this.focalLength / v4[2];

    const modeled: Point[] = [
      { x: v1[0], y: v1[1] },
      { x: v2[0], y: v2[1] },
      { x: v3[0], y: v3[1] },
      { x: v4[0], y: v4[1] }
    ];

    const ia1 = this.angle(points[0], points[1], points[3]);
    const ia2 = this.angle(points[1], points[2], points[0]);
    const ia3 = this.angle(points[2], points[3], points[1]);
    const ia4 = this.angle(points[3], points[0], points[2]);

    const ma1 = this.angle(modeled[0], modeled[1], modeled[3]);
    const ma2 = this.angle(modeled[1], modeled[2], modeled[0]);
    const ma3 = this.angle(modeled[2], modeled[3], modeled[1]);
    const ma4 = this.angle(modeled[3], modeled[0], modeled[2]);

    return (Math.abs(ia1 - ma1) +
      Math.abs(ia2 - ma2) +
      Math.abs(ia3 - ma3) +
      Math.abs(ia4 - ma4)) / 4.0;
  }

  /** Angle at `a`, in degrees, between the segments a-b and a-c. */
  angle(a: Point, b: Point, c: Point): number {
    const x1 = b.x - a.x, y1 = b.y - a.y,
      x2 = c.x - a.x, y2 = c.y - a.y;

    return Math.acos((x1 * x2 + y1 * y2) /
      (Math.sqrt(x1 * x1 + y1 * y1) * Math.sqrt(x2 * x2 + y2 * y2))) * 180.0 / Math.PI;
  }
}

/** Minimal 3-component vector used by {@link Posit}. */
export class Vec3 {
  v: number[];

  constructor(x?: number, y?: number, z?: number) {
    this.v = [x || 0.0, y || 0.0, z || 0.0];
  }

  copy(a: Vec3): this {
    const v = this.v, av = a.v;

    v[0] = av[0];
    v[1] = av[1];
    v[2] = av[2];

    return this;
  }

  static add(a: Vec3, b: Vec3): Vec3 {
    const vector = new Vec3(), v = vector.v, av = a.v, bv = b.v;

    v[0] = av[0] + bv[0];
    v[1] = av[1] + bv[1];
    v[2] = av[2] + bv[2];

    return vector;
  }

  static sub(a: Vec3, b: Vec3): Vec3 {
    const vector = new Vec3(), v = vector.v, av = a.v, bv = b.v;

    v[0] = av[0] - bv[0];
    v[1] = av[1] - bv[1];
    v[2] = av[2] - bv[2];

    return vector;
  }

  static mult(a: Vec3, b: Vec3): Vec3 {
    const vector = new Vec3(), v = vector.v, av = a.v, bv = b.v;

    v[0] = av[0] * bv[0];
    v[1] = av[1] * bv[1];
    v[2] = av[2] * bv[2];

    return vector;
  }

  static addScalar(a: Vec3, b: number): Vec3 {
    const vector = new Vec3(), v = vector.v, av = a.v;

    v[0] = av[0] + b;
    v[1] = av[1] + b;
    v[2] = av[2] + b;

    return vector;
  }

  static multScalar(a: Vec3, b: number): Vec3 {
    const vector = new Vec3(), v = vector.v, av = a.v;

    v[0] = av[0] * b;
    v[1] = av[1] * b;
    v[2] = av[2] * b;

    return vector;
  }

  static dot(a: Vec3, b: Vec3): number {
    const av = a.v, bv = b.v;

    return av[0] * bv[0] + av[1] * bv[1] + av[2] * bv[2];
  }

  static cross(a: Vec3, b: Vec3): Vec3 {
    const av = a.v, bv = b.v;

    return new Vec3(
      av[1] * bv[2] - av[2] * bv[1],
      av[2] * bv[0] - av[0] * bv[2],
      av[0] * bv[1] - av[1] * bv[0]);
  }

  /** Normalizes in place and returns the original length. */
  normalize(): number {
    const v = this.v,
      len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);

    if (len > 0.0) {
      v[0] /= len;
      v[1] /= len;
      v[2] /= len;
    }

    return len;
  }

  /** Component-wise reciprocal; zero components stay zero. */
  static inverse(a: Vec3): Vec3 {
    const vector = new Vec3(), v = vector.v, av = a.v;

    if (av[0] !== 0.0) {
      v[0] = 1.0 / av[0];
    }
    if (av[1] !== 0.0) {
      v[1] = 1.0 / av[1];
    }
    if (av[2] !== 0.0) {
      v[2] = 1.0 / av[2];
    }

    return vector;
  }

  square(): number {
    const v = this.v;

    return v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  }

  minIndex(): number {
    const v = this.v;

    return v[0] < v[1] ? (v[0] < v[2] ? 0 : 2) : (v[1] < v[2] ? 1 : 2);
  }
}

/** Minimal 3 x 3 matrix used by {@link Posit}. */
export class Mat3 {
  m: number[][];

  constructor() {
    this.m = [[0.0, 0.0, 0.0],
      [0.0, 0.0, 0.0],
      [0.0, 0.0, 0.0]];
  }

  static clone(a: Mat3): Mat3 {
    const matrix = new Mat3(), m = matrix.m, am = a.m;

    m[0][0] = am[0][0];
    m[0][1] = am[0][1];
    m[0][2] = am[0][2];
    m[1][0] = am[1][0];
    m[1][1] = am[1][1];
    m[1][2] = am[1][2];
    m[2][0] = am[2][0];
    m[2][1] = am[2][1];
    m[2][2] = am[2][2];

    return matrix;
  }

  copy(a: Mat3): this {
    const m = this.m, am = a.m;

    m[0][0] = am[0][0];
    m[0][1] = am[0][1];
    m[0][2] = am[0][2];
    m[1][0] = am[1][0];
    m[1][1] = am[1][1];
    m[1][2] = am[1][2];
    m[2][0] = am[2][0];
    m[2][1] = am[2][1];
    m[2][2] = am[2][2];

    return this;
  }

  static fromRows(a: Vec3, b: Vec3, c: Vec3): Mat3 {
    const matrix = new Mat3(), m = matrix.m, av = a.v, bv = b.v, cv = c.v;

    m[0][0] = av[0];
    m[0][1] = av[1];
    m[0][2] = av[2];
    m[1][0] = bv[0];
    m[1][1] = bv[1];
    m[1][2] = bv[2];
    m[2][0] = cv[0];
    m[2][1] = cv[1];
    m[2][2] = cv[2];

    return matrix;
  }

  static fromDiagonal(a: Vec3): Mat3 {
    const matrix = new Mat3(), m = matrix.m, av = a.v;

    m[0][0] = av[0];
    m[1][1] = av[1];
    m[2][2] = av[2];

    return matrix;
  }

  static transpose(a: Mat3): Mat3 {
    const matrix = new Mat3(), m = matrix.m, am = a.m;

    m[0][0] = am[0][0];
    m[0][1] = am[1][0];
    m[0][2] = am[2][0];
    m[1][0] = am[0][1];
    m[1][1] = am[1][1];
    m[1][2] = am[2][1];
    m[2][0] = am[0][2];
    m[2][1] = am[1][2];
    m[2][2] = am[2][2];

    return matrix;
  }

  static mult(a: Mat3, b: Mat3): Mat3 {
    const matrix = new Mat3(), m = matrix.m, am = a.m, bm = b.m;

    m[0][0] = am[0][0] * bm[0][0] + am[0][1] * bm[1][0] + am[0][2] * bm[2][0];
    m[0][1] = am[0][0] * bm[0][1] + am[0][1] * bm[1][1] + am[0][2] * bm[2][1];
    m[0][2] = am[0][0] * bm[0][2] + am[0][1] * bm[1][2] + am[0][2] * bm[2][2];
    m[1][0] = am[1][0] * bm[0][0] + am[1][1] * bm[1][0] + am[1][2] * bm[2][0];
    m[1][1] = am[1][0] * bm[0][1] + am[1][1] * bm[1][1] + am[1][2] * bm[2][1];
    m[1][2] = am[1][0] * bm[0][2] + am[1][1] * bm[1][2] + am[1][2] * bm[2][2];
    m[2][0] = am[2][0] * bm[0][0] + am[2][1] * bm[1][0] + am[2][2] * bm[2][0];
    m[2][1] = am[2][0] * bm[0][1] + am[2][1] * bm[1][1] + am[2][2] * bm[2][1];
    m[2][2] = am[2][0] * bm[0][2] + am[2][1] * bm[1][2] + am[2][2] * bm[2][2];

    return matrix;
  }

  static multVector(matrix: Mat3, a: Vec3): Vec3 {
    const m = matrix.m, av = a.v;

    return new Vec3(
      m[0][0] * av[0] + m[0][1] * av[1] + m[0][2] * av[2],
      m[1][0] * av[0] + m[1][1] * av[1] + m[1][2] * av[2],
      m[2][0] * av[0] + m[2][1] * av[1] + m[2][2] * av[2]);
  }

  column(index: number): Vec3 {
    const m = this.m;

    return new Vec3(m[0][index], m[1][index], m[2][index]);
  }

  row(index: number): Vec3 {
    const m = this.m;

    return new Vec3(m[index][0], m[index][1], m[index][2]);
  }
}
