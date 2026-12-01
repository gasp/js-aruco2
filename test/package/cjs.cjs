// Loads the built package by name, as a CommonJS consumer would.
const assert = require('node:assert/strict');
const { Detector, Dictionary } = require('js-aruco2');
const { ARUCO_MIP_36h12 } = require('js-aruco2/dictionaries/aruco_mip_36h12');
const { APRILTAG_36h11 } = require('js-aruco2/dictionaries');
const POS = require('js-aruco2/posit1');
const { markerImage } = require('./fixture.cjs');

const image = markerImage(new Dictionary(ARUCO_MIP_36h12).codeList[7]);
assert.deepEqual(new Detector().detect(image).map((m) => m.id), [7]);

// 2.x code keeps working through the deprecated AR namespace.
const AR = require('js-aruco2').AR;
assert.deepEqual(new AR.Detector({ dictionaryName: 'ARUCO_MIP_36h12' }).detect(image).map((m) => m.id), [7]);

const tag = markerImage(new Dictionary(APRILTAG_36h11).codeList[100]);
assert.deepEqual(new Detector({ dictionary: APRILTAG_36h11 }).detect(tag).map((m) => m.id), [100]);
assert.equal(typeof new POS.Posit(35, 640).pose, 'function');

console.log('cjs: ok');
