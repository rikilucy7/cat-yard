// Воркер: печёт звуки в фоне, чтобы загрузка и игра не дёргались.
import { render } from './audio_synth.js';
onmessage = (e) => { for (const [name, i] of e.data) { const s = render(name, i); postMessage({ name, i, ch: s.ch, root: s.root }, s.ch.map(c => c.buffer)); } postMessage({ done: true }); };
