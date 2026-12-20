/**
 * Interpreta lo que se dicta (o escribe) y lo convierte en nombres con cantidad.
 *
 * Ejemplos:
 *   "Francisco 3, Pablo 4, Ramírez ocho"
 *   "faltan Juan dos Mauricio cinco sobran Pablo uno"
 *   "Mauricio Pablo Juan"            -> nombres sin cantidad
 *
 * Los nombres se comparan contra la lista (catálogo) con tolerancia a errores
 * del reconocimiento de voz: "Francesco" -> "Francisco", "Bictor" -> "Víctor".
 */

export type Tipo = 'falta' | 'sobra';

export interface Detectado {
  /** Nombre tal como se va a guardar (con la ortografía del catálogo si coincidió). */
  nombre: string;
  /** Cantidad dicha, o null si solo se mencionó el nombre. */
  cantidad: number | null;
  /** Tipo indicado con "faltan"/"sobran" en la misma frase; null = usar el modo actual. */
  tipo: Tipo | null;
  /** true si el nombre estaba en el catálogo. */
  enCatalogo: boolean;
}

// ---------------------------------------------------------------------------
// Normalización
// ---------------------------------------------------------------------------

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Clave "fonética" en español: junta letras que suenan igual. */
export function clave(texto: string): string {
  return normalizar(texto)
    .replace(/\s/g, '')
    .replace(/ch/g, 'C')
    .replace(/ll/g, 'y')
    .replace(/qu/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/w/g, 'b')
    .replace(/g(?=[ei])/g, 'j')
    .replace(/gu(?=[ei])/g, 'g')
    .replace(/h/g, '')
    .replace(/x/g, 'ks')
    .replace(/(.)\1+/g, '$1');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

function parecido(a: string, b: string): number {
  const largo = Math.max(a.length, b.length);
  return largo === 0 ? 1 : 1 - levenshtein(a, b) / largo;
}

/** Qué tanto se parecen dos nombres (0 a 1). */
export function similitud(dicho: string, nombre: string): number {
  const a = normalizar(dicho).replace(/\s/g, '');
  const b = normalizar(nombre).replace(/\s/g, '');
  if (a === b) return 1;
  const ka = clave(dicho);
  const kb = clave(nombre);
  if (ka === kb) return 0.97;
  return Math.max(parecido(a, b), parecido(ka, kb) - 0.02);
}

function umbral(nombre: string): number {
  const n = normalizar(nombre).replace(/\s/g, '').length;
  if (n <= 3) return 0.95; // "Ana", "Eva": solo exacto o casi
  if (n <= 5) return 0.78;
  return 0.74;
}

// ---------------------------------------------------------------------------
// Números en palabras
// ---------------------------------------------------------------------------

const UNIDADES: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21,
  veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24,
  veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29, cien: 100, ciento: 100,
};
const DECENAS: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70,
  ochenta: 80, noventa: 90,
};

/** Lee un número desde la posición i. Devuelve el valor y cuántas palabras usó. */
function leerNumero(t: string[], i: number): { valor: number; usadas: number } | null {
  const w = t[i];
  if (/^\d+$/.test(w)) return { valor: parseInt(w, 10), usadas: 1 };
  if (w in DECENAS) {
    const base = DECENAS[w];
    if (t[i + 1] === 'y' && t[i + 2] && UNIDADES[t[i + 2]] !== undefined && UNIDADES[t[i + 2]] < 10) {
      return { valor: base + UNIDADES[t[i + 2]], usadas: 3 };
    }
    return { valor: base, usadas: 1 };
  }
  if (w in UNIDADES) return { valor: UNIDADES[w], usadas: 1 };
  return null;
}

// ---------------------------------------------------------------------------
// Palabras que no son nombres
// ---------------------------------------------------------------------------

const FALTA = new Set(['falta', 'faltan', 'faltante', 'faltantes', 'faltaron']);
const SOBRA = new Set(['sobra', 'sobran', 'sobrante', 'sobrantes', 'sobraron']);
const RELLENO = new Set([
  'y', 'e', 'o', 'de', 'del', 'la', 'el', 'los', 'las', 'con', 'son', 'es', 'a', 'al',
  'pon', 'ponle', 'ponme', 'mas', 'pieza', 'piezas', 'llavero', 'llaveros', 'placa',
  'placas', 'tengo', 'hay', 'van', 'que', 'por', 'x', 'en', 'total', 'luego',
  'despues', 'tambien', 'otro', 'otra', 'otros', 'ok', 'bueno', 'este', 'esta',
  'eh', 'mmm', 'em', 'ah', 'nombre', 'apellido', 'igual', 'igualmente', 'le', 'se',
]);

// ---------------------------------------------------------------------------
// Análisis principal
// ---------------------------------------------------------------------------

/**
 * @param texto    Lo que se dictó o escribió.
 * @param catalogo Nombres conocidos (la lista de nombres + los ya usados).
 */
export function analizar(texto: string, catalogo: string[]): Detectado[] {
  const original = texto.replace(/(\d)([A-Za-zÁÉÍÓÚÑáéíóúñ])/g, '$1 $2').replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ])(\d)/g, '$1 $2');
  const palabrasOriginales = original
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const t = palabrasOriginales.map((p) => normalizar(p)).filter(Boolean);

  // Catálogo sin duplicados, con su forma normalizada y número de palabras.
  const vistos = new Set<string>();
  const cat = catalogo
    .map((n) => n.trim())
    .filter((n) => {
      const k = normalizar(n);
      if (!k || vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .map((n) => ({ nombre: n, palabras: normalizar(n).split(' ').length }));
  const maxPalabras = Math.max(1, ...cat.map((c) => c.palabras));

  const salida: Detectado[] = [];
  let tipo: Tipo | null = null;
  let pendiente: Detectado | null = null;

  const cerrar = () => {
    if (pendiente) salida.push(pendiente);
    pendiente = null;
  };

  let i = 0;
  while (i < t.length) {
    const w = t[i];

    if (FALTA.has(w) || SOBRA.has(w)) {
      cerrar();
      tipo = FALTA.has(w) ? 'falta' : 'sobra';
      // "Pablo 3 faltan": el tipo también aplica a lo dicho justo antes sin tipo.
      for (let k = salida.length - 1; k >= 0 && salida[k].tipo === null; k--) salida[k].tipo = tipo;
      i++;
      continue;
    }

    // ¿Es un nombre del catálogo? Se prueba primero con más palabras ("Juan Carlos").
    let mejor: { nombre: string; usadas: number; score: number } | null = null;
    for (let n = Math.min(maxPalabras, t.length - i); n >= 1; n--) {
      const trozo = t.slice(i, i + n);
      if (trozo.some((p) => /^\d+$/.test(p))) continue;
      const frase = trozo.join(' ');
      for (const c of cat) {
        if (Math.abs(c.palabras - n) > 0) continue;
        const s = similitud(frase, c.nombre);
        if (s >= umbral(c.nombre) && (!mejor || s > mejor.score + 0.001)) {
          mejor = { nombre: c.nombre, usadas: n, score: s };
        }
      }
      if (mejor && mejor.score >= 0.9) break; // buena coincidencia larga, no hace falta probar más corto
    }
    // Un número escrito con palabras ("tres") solo cuenta como número si no es un nombre exacto.
    const num = leerNumero(t, i);
    if (num && (!mejor || mejor.score < 1 || /^\d+$/.test(w))) {
      if (pendiente) {
        pendiente.cantidad = num.valor;
        cerrar();
      }
      i += num.usadas;
      continue;
    }

    // Palabras de relleno ("de", "este", "con"...) se ignoran salvo que sean
    // exactamente un nombre de la lista ("De la Cruz").
    if (RELLENO.has(w) && (!mejor || mejor.score < 0.97)) {
      i++;
      continue;
    }

    if (mejor) {
      cerrar();
      pendiente = { nombre: mejor.nombre, cantidad: null, tipo, enCatalogo: true };
      i += mejor.usadas;
      continue;
    }

    if (w.length < 2) {
      i++;
      continue;
    }

    // Palabra desconocida: nombre o apellido nuevo.
    cerrar();
    pendiente = {
      nombre: capitalizar(palabrasOriginales[i] ?? w),
      cantidad: null,
      tipo,
      enCatalogo: false,
    };
    i++;
  }
  cerrar();
  return salida;
}

export function capitalizar(p: string): string {
  return p
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((s) => (s.length ? s[0].toLocaleUpperCase('es') + s.slice(1) : s))
    .join('');
}

/** Convierte un texto pegado (uno por renglón o separados por coma) en lista de nombres. */
export function leerLista(texto: string): string[] {
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const crudo of texto.split(/[\n,;]+/)) {
    const nombre = crudo.replace(/^\s*[-*•\d.)]+\s*/, '').replace(/\s+/g, ' ').trim();
    const k = normalizar(nombre);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    salida.push(nombre);
  }
  return salida;
}
