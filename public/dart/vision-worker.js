import { detectBoard } from './vision.js';
onmessage = e => postMessage(detectBoard(e.data));
