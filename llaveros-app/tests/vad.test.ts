/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DetectorVoz, base64APcm } from '../src/voz/vad';

const F = 16000;
/** Genera audio: ruido de fondo + "voz" (tono modulado) en los tramos indicados. */
function audio(tramos: [number, number][], totalMs: number, ruido = 0.01, voz = 0.25) {
  const n = (totalMs * F) / 1000;
  const a = new Int16Array(n);
  let semilla = 7;
  const rnd = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const ms = (i / F) * 1000;
    let v = rnd() * ruido;
    if (tramos.some(([a0, a1]) => ms >= a0 && ms < a1)) v += voz * Math.sin((2 * Math.PI * 180 * i) / F) * (0.6 + 0.4 * Math.sin(i / 300));
    a[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  }
  return a;
}
function correr(a: Int16Array, d = new DetectorVoz()) {
  const segs: Int16Array[] = [];
  for (let i = 0; i < a.length; i += 2048) segs.push(...d.push(a.slice(i, i + 2048)).segmentos);
  const f = d.flush();
  if (f) segs.push(f);
  return segs.map((s) => Math.round((s.length / F) * 1000));
}

test('corta en cada pausa', () => {
  const ms = correr(audio([[500, 1500], [2600, 3400], [4500, 6000]], 7000));
  assert.equal(ms.length, 3);
  assert.ok(ms[0] >= 1000 && ms[0] <= 1700, String(ms));
});
test('pausas cortas dentro de una frase no cortan', () => {
  assert.equal(correr(audio([[500, 1200], [1500, 2500]], 4000)).length, 1);
});
test('ignora golpes cortos y ruido de fondo', () => {
  assert.equal(correr(audio([[1000, 1080]], 3000)).length, 0);
  assert.equal(correr(audio([], 5000, 0.05)).length, 0);
});
test('funciona con ruido de fondo fuerte', () => {
  assert.equal(correr(audio([[1500, 2500], [3500, 4500]], 6000, 0.04, 0.35)).length, 2);
});
test('al terminar entrega lo que se estaba diciendo', () => {
  assert.equal(correr(audio([[500, 3000]], 3000)).length, 1);
});
test('base64 a PCM', () => {
  const pcm = new Int16Array([0, 1, -1, 32767, -32768, 1234]);
  const b64 = Buffer.from(pcm.buffer).toString('base64');
  assert.deepEqual([...base64APcm(b64)], [...pcm]);
});
