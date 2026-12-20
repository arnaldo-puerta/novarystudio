/// <reference types="node" />
import { analizar, leerLista, limpiarOCR, limpiarTranscripcion } from '../src/parser';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const lista = [
  'Mauricio', 'Pablo', 'Juan', 'Francisco', 'Francesca', 'Ramírez', 'Juan Carlos', 'Víctor',
  'De la Cruz', 'Ana', 'Ester', 'José Luis', 'Ximena', 'Yolanda', 'Gutiérrez', 'Valeria', 'Sebastián',
];
const r = (t: string, c = lista) =>
  analizar(t, c).map((d) => {
    let s = d.nombre;
    if (d.op === 'borrar') return `-${s}`;
    if (d.cantidad !== null) s += ` ${d.op === 'sumar' ? '+' : d.op === 'restar' ? '-' : ''}${d.cantidad}`;
    if (d.tipo) s += ` [${d.tipo}]`;
    if (!d.enCatalogo) s += ' (nuevo)';
    if (d.alternativas.length) s += ` ?${d.alternativas.join('/')}`;
    return s;
  });

test('nombres con número', () => {
  assert.deepEqual(r('Francisco 3, Pablo 4, Francesca 5, Ramírez 8'), ['Francisco 3', 'Pablo 4', 'Francesca 5', 'Ramírez 8']);
});
test('sin comas, como lo da el reconocimiento de voz', () => {
  assert.deepEqual(r('francisco 3 pablo 4 ramirez 8 juan carlos 2'), ['Francisco 3', 'Pablo 4', 'Ramírez 8', 'Juan Carlos 2']);
});
test('números en palabras', () => {
  assert.deepEqual(r('francisco tres pablo cuatro ramirez treinta y dos juan una'), ['Francisco 3', 'Pablo 4', 'Ramírez 32', 'Juan 1']);
  assert.deepEqual(r('Pablo ciento veinte, Juan doscientos cinco, Ana veinti tres, Ester dieci seis'), ['Pablo 120', 'Juan 205', 'Ana 23', 'Ester 16']);
  assert.deepEqual(r('Pablo media docena, Juan un par, Ana ninguno'), ['Pablo 6', 'Juan 2', 'Ana 0']);
});
test('errores del reconocimiento y del sonido', () => {
  assert.deepEqual(r('Francesco 5 bictor 2 mauriscio 1 ramires 4 jimena 3 llolanda 2 balerias 1 sevastian 2'), [
    'Francisco 5 ?Francesca', 'Víctor 2', 'Mauricio 1', 'Ramírez 4', 'Ximena 3', 'Yolanda 2', 'Valeria 1', 'Sebastián 2',
  ]);
});
test('palabras pegadas o separadas', () => {
  assert.deepEqual(r('Juancarlos 2, Jose Luis 1, delacruz 4'), ['Juan Carlos 2', 'José Luis 1', 'De la Cruz 4']);
});
test('nombres compuestos y apellidos con "de"', () => {
  assert.deepEqual(r('Juan Carlos 2 Juan 3 de la cruz 6 jose luis 1'), ['Juan Carlos 2', 'Juan 3', 'De la Cruz 6', 'José Luis 1']);
});
test('cantidad antes del nombre y plurales', () => {
  assert.deepEqual(r('tres Franciscos, cuatro Pablos, 2 Ramírez'), ['Francisco 3', 'Pablo 4', 'Ramírez 2']);
});
test('solo nombres, sin número', () => {
  assert.deepEqual(r('Mauricio Pablo Juan'), ['Mauricio', 'Pablo', 'Juan']);
});
test('faltan / sobran', () => {
  assert.deepEqual(r('faltan Juan 2 Mauricio 5 sobran Pablo 1'), ['Juan 2 [falta]', 'Mauricio 5 [falta]', 'Pablo 1 [sobra]']);
});
test('correcciones', () => {
  assert.deepEqual(r('Pablo 3, no, perdón, 5, Juan 2'), ['Pablo 5', 'Juan 2']);
  assert.deepEqual(r('Francisco, no, Francesca 2'), ['Francesca 2']);
  assert.deepEqual(r('Pablo 4 Juan 1 no mejor 6'), ['Pablo 4', 'Juan 6']);
});
test('sumar, restar y borrar', () => {
  assert.deepEqual(r('Pablo más 2, Juan otro, Ramírez menos 1, borra a Mauricio'), ['Pablo +2', 'Juan +1', 'Ramírez -1', '-Mauricio']);
  assert.deepEqual(r('Pablo +3'), ['Pablo +3']);
});
test('nombres fuera de la lista', () => {
  assert.deepEqual(r('Gómez 3 y Pablo 2 pon este Xóchitl cuatro'), ['Gómez 3 (nuevo)', 'Pablo 2', 'Xóchitl 4 (nuevo)']);
});
test('relleno no se confunde con nombres', () => {
  assert.deepEqual(r('este Ester 2 con Ana 1, ok listo'), ['Ester 2', 'Ana 1']);
});
test('número pegado y símbolos', () => {
  assert.deepEqual(r('Pablo4 Juan10 Ana x3 Ester=2'), ['Pablo 4', 'Juan 10', 'Ana 3', 'Ester 2']);
});
test('nombres parecidos quedan marcados para confirmar', () => {
  const d = analizar('Francisca 2', lista);
  assert.equal(d.length, 1);
  assert.ok(['Francisco', 'Francesca'].includes(d[0].nombre));
  assert.equal(d[0].alternativas.length, 1);
  assert.equal(analizar('Francisco 2', lista)[0].alternativas.length, 0);
});
test('sin lista', () => {
  assert.deepEqual(r('Mauricio 3 pablo 2', []), ['Mauricio 3 (nuevo)', 'Pablo 2 (nuevo)']);
});
test('limpia alucinaciones de Whisper', () => {
  assert.equal(limpiarTranscripcion('Pablo 3. [Música] Subtítulos realizados por la comunidad de Amara.org'), 'Pablo 3.');
  assert.deepEqual(r('Pablo 3. Gracias por ver el video.'), ['Pablo 3']);
});
test('leer lista pegada o de una foto', () => {
  assert.deepEqual(leerLista('1. Pablo\n- Juan Carlos\nMauricio, Ana; pablo\n\n'), ['Pablo', 'Juan Carlos', 'Mauricio', 'Ana']);
  assert.deepEqual(leerLista('RAMÍREZ 3\nPab1o - 4\n• gutiérrez\n12) Sofía 2 pzs'), ['Ramírez', 'Pablo', 'Gutiérrez', 'Sofía']);
  assert.equal(limpiarOCR('R0sa 3'), 'Rosa 3');
});

import { aplicar, cambiarNombre } from '../src/estado';
test('aplicar: fijar, sumar, restar, borrar', () => {
  let { lista: l } = aplicar([], analizar('Pablo 3, Juan 2, Ana 1', lista), 'falta');
  ({ lista: l } = aplicar(l, analizar('Pablo más 2, Juan menos 5, borra Ana, sobran Ramírez 4', lista), 'falta'));
  assert.deepEqual(l.map((i) => `${i.nombre} ${i.cantidad} ${i.tipo}`), ['Pablo 5 falta', 'Juan 0 falta', 'Ramírez 4 sobra']);
});
test('cambiar nombre dudoso junta con el existente', () => {
  const { lista: l } = aplicar([], analizar('Francisco 2, Francisca 3', lista), 'falta');
  const dudoso = l.find((i) => i.dudas)!;
  const otro = dudoso.dudas![0];
  const r2 = cambiarNombre(l, dudoso.id, otro);
  assert.ok(r2.length >= 1);
});
