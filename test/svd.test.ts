import { describe, expect, test } from 'vitest';
import { pythag, sign, svdcmp } from '../src/svd';
import { prng } from './helpers/synthetic';

function decompose(input: number[][]): { ok: boolean; u: number[][]; w: number[]; v: number[][] } {
  const u = input.map((row) => row.slice());
  const w: number[] = [];
  const v: number[][] = [[], [], []];
  const ok = svdcmp(u, input.length, 3, w, v);
  return { ok, u, w, v };
}

/** Checks A = U·diag(w)·Vᵀ, Vᵀ·V = I and w >= 0. */
function expectValidDecomposition(input: number[][]): void {
  const { ok, u, w, v } = decompose(input);
  expect(ok).toBe(true);
  for (let i = 0; i < input.length; i++) {
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) sum += u[i][k] * w[k] * v[j][k];
      expect(sum, `A[${i}][${j}] of ${JSON.stringify(input)}`).toBeCloseTo(input[i][j], 9);
    }
  }
  for (let i = 0; i < 3; i++) {
    expect(w[i]).toBeGreaterThanOrEqual(0);
    for (let j = 0; j < 3; j++) {
      let dot = 0;
      for (let k = 0; k < 3; k++) dot += v[k][i] * v[k][j];
      expect(dot).toBeCloseTo(i === j ? 1 : 0, 9);
    }
  }
}

describe('svdcmp', () => {
  const random = prng(42);
  const matrix = (rows: number): number[][] =>
    Array.from({ length: rows }, () => Array.from({ length: 3 }, () => random() * 20 - 10));

  test.each([3, 4, 6])('decomposes random %i x 3 matrices', (rows) => {
    for (let n = 0; n < 50; n++) expectValidDecomposition(matrix(rows));
  });

  // 2.0.0 kept a 1-based loop from Numerical Recipes in the branch that runs
  // for some rank-deficient matrices, and threw "Cannot read properties of
  // undefined" on all of these.
  test.each([
    [[[0, 1, 0], [0, 0, 0], [0, 0, 0]]],
    [[[0, 1, 1], [0, 0, 2], [0, 0, 0]]],
    [[[2, 1, 0], [0, 0, 0], [0, 0, 3]]],
    [[[0, 1, 0], [0, 0, 1], [0, 0, 0], [0, 0, 0]]],
  ])('decomposes the rank-deficient matrix %j', (input) => {
    expectValidDecomposition(input);
  });

  test('decomposes every 3 x 3 matrix with entries in {0, 1}', () => {
    for (let bits = 0; bits < 512; bits++) {
      expectValidDecomposition([0, 1, 2].map((r) => [0, 1, 2].map((c) => (bits >> (r * 3 + c)) & 1)));
    }
  });
});

test('pythag', () => {
  expect(pythag(3, 4)).toBe(5);
  expect(pythag(-4, 3)).toBe(5);
  expect(pythag(0, 0)).toBe(0);
  expect(pythag(1e200, 1e200)).toBeCloseTo(Math.SQRT2 * 1e200, -190);
});

test('sign', () => {
  expect(sign(-3, 1)).toBe(3);
  expect(sign(3, -1)).toBe(-3);
  expect(sign(-3, 0)).toBe(3);
});
