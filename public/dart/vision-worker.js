import { detectBoard } from './vision.js';
onmessage = e => { const { id, img, quick, seed } = e.data; postMessage({ id, r: detectBoard(img, quick, seed) }); };
