import * as api from './aruco';

export * from './aruco';

/**
 * The same API as one object, so 2.x code written as
 * `const AR = require('js-aruco2').AR` keeps working.
 *
 * @deprecated Import the named exports instead: `import { Detector } from 'js-aruco2'`.
 */
export const AR: typeof api = api;
