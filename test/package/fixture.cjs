// Draws one marker (axis-aligned, 10 px per cell, white margin) as RGBA bytes.
// Plain CommonJS so that every smoke test can load it.

/** @param {string} bits Code in `Dictionary.codeList` format ('1' = white). */
function markerImage(bits, cell = 10) {
  const inner = Math.sqrt(bits.length);
  const cells = inner + 4; // margin + border + bits + border + margin
  const size = cells * cell;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / cell) - 1;
      const col = Math.floor(x / cell) - 1;
      if (row < 0 || col < 0 || row > inner + 1 || col > inner + 1) continue;
      const border = row === 0 || col === 0 || row === inner + 1 || col === inner + 1;
      const value = !border && bits[(row - 1) * inner + (col - 1)] === '1' ? 255 : 0;
      const offset = (y * size + x) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = value;
    }
  }
  return { width: size, height: size, data };
}

module.exports = { markerImage };
