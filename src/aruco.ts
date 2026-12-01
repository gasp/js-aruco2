// The marker detection API: everything that 2.x exposed on the `AR` object.

export { Detector, Marker } from './detector';
export type { DetectionCallback, DetectorConfig, JpegDecoder } from './detector';
export { Dictionary, DICTIONARIES, registerDictionary } from './dictionary';
export type { DictionaryCode, DictionaryDefinition, DictionaryMatch } from './dictionary';
export type { ImageLike, Point } from './cv';
