// Runs the IIFE bundles as classic <script>s would: in one global scope, in order.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import fixture from './fixture.cjs';

const script = (name) => new vm.Script(readFileSync(new URL(`../../dist/browser/${name}`, import.meta.url), 'utf8'), { filename: name });
const page = () => vm.createContext({});

const context = page();
script('aruco.js').runInContext(context);
script('dictionaries.js').runInContext(context);
script('posit1.js').runInContext(context);

const { AR, POS } = context;
assert.equal(typeof AR.Detector, 'function');
assert.equal(typeof AR.CV.Image, 'function');
assert.equal(typeof POS.Posit, 'function');
assert.ok('APRILTAG_36h11' in AR.DICTIONARIES, 'dictionaries.js registers every dictionary');

context.image = fixture.markerImage(new AR.Dictionary('APRILTAG_36h11').codeList[5]);
const ids = vm.runInContext(`new AR.Detector({ dictionaryName: 'APRILTAG_36h11' }).detect(image).map((m) => m.id)`, context);
assert.deepEqual([...ids], [5]);

assert.throws(() => script('dictionaries.js').runInContext(page()), /load aruco\.js before dictionaries\.js/);

const posit2 = page();
script('posit2.js').runInContext(posit2);
assert.equal(typeof posit2.POS.Posit, 'function');

console.log('browser: ok');
