import { describe, expect, test } from 'vitest';
import * as posit1 from '../src/posit1';
import * as posit2 from '../src/posit2';
import { projectMarker, referencePoses, rotationMatrix } from './helpers/synthetic';

const modelSize = 35;
const focalLength = 640;

/** Angle, in radians, of the rotation that takes `a` to `b`. */
function rotationAngle(a: number[][], b: number[][]): number {
  let trace = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) trace += a[k][i] * b[k][i];
  return Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2)));
}

// posit2 stops iterating once its corner angles are within 2°, so its depth
// can be a few percent off (as in 2.0.0); posit1 converges much further.
describe.each([
  ['posit1', posit1, 0.005],
  ['posit2', posit2, 0.05],
] as const)('%s', (_, POS, depthTolerance) => {
  test.each(referencePoses)('recovers the $name pose', ({ rotation, translation }) => {
    const truth = rotationMatrix(...rotation);
    const pose = new POS.Posit(modelSize, focalLength).pose(projectMarker(modelSize, focalLength, truth, translation));

    expect(pose).toBeInstanceOf(POS.Pose);
    expect(rotationAngle(pose.bestRotation, truth)).toBeLessThan(0.01);
    expect(Math.abs(pose.bestTranslation[0] - translation[0])).toBeLessThan(0.1);
    expect(Math.abs(pose.bestTranslation[1] - translation[1])).toBeLessThan(0.1);
    expect(Math.abs(pose.bestTranslation[2] - translation[2])).toBeLessThan(depthTolerance * translation[2]);
    expect(pose.bestError).toBeLessThanOrEqual(pose.alternativeError);
  });

  test('returns rotation matrices and translation vectors', () => {
    const points = projectMarker(modelSize, focalLength, rotationMatrix(0.2, 0.1, 0.3), [10, 20, 500]);
    const pose = new POS.Posit(modelSize, focalLength).pose(points);
    for (const r of [pose.bestRotation, pose.alternativeRotation]) {
      expect(r).toHaveLength(3);
      r.forEach((row) => expect(row).toHaveLength(3));
    }
    expect(pose.bestTranslation).toHaveLength(3);
    expect(pose.alternativeTranslation).toHaveLength(3);
  });
});

test('both estimators can be used side by side', () => {
  expect(posit1.Posit).not.toBe(posit2.Posit);
  const points = projectMarker(modelSize, focalLength, rotationMatrix(0.3, -0.2, 0.1), [20, -15, 400]);
  expect(new posit1.Posit(modelSize, focalLength).pose(points).bestTranslation[2]).toBeCloseTo(400, -1);
  expect(new posit2.Posit(modelSize, focalLength).pose(points).bestTranslation[2]).toBeCloseTo(400, -1);
});

test('pose() does not modify the image points', () => {
  const points = projectMarker(modelSize, focalLength, rotationMatrix(0.3, -0.2, 0.1), [20, -15, 400]);
  const copy = structuredClone(points);
  new posit1.Posit(modelSize, focalLength).pose(points);
  new posit2.Posit(modelSize, focalLength).pose(points);
  expect(points).toEqual(copy);
});
