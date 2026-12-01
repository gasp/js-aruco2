import { readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Dictionary } from '../src/aruco';
import * as dictionaries from '../src/dictionaries/index';

const entries = Object.entries(dictionaries);

/** Dictionaries whose tau was null in 2.0.0 and is now precomputed. */
const PRECOMPUTED = ['ARTOOLKITPLUS', 'ARTOOLKITPLUSBCH', 'ARUCO_4X4_1000', 'ARUCO_5X5_1000', 'ARUCO_6X6_1000', 'ARUCO_7X7_1000'];

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Minimum Hamming distance between bit-string codes (up to 64 bits), computed on 32-bit words. */
function minimumDistance(codes: string[]): number {
  const words = codes.map((code) => {
    const padded = code.padStart(64, '0');
    return [parseInt(padded.slice(0, 32), 2), parseInt(padded.slice(32), 2)];
  });
  let min = Infinity;
  for (let i = 0; i < words.length; i++) {
    const [hi, lo] = words[i];
    for (let j = i + 1; j < words.length; j++) {
      const d = popcount(hi ^ words[j][0]) + popcount(lo ^ words[j][1]);
      if (d < min) min = d;
    }
  }
  return min;
}

test('the barrel exports every dictionary file', () => {
  const files = readdirSync(new URL('../src/dictionaries/', import.meta.url)).filter((f) => f.endsWith('.ts') && f !== 'index.ts');
  expect(entries).toHaveLength(files.length);
});

describe.each(entries)('%s', (exportName, definition) => {
  test('is named after its export', () => {
    expect(definition.name).toBe(exportName);
  });

  test('has square, valid codes', () => {
    expect(Number.isInteger(Math.sqrt(definition.nBits))).toBe(true);
    const d = new Dictionary(definition);
    expect(d.codeList.length).toBe(definition.codeList.length);
    expect(d.codeList.every((code) => code.length === definition.nBits)).toBe(true);
  });

  // A tau above the real minimum distance would let one marker be read as another.
  // Dictionaries that used to compute tau when loaded now declare exactly that value.
  test('declares a tau no larger than the minimum Hamming distance between its codes', () => {
    const d = new Dictionary(definition);
    const minimum = minimumDistance(d.codeList);
    expect(d.tau).toBeLessThanOrEqual(minimum);
    if (PRECOMPUTED.includes(exportName)) expect(d.tau).toBe(minimum);
  });
});

test('the computed tau matches the minimum Hamming distance', () => {
  const { codeList } = dictionaries.ARUCO_4X4_1000;
  const d = new Dictionary({ nBits: 16, tau: null, codeList });
  expect(d.tau).toBe(minimumDistance(d.codeList));
});

test('ARUCO is ARUCO_DEFAULT under its built-in name', () => {
  expect(dictionaries.ARUCO.codeList).toBe(dictionaries.ARUCO_DEFAULT.codeList);
  expect(dictionaries.ARUCO.name).toBe('ARUCO');
});

test('ARTAG ids 57 and 1023 share a code (upstream data)', () => {
  const d = new Dictionary(dictionaries.ARTAG);
  expect(d.codeList[57]).toBe(d.codeList[1023]);
  expect(d.tau).toBe(0);
});
