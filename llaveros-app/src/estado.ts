import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Detectado, Tipo, normalizar } from './parser';

export interface Item {
  id: string;
  nombre: string;
  cantidad: number | null;
  tipo: Tipo;
}

export interface Datos {
  catalogo: string[];
  items: Item[];
}

const CLAVE = 'llaveros:v1';
const VACIO: Datos = { catalogo: [], items: [] };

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
 * se actualiza su cantidad (si se dijo) y su tipo.
 */
export function aplicar(items: Item[], detectados: Detectado[], modo: Tipo) {
  const lista = items.map((i) => ({ ...i }));
  const tocados: string[] = [];
  for (const d of detectados) {
    const tipo = d.tipo ?? modo;
    const k = normalizar(d.nombre);
    let item = lista.find((i) => normalizar(i.nombre) === k);
    if (!item) {
      item = { id: nuevoId(), nombre: d.nombre, cantidad: null, tipo };
      lista.push(item);
    }
    item.tipo = tipo;
    if (d.cantidad !== null) item.cantidad = d.cantidad;
    if (!tocados.includes(item.id)) tocados.push(item.id);
  }
  return { lista, tocados };
}
