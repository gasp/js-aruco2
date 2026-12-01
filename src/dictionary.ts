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

import { ARUCO } from './dictionaries/aruco';
import { ARUCO_MIP_36h12 } from './dictionaries/aruco_mip_36h12';

/**
 * One marker code, read row by row from the top-left cell with 1 for white:
 * a number, a hexadecimal string (read like `parseInt(code, 16)`, so
 * `'0x1084210UL'` works), or the code's bytes, most significant first.
 */
export type DictionaryCode = number | string | readonly number[];

/** The data that defines a dictionary of square markers. */
export interface DictionaryDefinition {
  /** Name shown in error messages. */
  name?: string;
  /** Number of payload bits; a perfect square (16 for 4x4 markers, 36 for 6x6, …). */
  nBits: number;
  /**
   * Minimum Hamming distance between any two codes, and the default
   * `maxHammingDistance` of a {@link Detector}. Computed from the codes when
   * missing, which is quadratic in the number of codes.
   */
  tau?: number | null;
  /** The codes; a code's position in the list is its marker id. */
  codeList: readonly DictionaryCode[];
}

/** Result of {@link Dictionary.find}. */
export interface DictionaryMatch {
  id: number;
  /** Number of bits that differ from the matched code. */
  distance: number;
}

/**
 * Dictionaries that `new Dictionary(name)` and `new Detector({ dictionaryName })`
 * can look up. Only ARUCO and ARUCO_MIP_36h12 are built in; add others with
 * {@link registerDictionary}, or pass definitions directly.
 */
export const DICTIONARIES: Record<string, DictionaryDefinition> = {
  ARUCO,
  ARUCO_MIP_36h12,
};

/** Makes a dictionary available by name to {@link Dictionary} and {@link Detector}. */
export function registerDictionary(name: string, definition: DictionaryDefinition): void {
  DICTIONARIES[name] = definition;
}

function lookup(name: string): DictionaryDefinition | undefined {
  return Object.prototype.hasOwnProperty.call(DICTIONARIES, name) ? DICTIONARIES[name] : undefined;
}

function hex2bin(hex: number, nBits: number): string {
  return hex.toString(2).padStart(nBits, '0');
}

function bytes2bin(byteList: readonly number[], nBits: number): string {
  let bits = '';
  for (const byte of byteList) {
    bits += byte.toString(2).padStart(bits.length + 8 > nBits ? nBits - bits.length : 8, '0');
  }
  return bits;
}

function hammingDistance(str1: string, str2: string): number {
  if (str1.length != str2.length)
    throw new Error('Hamming distance calculation require inputs of the same length');
  let distance = 0;
  for (let i = 0; i < str1.length; i++)
    if (str1[i] !== str2[i])
      distance += 1;
  return distance;
}

function calculateTau(codeList: string[]): number {
  let tau = Number.MAX_VALUE;
  for (let i = 0; i < codeList.length; i++)
    for (let j = i + 1; j < codeList.length; j++) {
      const distance = hammingDistance(codeList[i], codeList[j]);
      tau = distance < tau ? distance : tau;
    }
  return tau;
}

/** A dictionary prepared for matching: every code as a bit string. */
export class Dictionary {
  /** Marker id of each code, keyed by its bit string. */
  codes: Record<string, { id: number }>;
  /** Codes as bit strings of `nBits` characters, indexed by marker id. */
  codeList: string[];
  /** Matches must differ from a code in fewer than `tau` bits. */
  tau: number;
  nBits: number;
  /** Cells per marker side, including the black border. */
  markSize: number;
  dicName: string;

  /**
   * @param dictionary A definition, or the name of one in {@link DICTIONARIES}.
   */
  constructor(dictionary: string | DictionaryDefinition) {
    this.codes = {};
    this.codeList = [];
    const definition = typeof dictionary === 'string' ? lookup(dictionary) : dictionary;
    this.dicName = typeof dictionary === 'string' ? dictionary : dictionary.name ?? 'custom';
    if (!definition)
      throw new Error('The dictionary "' + dictionary + '" is not recognized.');

    this.nBits = definition.nBits;
    this.markSize = Math.sqrt(definition.nBits) + 2;
    for (let i = 0; i < definition.codeList.length; i++) {
      const entry = definition.codeList[i];
      let code: string | null = null;
      if (typeof entry === 'number')
        code = hex2bin(entry, definition.nBits);
      if (typeof entry === 'string')
        code = hex2bin(parseInt(entry, 16), definition.nBits);
      if (Array.isArray(entry))
        code = bytes2bin(entry, definition.nBits);
      if (code === null)
        throw new Error('Invalid code ' + i + ' in dictionary ' + this.dicName + ': ' + JSON.stringify(entry));
      if (code.length != definition.nBits)
        throw new Error('The code ' + i + ' in dictionary ' + this.dicName + ' is not ' + definition.nBits + ' bits long but ' + code.length + ': ' + code);
      this.codeList.push(code);
      this.codes[code] = {
        id: i
      };
    }
    this.tau = definition.tau || calculateTau(this.codeList);
  }

  /**
   * Finds the code closest to `bits` (rows of 0/1 cells), among those that
   * differ in fewer than `tau` bits. Returns undefined when none does.
   */
  find(bits: number[][]): DictionaryMatch | undefined {
    let val = '', i: number, j: number;
    for (i = 0; i < bits.length; i++) {
      const bitRow = bits[i];
      for (j = 0; j < bitRow.length; j++) {
        val += bitRow[j];
      }
    }
    const exact = this.codes[val];
    if (exact)
      return {
        id: exact.id,
        distance: 0
      };

    let minFound: DictionaryMatch | undefined;
    for (i = 0; i < this.codeList.length; i++) {
      const code = this.codeList[i];
      const distance = hammingDistance(val, code);
      if (distance < this.tau) {
        if (!minFound || minFound.distance > distance) {
          minFound = {
            id: this.codes[code].id,
            distance: distance
          };
        }
      }
    }
    return minFound;
  }

  /** Draws marker `id` as an SVG image, one unit per cell, with a one-cell white margin. */
  generateSVG(id: number): string {
    const code = this.codeList[id];
    if (code == null)
      throw new Error('The id "' + id + '" is not valid for the dictionary "' + this.dicName + '". ID must be between 0 and ' + (this.codeList.length - 1) + ' included.');
    const size = this.markSize - 2;
    let svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (size + 4) + ' ' + (size + 4) + '">';
    svg += '<rect x="0" y="0" width="' + (size + 4) + '" height="' + (size + 4) + '" fill="white"/>';
    svg += '<rect x="1" y="1" width="' + (size + 2) + '" height="' + (size + 2) + '" fill="black"/>';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (code[y * size + x] == '1')
          svg += '<rect x="' + (x + 2) + '" y="' + (y + 2) + '" width="1" height="1" fill="white"/>';
      }
    }
    svg += '</svg>';
    return svg;
  }
}
