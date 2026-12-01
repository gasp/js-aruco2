// <script> bundle: registers every dictionary in the `AR` global, so that
// `new AR.Detector({ dictionaryName: 'APRILTAG_36h11' })` works as in 2.x.
// Load it after aruco.js.

import type { DictionaryDefinition } from '../dictionary';
import * as dictionaries from '../dictionaries/index';

const AR = (globalThis as { AR?: { registerDictionary?: (name: string, definition: DictionaryDefinition) => void } }).AR;
if (!AR || typeof AR.registerDictionary !== 'function') {
  throw new Error('js-aruco2: load aruco.js before dictionaries.js');
}
for (const [name, definition] of Object.entries(dictionaries)) {
  AR.registerDictionary(name, definition);
}
