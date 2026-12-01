/*
Prints a js-aruco2 dictionary in the format of OpenCV's aruco module
(predefined_dictionaries.hpp): every marker's bits in its 4 rotations, packed
into bytes.

Usage, after `npm run build`:
> node scripts/dic2opencv.mjs ARUCO_MIP_36h12
*/

import { Dictionary } from 'js-aruco2';
import * as dictionaries from 'js-aruco2/dictionaries';

const name = process.argv[2] ?? 'ARUCO_MIP_36h12';
const definition = dictionaries[name];
if (!definition) {
  console.error(`Unknown dictionary "${name}". Available: ${Object.keys(dictionaries).join(', ')}`);
  process.exit(1);
}

const { codeList, nBits } = new Dictionary(definition);

const bin2bytes = (bin) => {
  const bytes = [];
  for (let i = 0; i < bin.length; i += 8) bytes.push(parseInt(bin.substring(i, Math.min(i + 8, bin.length)), 2));
  return bytes;
};
const bin2matrix = (bin) => {
  const size = Math.sqrt(bin.length);
  return Array.from({ length: size }, (_, i) => Array.from({ length: size }, (_, j) => Number(bin[i * size + j])));
};
const matrix2bin = (matrix) => matrix.map((row) => row.join('')).join('');
const rotate = (matrix) => matrix[0].map((_, index) => matrix.map((row) => row[row.length - 1 - index]));

const markers = codeList.map((bin) => {
  const r1 = rotate(bin2matrix(bin));
  const r2 = rotate(r1);
  const r3 = rotate(r2);
  return [bin2bytes(bin), bin2bytes(matrix2bin(r1)), bin2bytes(matrix2bin(r2)), bin2bytes(matrix2bin(r3))];
});

console.log(`static unsigned char DICT_${name}_BYTES[][4][${Math.ceil(nBits / 8)}] = ` + JSON.stringify(markers).replace(/\[/g, '{').replace(/]/g, '}') + ';');
