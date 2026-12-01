import type { DictionaryDefinition } from '../dictionary';
import { ARUCO_DEFAULT } from './aruco_default';

/** The original ArUco dictionary, built in as 'ARUCO'. Same codes as {@link ARUCO_DEFAULT}. */
export const ARUCO: DictionaryDefinition = { ...ARUCO_DEFAULT, name: 'ARUCO' };
