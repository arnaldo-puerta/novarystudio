import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Detectado, Tipo, normalizar } from './parser';

export interface Item {
  id: string;
  nombre: string;
  cantidad: number | null;
  tipo: Tipo;
  /** Nombres de la lista que se parecían casi igual, para confirmar. */
  dudas?: string[];
}

export interface Datos {
  catalogo: string[];
  items: Item[];
  motor: 'whisper' | 'telefono';
}

const CLAVE = 'llaveros:v1';
const VACIO: Datos = { catalogo: [], items: [], motor: 'whisper' };

/** Guarda la lista y el conteo en el celular para no perderlos al cerrar la app. */
export function useDatosGuardados() {
  const [datos, setDatos] = useState<Datos>(VACIO);
  const [listo, setListo] = useState(false);
  const cargado = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(CLAVE)
      .then((t) => {
        if (t) setDatos({ ...VACIO, ...JSON.parse(t) });
      })
      .catch(() => {})
      .finally(() => {
        cargado.current = true;
        setListo(true);
      });
  }, []);

  useEffect(() => {
    if (cargado.current) AsyncStorage.setItem(CLAVE, JSON.stringify(datos)).catch(() => {});
  }, [datos]);

  return { datos, setDatos, listo };
}

let contador = 0;
export const nuevoId = () => `${Date.now().toString(36)}-${(contador++).toString(36)}`;

/**
 * Pasa lo detectado al conteo. Un nombre aparece una sola vez: si ya estaba,
 * se actualiza (fijar, sumar o restar) y se le pone el tipo; "borrar" lo quita.
 */
export function aplicar(items: Item[], detectados: Detectado[], modo: Tipo) {
  let lista = items.map((i) => ({ ...i }));
  const tocados: string[] = [];
  for (const d of detectados) {
    const k = normalizar(d.nombre);
    if (d.op === 'borrar') {
      lista = lista.filter((i) => normalizar(i.nombre) !== k);
      continue;
    }
    const tipo = d.tipo ?? modo;
    let item = lista.find((i) => normalizar(i.nombre) === k);
    if (!item) {
      item = { id: nuevoId(), nombre: d.nombre, cantidad: null, tipo };
      lista.push(item);
    }
    item.tipo = tipo;
    if (d.cantidad !== null) {
      const antes = item.cantidad ?? 0;
      item.cantidad =
        d.op === 'sumar' ? antes + d.cantidad : d.op === 'restar' ? Math.max(0, antes - d.cantidad) : d.cantidad;
    }
    item.dudas = d.alternativas.length ? d.alternativas : undefined;
    if (!tocados.includes(item.id)) tocados.push(item.id);
  }
  return { lista, tocados: tocados.filter((id) => lista.some((i) => i.id === id)) };
}

/** Cambia el nombre de un renglón por la alternativa elegida (si ya existía, se suman). */
export function cambiarNombre(items: Item[], id: string, nombre: string): Item[] {
  const item = items.find((i) => i.id === id);
  if (!item) return items;
  const k = normalizar(nombre);
  const otro = items.find((i) => i.id !== id && normalizar(i.nombre) === k && i.tipo === item.tipo);
  if (otro) {
    return items
      .filter((i) => i.id !== id)
      .map((i) =>
        i.id === otro.id
          ? { ...i, cantidad: i.cantidad === null && item.cantidad === null ? null : (i.cantidad ?? 0) + (item.cantidad ?? 0) }
          : i,
      );
  }
  return items.map((i) => (i.id === id ? { ...i, nombre, dudas: undefined } : i));
}
