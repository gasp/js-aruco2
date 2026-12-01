// Type-checked with module/moduleResolution "nodenext" against the built package.
import { Detector, Dictionary, type DetectorConfig, type DictionaryDefinition, type ImageLike, type Marker, type Point } from 'js-aruco2';
import * as CV from 'js-aruco2/cv';
import { APRILTAG_36h11 } from 'js-aruco2/dictionaries';
import { ARUCO_4X4_1000 } from 'js-aruco2/dictionaries/aruco_4x4_1000';
import { Posit, type Pose } from 'js-aruco2/posit1';
import * as POS2 from 'js-aruco2/posit2';

declare const imageData: ImageData;

const config: DetectorConfig = { dictionary: ARUCO_4X4_1000, maxHammingDistance: 1 };
const markers: Marker[] = new Detector(config).detect(imageData);
const corners: Point[] = markers[0].corners;
const distance: number = markers[0].hammingDistance;

const custom: DictionaryDefinition = { name: 'MINE', nBits: 16, codeList: [0x1234, '0xabcd', [0x12, 0x34]] };
const svg: string = new Dictionary(custom).generateSVG(0);
new Detector({ dictionary: APRILTAG_36h11 });

// @ts-expect-error dictionaryName is a string
new Detector({ dictionaryName: 42 });
// @ts-expect-error codes are numbers, strings or byte arrays
const invalid: DictionaryDefinition = { nBits: 16, codeList: [true] };

const pose: Pose = new Posit(35, 640).pose(corners);
const rotation: number[][] = pose.bestRotation;
const error: number = new POS2.Posit(35, 640).pose(corners).bestError;

const grey: CV.Image = CV.grayscale(imageData, new CV.Image());
const image: ImageLike = grey;

export { distance, svg, rotation, error, image, invalid };
