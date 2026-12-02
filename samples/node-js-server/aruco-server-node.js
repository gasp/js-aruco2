/*
Copyright (c) 2020 Damiano Falcioni

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/

import { createServer } from 'node:http';
import { readFileSync, writeFile } from 'node:fs';
import jpeg from 'jpeg-js';
import { Detector } from 'js-aruco2';
import * as dictionaries from 'js-aruco2/dictionaries';

const config = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).config;

const PORT = config.port || 8081;
const SECRET = config.secret || '';
const DICTIONARY_NAME = config.dictionaryName || 'ARUCO_MIP_36h12';

const dictionary = dictionaries[DICTIONARY_NAME];
if (!dictionary) {
  throw new Error(`Unknown dictionary "${DICTIONARY_NAME}". Available: ${Object.keys(dictionaries).join(', ')}`);
}

const detector = new Detector({
  dictionary,
  maxHammingDistance: config.maxHammingDistance
});

let lastJpeg = null;

function onMarkerDetection(image, markerList) {
  lastJpeg = jpeg.encode(image, 50).data;
  writeFile('camera_out.jpg', lastJpeg, (err) => {
    if (err) console.error(err);
  });
  if (markerList.length !== 0) console.log(markerList);
}

// requestTimeout: 0 keeps the FFMPEG upload open past Node's default 5 minute limit
const server = createServer({ requestTimeout: 0 }, (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');

  if (pathname === '/stream' + SECRET) {
    console.log('Stream connected: ' + request.socket.remoteAddress);
    detector.detectStreamInit(config.cameraWidth, config.cameraHeight, onMarkerDetection);
    // ffmpeg sends data in chunks of variable length
    request.on('data', (chunk) => detector.detectStream(chunk));
    request.on('end', () => {
      console.log('Stream disconnected');
      response.end();
    });
  } else if (pathname === '/camera_out.jpg' && lastJpeg) {
    response.writeHead(200, { 'Content-Type': 'image/jpeg' });
    response.end(lastJpeg);
  } else {
    response.writeHead(404);
    response.end();
  }
});

server.listen(PORT);

console.log('DATA INPUT: Awaiting Streams from FFMPEG on http://127.0.0.1:' + PORT + '/stream' + SECRET);
console.log('DEBUG: Output stream available on http://127.0.0.1:' + PORT + '/camera_out.jpg');
