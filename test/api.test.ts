import { describe, expect, expectTypeOf, test } from 'vitest';
import * as main from '../src/index';
import {
  AR,
  DICTIONARIES,
  Detector,
  Dictionary,
  Marker,
  registerDictionary,
  type DetectionCallback,
  type DetectorConfig,
  type DictionaryCode,
  type DictionaryDefinition,
  type DictionaryMatch,
  type ImageLike,
  type JpegDecoder,
  type Point,
} from '../src/index';
import * as browserAruco from '../src/browser/aruco';
import * as CV from '../src/cv';
import { ARUCO_4X4_1000 } from '../src/dictionaries/aruco_4x4_1000';
import * as posit1 from '../src/posit1';
import * as posit2 from '../src/posit2';

describe('runtime exports', () => {
  test('the main entry point', () => {
    expect(Object.keys(main).sort()).toEqual(['AR', 'DICTIONARIES', 'Detector', 'Dictionary', 'Marker', 'registerDictionary']);
  });

  test('the deprecated AR namespace mirrors the named exports', () => {
    expect(AR.Detector).toBe(Detector);
    expect(AR.Dictionary).toBe(Dictionary);
    expect(AR.Marker).toBe(Marker);
    expect(AR.DICTIONARIES).toBe(DICTIONARIES);
    expect(AR.registerDictionary).toBe(registerDictionary);
  });

  test('the posit entry points', () => {
    expect(Object.keys(posit1).sort()).toEqual(['Pose', 'Posit', 'pseudoInverse']);
    expect(Object.keys(posit2).sort()).toEqual(['Mat3', 'Pose', 'Posit', 'Vec3']);
  });

  test('the browser bundle adds CV to the AR global', () => {
    expect(browserAruco.Detector).toBe(Detector);
    expect(browserAruco.CV).toBe(CV);
  });
});

describe('types', () => {
  test('Detector', () => {
    expectTypeOf(Detector).constructorParameters.toEqualTypeOf<[config?: DetectorConfig | null]>();
    expectTypeOf<Detector['detect']>().parameters.toEqualTypeOf<[image: ImageLike]>();
    expectTypeOf<Detector['detect']>().returns.toEqualTypeOf<Marker[]>();
    expectTypeOf<Detector['detectStreamInit']>().parameter(2).toEqualTypeOf<DetectionCallback | undefined>();
    expectTypeOf<Detector['detectMJPEGStreamInit']>().parameter(3).toEqualTypeOf<JpegDecoder>();
    expectTypeOf<DetectorConfig>().toEqualTypeOf<{
      dictionaryName?: string;
      dictionary?: DictionaryDefinition;
      maxHammingDistance?: number;
    }>();
  });

  test('Marker', () => {
    expectTypeOf<Marker>().toEqualTypeOf<{ id: number; corners: Point[]; hammingDistance: number }>();
    expectTypeOf<Point>().toEqualTypeOf<{ x: number; y: number }>();
  });

  test('Dictionary', () => {
    expectTypeOf(Dictionary).constructorParameters.toEqualTypeOf<[dictionary: string | DictionaryDefinition]>();
    expectTypeOf<Dictionary['codeList']>().toEqualTypeOf<string[]>();
    expectTypeOf<Dictionary['markSize']>().toEqualTypeOf<number>();
    expectTypeOf<Dictionary['generateSVG']>().toEqualTypeOf<(id: number) => string>();
    expectTypeOf<Dictionary['find']>().returns.toEqualTypeOf<DictionaryMatch | undefined>();
  });

  test('dictionary definitions', () => {
    expectTypeOf(ARUCO_4X4_1000).toEqualTypeOf<DictionaryDefinition>();
    expectTypeOf<DictionaryDefinition['codeList']>().toEqualTypeOf<readonly DictionaryCode[]>();
    expectTypeOf<DictionaryCode>().toEqualTypeOf<number | string | readonly number[]>();
    // Definitions written as literals are accepted without annotations.
    expectTypeOf({ nBits: 16, codeList: [0x1234, '0xabcd', [1, 2]] }).toExtend<DictionaryDefinition>();
  });

  test('images', () => {
    expectTypeOf<{ width: number; height: number; data: Uint8ClampedArray }>().toExtend<ImageLike>();
    expectTypeOf<{ width: number; height: number; data: number[] }>().toExtend<ImageLike>();
    expectTypeOf<CV.Image>().toExtend<ImageLike>();
  });

  test('poses', () => {
    expectTypeOf<posit1.Pose['bestRotation']>().toEqualTypeOf<number[][]>();
    expectTypeOf<posit2.Pose['bestTranslation']>().toEqualTypeOf<number[]>();
    expectTypeOf<posit1.Posit['pose']>().parameters.toEqualTypeOf<[imagePoints: Point[]]>();
  });
});
