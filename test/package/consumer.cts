// Type-checked as CommonJS with module/moduleResolution "nodenext".
import aruco = require('js-aruco2');
import dictionaries = require('js-aruco2/dictionaries/aruco_4x4_1000');

const detector: aruco.Detector = new aruco.Detector({ dictionary: dictionaries.ARUCO_4X4_1000 });
const legacy: aruco.Detector = new aruco.AR.Detector({ dictionaryName: 'ARUCO' });
const markers: aruco.Marker[] = detector.detect({ width: 1, height: 1, data: [0, 0, 0, 255] });

export = { legacy, markers };
