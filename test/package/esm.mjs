// Loads the built package by name, as an ES module consumer would.
import assert from 'node:assert/strict';
import { AR, DICTIONARIES, Detector, Dictionary, Marker, registerDictionary } from 'js-aruco2';
import * as CV from 'js-aruco2/cv';
import * as all from 'js-aruco2/dictionaries';
import { ARUCO_4X4_1000 } from 'js-aruco2/dictionaries/aruco_4x4_1000';
import { Posit as Posit1 } from 'js-aruco2/posit1';
import { Posit as Posit2 } from 'js-aruco2/posit2';
import { svdcmp } from 'js-aruco2/svd';
import fixture from './fixture.cjs';

const detector = new Detector({ dictionary: ARUCO_4X4_1000 });
const markers = detector.detect(fixture.markerImage(new Dictionary(ARUCO_4X4_1000).codeList[42]));
assert.deepEqual(markers.map((m) => m.id), [42]);
assert.ok(markers[0] instanceof Marker);

assert.equal(new AR.Detector().dictionary.dicName, 'ARUCO_MIP_36h12');
assert.deepEqual(Object.keys(DICTIONARIES), ['ARUCO', 'ARUCO_MIP_36h12']);
assert.equal(typeof registerDictionary, 'function');
assert.equal(Object.keys(all).length, 20);
assert.equal(typeof CV.grayscale, 'function');
assert.equal(typeof svdcmp, 'function');
assert.notEqual(Posit1, Posit2);

// Only the paths in the exports map are reachable.
for (const path of ['js-aruco2/dist/index.js', 'js-aruco2/src/aruco.js', 'js-aruco2/dictionary']) {
  await assert.rejects(import(path), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }, path);
}

console.log('esm: ok');
