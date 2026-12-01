# JS-ARUCO2

**js-aruco2** is a fork of [js-aruco](https://github.com/jcmellado/js-aruco) that supports also the ARUCO_MIP_36h12 dictionary and any other ArUco or custom dictionary for square markers. Additionally, this library is ready to be used in NodeJS to recognize markers from FFMPEG video streams and allows to generate markers in SVG format.

**js-aruco2** is a pure Javascript implementation of [ArUco](https://www.uco.es/investiga/grupos/ava/portfolio/aruco/), a minimal library for Augmented Reality applications based on OpenCv. It is written in TypeScript and ships ES modules, CommonJS, type declarations and bundles for `<script>` tags.


## Demos

100% client side JavaScript, running in your browser (see details below):

- [Webcam live demo! (ARUCO Dictionary)](https://damianofalcioni.github.io/js-aruco2/samples/getusermedia/getusermedia_ARUCO.html)

- [Webcam live demo! (ARUCO_MIP_36h12 Dictionary)](https://damianofalcioni.github.io/js-aruco2/samples/getusermedia/getusermedia_ARUCO_MIP_36h12.html)

- [Visual debugging live demo (ARUCO_MIP_36h12 Dictionary)!](https://damianofalcioni.github.io/js-aruco2/samples/debug/debug.html)

- [3D Earth (ARUCO_MIP_36h12 Dictionary)!](https://damianofalcioni.github.io/js-aruco2/samples/debug-posit/debug-posit.html)

- [Markers Creator](https://damianofalcioni.github.io/js-aruco2/samples/marker-creator/marker-creator.html)

## Markers 

A square grid with an external unused black border. Internal cells contains id information.

The markes are recognized using the dictionary specified. The library currently support the following dictionaries:
- ARUCO: 7x7 Marker with 25 bit information, minimum hamming distance between any two codes = 3 and 1023 codes. [Create ARUCO Markers](https://damianofalcioni.github.io/js-aruco2/samples/marker-creator/marker-creator.html?dictionary=ARUCO).
- [ARUCO_MIP_36h12](https://sourceforge.net/projects/aruco/files/aruco_mip_36h12_dict.zip/download): 8x8 Marker with 36 bit information, minimum hamming distance between any two codes = 12 and 250 codes. [Create ARUCO_MIP_36h12 Markers](https://damianofalcioni.github.io/js-aruco2/samples/marker-creator/marker-creator.html?dictionary=ARUCO_MIP_36h12).

- AprilTag, ARTag, ARToolkitPlus, ChiliTags, and other ArUco additionals dictionaries are available in `js-aruco2/dictionaries` (sources in the [dictionaries folder](./src/dictionaries/)).

The library can be anyway easily adapted to work with any other ArUco dictionary for square markers. 

## Installation

```
npm install js-aruco2
```

```js
// ES modules and TypeScript
import { Detector } from 'js-aruco2';

// CommonJS
const { Detector } = require('js-aruco2');
```

Types are included. The package has these entry points:

| Import | Contents |
| --- | --- |
| `js-aruco2` | `Detector`, `Dictionary`, `Marker`, `DICTIONARIES`, `registerDictionary` and their types |
| `js-aruco2/dictionaries` | every dictionary definition |
| `js-aruco2/dictionaries/<file>` | one dictionary, for example `js-aruco2/dictionaries/aruco_4x4_1000` |
| `js-aruco2/posit1`, `js-aruco2/posit2` | pose estimation: `Posit` and `Pose` |
| `js-aruco2/cv` | the image processing functions used by the detector |
| `js-aruco2/svd` | singular value decomposition |

### Script tags

The files in `dist/browser` define globals, as the 2.x sources did:

- `aruco.js` defines `AR`, with the image processing functions as `AR.CV`.
- `dictionaries.js` registers every dictionary in `AR`; load it after `aruco.js`.
- `posit1.js` and `posit2.js` define `POS`.

```html
<script src="https://cdn.jsdelivr.net/npm/js-aruco2@3/dist/browser/aruco.js"></script>
<script>
  var detector = new AR.Detector();
</script>
```

## Usage
Create a `Detector` object using default ARUCO_MIP_36h12 dictionary:

```js
const detector = new Detector();
```
Create a `Detector` object using a specific dictionary, passing its definition:

```js
import { Detector } from 'js-aruco2';
import { APRILTAG_36h11 } from 'js-aruco2/dictionaries/apriltag_36h11';

const detector = new Detector({
  dictionary: APRILTAG_36h11
});
```

The dictionaries built into the library ('ARUCO' and 'ARUCO_MIP_36h12') can also be selected by name:

```js
const detector = new Detector({
  dictionaryName: 'ARUCO'
});
```

Additionally, is possible to specify a custom hamming distance for the specified dictionary:

```js
const detector = new Detector({
  dictionaryName: 'ARUCO_MIP_36h12',
  maxHammingDistance: 5
});
```

In the previous sample, the default maximum allowed hamming distance of the dictionary ARUCO_MIP_36h12 (that is 12) is replaced with 5. Doing so will be identified only markers with a detection error below 5, making the detection more reliable in case of high resolution images, at the cost of skipping possibles relevant markers in low resolution images.

### Markers detection on Canvas images
Call `detect` function with imageData parameter:

```js
const markers = detector.detect(imageData);
```

`markers` result will be an array of `Marker` objects with detected markers.

`Marker` objects have three properties:

 * `id`: Marker id.
 * `corners`: 2D marker corners, clockwise from the marker's top-left corner.
 * `hammingDistance`: number of bits that differ from the dictionary code (0 for a perfect read).

`imageData` argument must be a valid `ImageData` canvas object, or any object with `width`, `height` and RGBA `data`.

```js
const canvas = document.getElementById("canvas");
    
const context = canvas.getContext("2d");

const imageData = context.getImageData(0, 0, width, height);
```

### Markers detection on RGBA Raw images
Call `detectImage` function with width, height and data parameters:

```js
const markers = detector.detectImage(width, height, data);
```
`width` and `height` must be integer numbers representing the image size.
`data` must be an array of 8-bit unsigned values (eg. `Uint8ClampedArray`) containing the sequence of RGBA image bytes (R, G, B, A, R, G, B, A, R, G, B, A, ....).


### Markers detection on RGBA video stream
Initialize the stream detection calling the `detectStreamInit` function with width, height and callback parameters:

```js
detector.detectStreamInit(width, height, callback);
```
`width` and `height` must be integer numbers representing the size of video image.
`callback` must be a function that accept two parameters: the first is the image processed and the second the markers list detected

```js
const callback = function (image, markerList) {
  console.log(markerList);
};
```

The callback function will be called every time an image in the video stream is processed, providing the markers detection results.

After this initialization phase, the function detectStream must be called every time a video chunk is available (the function accept chunks of every size):

```js
detector.detectStream(data);
```
`data` must be an array of 8-bit unsigned values (eg. `Uint8ClampedArray` or a NodeJS `Buffer`) containing a video chunk as sequence of RGBA image bytes (R, G, B, A, R, G, B, A, R, G, B, A, ....). 

### Markers detection on MJPEG video stream
An MJPEG stream is a sequence of JPEG images. Initialize the detection with a function that decodes one JPEG image into RGBA bytes, for example with [jpeg-js](https://www.npmjs.com/package/jpeg-js):

```js
import jpeg from 'jpeg-js';

detector.detectMJPEGStreamInit(width, height, callback, (jpegImage) => jpeg.decode(jpegImage, { useTArray: true }).data);
```

Then call `detectMJPEGStream` with every chunk of the stream, of any size:

```js
detector.detectMJPEGStream(chunk);
```


## Markers Detection in NodeJS 
An example of server side detection in NodeJS using stream data from FFMPEG stream is available in the [samples/node-js-server](./samples/node-js-server) folder.


## Creation of Custom Dictionaries
A dictionary is a plain object that can be passed to the `Detector`:

```js
//example of custom dictionary
const MY_DICTIONARY = {
  name: 'MY_DICTIONARY',
  nBits: 25,
  tau: 1,
  codeList: ['0x1084210UL', '0x1084217UL', ...]
};

const detector = new Detector({
  dictionary: MY_DICTIONARY
});
```
`name` is optional and appears in error messages.
`nBits` must contain the bit dimension of the markers in your dictionary.
`tau` can contain the hamming distance of the codes in your dictionary (optional; when missing it is computed from the codes, which is slow for large dictionaries).
`codeList` must be an array with the code of every marker in your dictionary, as numbers, hexadecimal strings, or arrays of bytes. The order is important because the position in the array represents the marker id.

In TypeScript, the shape is available as the `DictionaryDefinition` type.

To select the dictionary by name instead, register it before the instantiation of the Detector:

```js
import { registerDictionary } from 'js-aruco2';

registerDictionary('MY_DICTIONARY', MY_DICTIONARY);

const detector = new Detector({
  dictionaryName: 'MY_DICTIONARY'
});
```

A dictionary can be converted to the OpenCV aruco format with `node scripts/dic2opencv.mjs <DICTIONARY_NAME>` (after `npm run build`).

## Creation of Marker SVG image
Create a `Dictionary` object providing as parameter the dictionary to use (a dictionary definition, or the name of a built-in or registered dictionary) and then call the function `generateSVG` providing as parameter the id to generate (that is a number between 0 and the size-1 of the `codeList` array in the specified dictionary):
```js
import { Dictionary } from 'js-aruco2';

const dictionary = new Dictionary('ARUCO');
const SVG = dictionary.generateSVG(0);
```
A [sample page](https://damianofalcioni.github.io/js-aruco2/samples/marker-creator/marker-creator.html) is available to show this feature.

## 3D Pose Estimation
Create a `Posit` object:

```js
import { Posit } from 'js-aruco2/posit1';

const posit = new Posit(modelSize, canvas.width);
```

`modelSize` argument must be the real marker size (millimeters).

Call `pose` function:

```js
const pose = posit.pose(corners);
```

`corners` must be centered on canvas:

```js
const corners = marker.corners;

for (let i = 0; i < corners.length; ++ i){
  const corner = corners[i];

  corner.x = corner.x - (canvas.width / 2);
  corner.y = (canvas.height / 2) - corner.y;
}
```

`pose` result will be a `Pose` object with two estimated poses (if any):

 * `bestError`: Error of the best estimated pose.
 * `bestRotation`: 3x3 rotation matrix of the best estimated pose.
 * `bestTranslation`: Translation vector of the best estimated pose.
 * `alternativeError`: Error of the alternative estimated pose.
 * `alternativeRotation`: 3x3 rotation matrix of the alternative estimated pose.
 * `alternativeTranslation`: Translation vector of the alternative estimated pose.

Note: `js-aruco2/posit1` and `js-aruco2/posit2` implement two variants of the algorithm, with the same API. With script tags, both define the `POS` global.

## Migrating from 2.x

- Import named exports: `import { Detector } from 'js-aruco2'` or `const { Detector } = require('js-aruco2')`. The `AR` object is still exported (deprecated), so `require('js-aruco2').AR` keeps working.
- Files under `js-aruco2/src/` can no longer be imported; use the entry points listed in [Installation](#installation).
- Dictionary files no longer add themselves to `AR.DICTIONARIES`. Instead of loading `src/dictionaries/aruco_4x4_1000.js` and passing `dictionaryName: 'ARUCO_4X4_1000'`, pass `dictionary: ARUCO_4X4_1000` imported from `js-aruco2/dictionaries/aruco_4x4_1000`, or call `registerDictionary`.
- `POS` and `CV` become `import * as POS from 'js-aruco2/posit1'` (or `posit2`) and `import * as CV from 'js-aruco2/cv'`.
- Script tags: replace `src/cv.js` and `src/aruco.js` with `dist/browser/aruco.js`, the dictionary files with `dist/browser/dictionaries.js`, and `src/svd.js` and `src/posit1.js` with `dist/browser/posit1.js`. `CV` is now `AR.CV`.
- Errors are thrown as `Error` objects instead of strings, with the same messages.
- Fixed: CHILITAGS markers were never detected and ARUCO_7X7_1000 markers were read with bit errors; `detectMJPEGStream` threw on every call; the SVD used by `posit1` threw on some rank-deficient matrices; `Detector` modified the config object passed to it. Detection results for all other dictionaries are unchanged.

## Development

```
npm install
npm test               # Vitest: unit and detection tests
npm run typecheck
npm run build          # tsdown: ESM, CommonJS, types and browser bundles in dist/
npm run check:package  # publint, arethetypeswrong, and smoke tests of the built package
```

The samples load the bundles from `dist/browser`: run `npm run build`, then serve the repository root over HTTP (for example with `npx serve`) and open the files in `samples/`. A site that publishes the samples must build first.

## Support Me <3
[![Buy me a coffee](https://user-images.githubusercontent.com/8982949/109154198-40129680-776e-11eb-8015-67da5a4c78d1.png)](https://www.paypal.me/damianofalcioni/0.99)
