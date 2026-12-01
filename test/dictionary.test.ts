import { afterEach, describe, expect, test } from 'vitest';
import { DICTIONARIES, Dictionary, registerDictionary, type DictionaryDefinition } from '../src/aruco';

// Two 16-bit codes, written in each supported format.
const codeA = 0b1010_0000_1111_0011; // 0xa0f3
const codeB = 0b0000_0000_0000_0001;
const bitsA = '1010000011110011';
const bitsB = '0000000000000001';

const tiny: DictionaryDefinition = { name: 'TINY', nBits: 16, tau: 3, codeList: [codeA, codeB] };

afterEach(() => {
  delete DICTIONARIES.TINY;
});

describe('codes', () => {
  test.each<[string, DictionaryDefinition['codeList']]>([
    ['numbers', [codeA, codeB]],
    ['hex strings', ['a0f3', '0x1']],
    ['hex strings with a C suffix', ['0xa0f3UL', '0x1UL']],
    ['bytes', [[0xa0, 0xf3], [0x00, 0x01]]],
  ])('reads %s', (_, codeList) => {
    expect(new Dictionary({ nBits: 16, tau: 1, codeList }).codeList).toEqual([bitsA, bitsB]);
  });

  test('reads byte codes whose last byte is partial', () => {
    // 25 bits: three full bytes, then 1 bit.
    const d = new Dictionary({ nBits: 25, tau: 1, codeList: [[0xff, 0x00, 0xaa, 0x1]] });
    expect(d.codeList).toEqual(['1111111100000000101010101']);
  });

  test('maps each code to its id', () => {
    const d = new Dictionary(tiny);
    expect(d.codes).toEqual({ [bitsA]: { id: 0 }, [bitsB]: { id: 1 } });
    expect(d.nBits).toBe(16);
    expect(d.markSize).toBe(6);
  });

  test('rejects codes it cannot read', () => {
    const bad = { nBits: 16, tau: 1, codeList: [codeA, { not: 'a code' }] } as unknown as DictionaryDefinition;
    expect(() => new Dictionary(bad)).toThrow(new Error('Invalid code 1 in dictionary custom: {"not":"a code"}'));
  });

  test('rejects codes longer than nBits', () => {
    expect(() => new Dictionary({ name: 'X', nBits: 4, tau: 1, codeList: [0b11111] }))
      .toThrow(new Error('The code 0 in dictionary X is not 4 bits long but 5: 11111'));
  });
});

describe('tau', () => {
  test('uses the declared value', () => {
    expect(new Dictionary(tiny).tau).toBe(3);
  });

  test.each([undefined, null, 0])('is computed when the definition gives %s', (tau) => {
    // codeA and codeB differ in 7 bits.
    expect(new Dictionary({ nBits: 16, tau, codeList: [codeA, codeB] }).tau).toBe(7);
  });
});

describe('find', () => {
  const d = new Dictionary(tiny);
  const rows = (bits: string): number[][] => [0, 4, 8, 12].map((i) => [...bits.slice(i, i + 4)].map(Number));

  test('finds exact matches', () => {
    expect(d.find(rows(bitsA))).toEqual({ id: 0, distance: 0 });
    expect(d.find(rows(bitsB))).toEqual({ id: 1, distance: 0 });
  });

  test('finds the closest code within tau', () => {
    expect(d.find(rows('1010000011110010'))).toEqual({ id: 0, distance: 1 });
    expect(d.find(rows('0000000000000111'))).toEqual({ id: 1, distance: 2 });
  });

  test('returns undefined when every code differs in tau bits or more', () => {
    expect(d.find(rows('0000000000001111'))).toBeUndefined();
  });
});

describe('generateSVG', () => {
  test('draws the border and one white square per 1 bit', () => {
    const svg = new Dictionary(tiny).generateSVG(1);
    expect(svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">'
      + '<rect x="0" y="0" width="8" height="8" fill="white"/>'
      + '<rect x="1" y="1" width="6" height="6" fill="black"/>'
      + '<rect x="5" y="5" width="1" height="1" fill="white"/>'
      + '</svg>',
    );
    expect(new Dictionary(tiny).generateSVG(0).match(/fill="white"/g)).toHaveLength(1 + 8);
  });

  test('rejects ids outside the dictionary', () => {
    expect(() => new Dictionary(tiny).generateSVG(2))
      .toThrow(new Error('The id "2" is not valid for the dictionary "TINY". ID must be between 0 and 1 included.'));
  });
});

describe('registry', () => {
  test('has ARUCO and ARUCO_MIP_36h12 built in', () => {
    expect(Object.keys(DICTIONARIES)).toEqual(['ARUCO', 'ARUCO_MIP_36h12']);
    expect(new Dictionary('ARUCO').codeList).toHaveLength(1023);
    expect(new Dictionary('ARUCO_MIP_36h12').codeList).toHaveLength(250);
  });

  test('registerDictionary makes a definition available by name', () => {
    expect(() => new Dictionary('TINY')).toThrow(new Error('The dictionary "TINY" is not recognized.'));
    registerDictionary('TINY', tiny);
    expect(new Dictionary('TINY')).toMatchObject({ dicName: 'TINY', codeList: [bitsA, bitsB] });
  });

  test('ignores names inherited from Object.prototype', () => {
    expect(() => new Dictionary('toString')).toThrow('is not recognized');
  });

  test('names a definition after its name field', () => {
    expect(new Dictionary(tiny).dicName).toBe('TINY');
    expect(new Dictionary({ nBits: 16, tau: 1, codeList: [1] }).dicName).toBe('custom');
  });
});
