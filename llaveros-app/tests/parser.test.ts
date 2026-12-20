/// <reference types="node" />
import { analizar, leerLista } from '../src/parser';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const lista = ['Mauricio', 'Pablo', 'Juan', 'Francisco', 'Francesca', 'Ramírez', 'Juan Carlos', 'Víctor', 'De la Cruz', 'Ana', 'Ester', 'José Luis'];
const r = (t: string, c = lista) => analizar(t, c).map((d) => `${d.nombre}${d.cantidad === null ? '' : ' ' + d.cantidad}${d.tipo ? ' [' + d.tipo + ']' : ''}${d.enCatalogo ? '' : ' (nuevo)'}`);

test('nombres con número', () => {
  assert.deepEqual(r('Francisco 3, Pablo 4, Francesca 5, Ramírez 8'), ['Francisco 3', 'Pablo 4', 'Francesca 5', 'Ramírez 8']);
});
test('números en palabras', () => {
  assert.deepEqual(r('francisco tres pablo cuatro ramirez treinta y dos juan una'), ['Francisco 3', 'Pablo 4', 'Ramírez 32', 'Juan 1']);
});
test('errores del reconocimiento', () => {
  assert.deepEqual(r('Francesco 5 bictor 2 mauriscio 1 ramires 4'), ['Francisco 5', 'Víctor 2', 'Mauricio 1', 'Ramírez 4']);
});
test('nombres compuestos y apellidos con "de"', () => {
  assert.deepEqual(r('Juan Carlos 2 Juan 3 de la cruz 6 jose luis 1'), ['Juan Carlos 2', 'Juan 3', 'De la Cruz 6', 'José Luis 1']);
});
test('solo nombres, sin número', () => {
  assert.deepEqual(r('Mauricio Pablo Juan'), ['Mauricio', 'Pablo', 'Juan']);
});
test('faltan / sobran', () => {
  assert.deepEqual(r('faltan Juan 2 Mauricio 5 sobran Pablo 1'), ['Juan 2 [falta]', 'Mauricio 5 [falta]', 'Pablo 1 [sobra]']);
});
test('nombres fuera de la lista', () => {
  assert.deepEqual(r('Gutiérrez 3 y Pablo 2 pon este Ximena cuatro'), ['Gutiérrez 3 (nuevo)', 'Pablo 2', 'Ximena 4 (nuevo)']);
});
test('relleno no se confunde con nombres', () => {
  assert.deepEqual(r('este Ester 2 con Ana 1'), ['Ester 2', 'Ana 1']);
});
test('número pegado', () => {
  assert.deepEqual(r('Pablo4 Juan10'), ['Pablo 4', 'Juan 10']);
});
test('sin catálogo', () => {
  assert.deepEqual(r('Mauricio 3 pablo 2', []), ['Mauricio 3 (nuevo)', 'Pablo 2 (nuevo)']);
});
test('leer lista pegada', () => {
  assert.deepEqual(leerLista('1. Pablo\n- Juan Carlos\nMauricio, Ana; pablo\n\n'), ['Pablo', 'Juan Carlos', 'Mauricio', 'Ana']);
});
