/**
 * Intérprete de lo que se dicta (o se escribe, o se lee de una foto) y lo
 * convierte en nombres con cantidad.
 *
 * Entiende, por ejemplo:
 *   "Francisco 3, Pablo 4, Ramírez ocho"          nombre y cantidad
 *   "tres Franciscos, cuatro Pablos"               cantidad antes del nombre, plurales
 *   "faltan Juan dos, sobran Pablo uno"            cambiar de lista hablando
 *   "Pablo 3, no, perdón, 5"                       corregir el último número
 *   "Francisco, no, Francesca 2"                   corregir el último nombre
 *   "Pablo más 2", "Juan otro", "Ramírez menos 1"  sumar / restar a lo que ya había
 *   "borra a Mauricio"                             quitar de la lista
 *   "Ramírez treinta y dos", "ciento veinte"       números en palabras
 *   "media docena", "un par", "ninguno"            cantidades coloquiales
 *
 * Los nombres se comparan contra la lista de nombres con tolerancia a errores
 * del reconocimiento: ortografía ("Francesco" → Francisco), sonido en español
 * ("Bictor" → Víctor, "Jimena" → Ximena), palabras pegadas o separadas
 * ("Juancarlos" → Juan Carlos) y plurales ("Pablos" → Pablo).
 */

export type Tipo = 'falta' | 'sobra';
export type Operacion = 'fijar' | 'sumar' | 'restar' | 'borrar';

export interface Detectado {
  /** Nombre tal como se va a guardar (con la ortografía de la lista si coincidió). */
  nombre: string;
  /** Cantidad dicha, o null si solo se mencionó el nombre. */
  cantidad: number | null;
  /** Qué hacer con la cantidad. */
  op: Operacion;
  /** Tipo indicado con "faltan"/"sobran" en la misma frase; null = usar el modo actual. */
  tipo: Tipo | null;
  /** true si el nombre estaba en la lista. */
  enCatalogo: boolean;
  /** Otros nombres de la lista que se parecen casi igual (para confirmar). */
  alternativas: string[];
}

// ---------------------------------------------------------------------------
// Normalización y comparación
// ---------------------------------------------------------------------------

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)([a-zñ])/g, '$1 $2')
    .replace(/([a-zñ])(\d)/g, '$1 $2')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Clave fonética para español de México: junta letras que suenan igual. */
export function clave(texto: string): string {
  return ` ${normalizar(texto)} `
    .replace(/ x(?=[aeiou])/g, ' j') // Ximena, Xavier
    .replace(/ wa/g, ' gua') // Walter ~ Gualter
    .replace(/\s/g, '')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/sh/g, 'C')
    .replace(/ch/g, 'C')
    .replace(/ll/g, 'y')
    .replace(/qu/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/x/g, 'ks')
    .replace(/v/g, 'b')
    .replace(/w/g, 'u')
    .replace(/gu(?=[ei])/g, 'g')
    .replace(/g(?=[ei])/g, 'j')
    .replace(/h/g, '')
    .replace(/y(?![aeiou])/g, 'i')
    .replace(/n(?=[bp])/g, 'm')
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
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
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
  if (n <= 3) return 0.95; // "Ana", "Eva": solo exacto o que suene igual
  if (n <= 5) return 0.78;
  return 0.74;
}

/** "Pablos" → "pablo", "Ramírezes" → "ramirez". */
function singular(w: string): string[] {
  const s: string[] = [];
  if (w.length > 4 && w.endsWith('es')) s.push(w.slice(0, -2));
  if (w.length > 3 && w.endsWith('s')) s.push(w.slice(0, -1));
  return s;
}

// ---------------------------------------------------------------------------
// Números
// ---------------------------------------------------------------------------

const UNIDADES: Record<string, number> = {
  cero: 0, ninguno: 0, ninguna: 0, nada: 0,
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7,
  ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14,
  quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
  veintisiete: 27, veintiocho: 28, veintinueve: 29,
  // Errores típicos del reconocimiento
  tes: 3, tre: 3, sei: 6, sies: 6,
};
const DECENAS: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
};
const CENTENAS: Record<string, number> = {
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500,
  seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
  ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};

/** Lee un número desde la posición i. Devuelve el valor y cuántas palabras usó. */
export function leerNumero(t: string[], i: number): { valor: number; usadas: number } | null {
  const w = t[i];
  if (w === undefined) return null;
  if (/^\d+$/.test(w)) return { valor: parseInt(w, 10), usadas: 1 };

  // Coloquiales
  if (w === 'docena') return { valor: 12, usadas: 1 };
  if (w === 'media' && t[i + 1] === 'docena') return { valor: 6, usadas: 2 };
  if ((w === 'un' || w === 'una') && t[i + 1] === 'docena') return { valor: 12, usadas: 2 };
  if (w === 'un' && t[i + 1] === 'par') return { valor: 2, usadas: 2 };
  // "dieci seis", "veinti tres" (el reconocimiento a veces los separa)
  if ((w === 'dieci' || w === 'veinti') && t[i + 1] && UNIDADES[t[i + 1]] !== undefined && UNIDADES[t[i + 1]] < 10) {
    return { valor: (w === 'dieci' ? 10 : 20) + UNIDADES[t[i + 1]], usadas: 2 };
  }

  let valor = 0;
  let usadas = 0;
  let j = i;
  if (CENTENAS[t[j]] !== undefined) {
    valor += CENTENAS[t[j]];
    j++;
    usadas++;
  }
  if (DECENAS[t[j]] !== undefined) {
    valor += DECENAS[t[j]];
    j++;
    usadas++;
    if (t[j] === 'y' && UNIDADES[t[j + 1]] !== undefined && UNIDADES[t[j + 1]] > 0 && UNIDADES[t[j + 1]] < 10) {
      valor += UNIDADES[t[j + 1]];
      usadas += 2;
    }
  } else if (UNIDADES[t[j]] !== undefined && (usadas === 0 || UNIDADES[t[j]] > 0)) {
    valor += UNIDADES[t[j]];
    usadas++;
  }
  return usadas ? { valor, usadas } : null;
}

// ---------------------------------------------------------------------------
// Palabras clave
// ---------------------------------------------------------------------------

const FALTA = new Set(['falta', 'faltan', 'faltante', 'faltantes', 'faltaron', 'faltaria', 'faltarian']);
const SOBRA = new Set(['sobra', 'sobran', 'sobrante', 'sobrantes', 'sobraron', 'sobraria', 'sobrarian']);
const SUMAR = new Set(['mas', 'otro', 'otros', 'otra', 'otras', 'suma', 'sumale', 'agrega', 'agregale', 'aumenta']);
const RESTAR = new Set(['menos', 'resta', 'restale', 'descuenta']);
const BORRAR = new Set(['borra', 'borrar', 'borrale', 'elimina', 'eliminar', 'quita', 'quitar', 'quitale', 'cancela', 'cancelar']);
const CORREGIR = new Set(['no', 'perdon', 'digo', 'mejor', 'corrijo', 'correccion', 'error', 'equivoque', 'perdona']);
const RELLENO = new Set([
  'y', 'e', 'o', 'de', 'del', 'la', 'el', 'los', 'las', 'con', 'son', 'es', 'a', 'al',
  'pon', 'ponle', 'ponme', 'pieza', 'piezas', 'pz', 'pzs', 'pza', 'pzas', 'pcs', 'llavero',
  'llaveros', 'placa', 'placas', 'tengo', 'hay', 'van', 'va', 'que', 'por', 'x', 'en',
  'total', 'luego', 'despues', 'tambien', 'ok', 'okey', 'bueno', 'este', 'esta', 'eh', 'mmm',
  'mm', 'em', 'ah', 'nombre', 'nombres', 'apellido', 'apellidos', 'igual', 'igualmente',
  'le', 'se', 'si', 'ya', 'ahora', 'tiene', 'son', 'serian', 'sería', 'seria', 'aqui', 'alli',
  'para', 'unos', 'unas', 'lista', 'cantidad', 'numero', 'siguiente', 'sigue', 'listo', 'va',
]);

/** Frases que Whisper "alucina" con silencio o ruido de fondo. */
const ALUCINACIONES = [
  /amara\.org/gi,
  /subt[ií]tulos?[^.]*?(amara\.org|comunidad)[^.]*\.?/gi,
  /subt[ií]tulos? (realizados|por)[^.]*\.?/gi,
  /gracias por ver( el video)?\.?/gi,
  /suscr[ií]bete[^.]*\.?/gi,
  /\[[^\]]*\]/g, // [Música], [Aplausos]
  /\([^)]*\)/g, // (risas)
  /♪/g,
];

export function limpiarTranscripcion(texto: string): string {
  let t = texto;
  for (const r of ALUCINACIONES) t = t.replace(r, ' ');
  // "Pablo Pablo Pablo Pablo" repetido por el modelo → se deja una vez
  t = t.replace(/\b(\p{L}+)(\s+\1\b){2,}/giu, '$1');
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Arregla errores típicos de lectura de fotos (OCR) dentro de palabras:
 * "Pab1o" → "Pablo", "R0sa" → "Rosa". Los números al inicio o final se respetan
 * porque son cantidades ("Pablo4" → "Pablo 4").
 */
export function limpiarOCR(texto: string): string {
  return texto
    .split('\n')
    .map((linea) =>
      linea.replace(/\p{L}[\p{L}015]*[015][\p{L}015]*\p{L}/gu, (w) =>
        w.replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's'),
      ),
    )
    .join('\n');
}

// ---------------------------------------------------------------------------
// Análisis principal
// ---------------------------------------------------------------------------

type Ficha =
  | { k: 'num'; valor: number }
  | { k: 'nombre'; nombre: string; enCatalogo: boolean; alternativas: string[] }
  | { k: 'tipo'; tipo: Tipo }
  | { k: 'sumar' }
  | { k: 'restar' }
  | { k: 'borrar' }
  | { k: 'corregir' }
  | { k: 'corte' }; // fin de frase (coma, punto, renglón)

/**
 * @param texto    Lo que se dictó o escribió.
 * @param catalogo Nombres conocidos (la lista de nombres + los ya usados).
 */
export function analizar(texto: string, catalogo: string[]): Detectado[] {
  return interpretar(tokenizar(texto, catalogo));
}

function prepararCatalogo(catalogo: string[]) {
  const vistos = new Set<string>();
  const cat: { nombre: string; norm: string; palabras: number }[] = [];
  for (const crudo of catalogo) {
    const nombre = crudo.trim();
    const norm = normalizar(nombre);
    if (!norm || vistos.has(norm)) continue;
    vistos.add(norm);
    cat.push({ nombre, norm, palabras: norm.split(' ').length });
  }
  return cat;
}

function tokenizar(texto: string, catalogo: string[]): Ficha[] {
  const limpio = limpiarTranscripcion(texto)
    .replace(/(\d)(\p{L})/gu, '$1 $2')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/\+\s*(\d)/g, ' mas $1')
    .replace(/[×*]\s*(\d)/g, ' $1');

  // Palabras originales (para conservar mayúsculas/acentos de nombres nuevos) y cortes.
  const palabras: { orig: string; norm: string }[] = [];
  const cortes = new Set<number>();
  for (const trozo of limpio.split(/(\s+|[,.;:\n!?¿¡]+)/)) {
    if (!trozo || /^\s+$/.test(trozo)) continue;
    if (/^[,.;:\n!?¿¡]+$/.test(trozo)) {
      cortes.add(palabras.length);
      continue;
    }
    for (const sub of trozo.replace(/[^\p{L}\p{N}'-]/gu, ' ').split(/\s+/)) {
      const n = normalizar(sub);
      if (n) for (const p of n.split(' ')) palabras.push({ orig: n.includes(' ') ? p : sub, norm: p });
    }
  }
  const t = palabras.map((p) => p.norm);

  const cat = prepararCatalogo(catalogo);
  const maxPalabras = Math.max(1, ...cat.map((c) => c.palabras));
  const exactos = new Map(cat.map((c) => [c.norm, c.nombre]));

  /** Busca el mejor nombre de la lista que empiece en la posición i. */
  const buscar = (i: number) => {
    let mejor: { nombre: string; usadas: number; score: number; alternativas: string[] } | null = null;
    for (let n = Math.min(maxPalabras + 1, t.length - i); n >= 1; n--) {
      const trozo = t.slice(i, i + n);
      if (trozo.some((p) => /^\d+$/.test(p))) continue;
      if ([...Array(n).keys()].some((k) => k > 0 && cortes.has(i + k))) continue; // no cruzar comas
      if (n > 1 && trozo.some((p) => FALTA.has(p) || SOBRA.has(p))) continue;
      const frase = trozo.join(' ');
      const variantes = [frase, ...(n === 1 ? singular(frase) : [])];
      const puntajes: { nombre: string; score: number }[] = [];
      for (const c of cat) {
        // Se permite una palabra de diferencia ("Juancarlos" ↔ "Juan Carlos").
        // y una palabra sola puede ser un nombre de varias pegado ("Delacruz").
        if (Math.abs(c.palabras - n) > 1 && n !== 1) continue;
        let s = 0;
        for (const v of variantes) s = Math.max(s, similitud(v, c.nombre) - (v === frase ? 0 : 0.03));
        if (c.palabras !== n) s -= 0.04;
        if (s < 0.9 && n === 1 && c.palabras > 2) continue;
        if (s >= umbral(c.nombre)) puntajes.push({ nombre: c.nombre, score: s });
      }
      if (!puntajes.length) continue;
      puntajes.sort((a, b) => b.score - a.score);
      const top = puntajes[0];
      if (!mejor || top.score > mejor.score + 0.001) {
        mejor = {
          nombre: top.nombre,
          usadas: n,
          score: top.score,
          alternativas:
            top.score >= 0.999
              ? []
              : puntajes.slice(1, 3).filter((p) => p.score >= top.score - 0.05).map((p) => p.nombre),
        };
      }
      if (mejor.score >= 0.97) break; // coincidencia larga y clara
    }
    return mejor;
  };

  const fichas: Ficha[] = [];
  let i = 0;
  while (i < t.length) {
    if (cortes.has(i) && fichas.length && fichas[fichas.length - 1].k !== 'corte') fichas.push({ k: 'corte' });
    const w = t[i];

    if (FALTA.has(w) || SOBRA.has(w)) {
      fichas.push({ k: 'tipo', tipo: FALTA.has(w) ? 'falta' : 'sobra' });
      i++;
      continue;
    }

    const mejor = buscar(i);
    const exacto = mejor && mejor.score >= 0.999;

    const num = leerNumero(t, i);
    if (num && !exacto) {
      fichas.push({ k: 'num', valor: num.valor });
      i += num.usadas;
      continue;
    }
    if (!exacto) {
      if (SUMAR.has(w)) { fichas.push({ k: 'sumar' }); i++; continue; }
      if (RESTAR.has(w)) { fichas.push({ k: 'restar' }); i++; continue; }
      if (BORRAR.has(w)) { fichas.push({ k: 'borrar' }); i++; continue; }
      if (CORREGIR.has(w)) { fichas.push({ k: 'corregir' }); i++; continue; }
      // Relleno ("de", "este"...) se ignora salvo que sea un nombre de la lista ("De la Cruz").
      if (RELLENO.has(w) && (!mejor || mejor.score < 0.97)) { i++; continue; }
    }

    if (mejor) {
      fichas.push({ k: 'nombre', nombre: mejor.nombre, enCatalogo: true, alternativas: mejor.alternativas });
      i += mejor.usadas;
      continue;
    }

    if (w.length < 2 || /^\d/.test(w)) { i++; continue; }

    // Palabra desconocida: nombre o apellido nuevo. Si en singular coincide con uno
    // ya dicho se usa ese ("Martínez" ... "Martínezes").
    const sing = singular(w).find((s) => exactos.has(s));
    fichas.push({
      k: 'nombre',
      nombre: sing ? exactos.get(sing)! : capitalizar(palabras[i].orig),
      enCatalogo: !!sing,
      alternativas: [],
    });
    i++;
  }
  return fichas;
}

function interpretar(fichas: Ficha[]): Detectado[] {
  // ¿Se dicta "nombre cantidad" o "cantidad nombre"? Se decide por la primera
  // pareja que aparece ("3 Pablo, 2 Juan" vs. "Pablo 3, Juan 2").
  let numeroPrimero = false;
  for (let k = 0; k < fichas.length; k++) {
    const f = fichas[k];
    if (f.k === 'nombre') break;
    if (f.k === 'num') {
      const sig = fichas.slice(k + 1).find((x) => x.k !== 'corte');
      numeroPrimero = sig?.k === 'nombre';
      break;
    }
  }

  const salida: Detectado[] = [];
  let tipo: Tipo | null = null;
  let op: Operacion = 'fijar';
  let corrigiendo = false;
  let pendiente = null as Detectado | null; // nombre que espera su número
  let numeroEnEspera: number | null = null; // en modo "cantidad nombre"

  const nuevo = (f: Extract<Ficha, { k: 'nombre' }>): Detectado => ({
    nombre: f.nombre,
    cantidad: null,
    op,
    tipo,
    enCatalogo: f.enCatalogo,
    alternativas: f.alternativas,
  });
  const cerrar = () => {
    if (pendiente) salida.push(pendiente);
    pendiente = null;
    op = 'fijar';
  };
  const ultimo = (): Detectado | null => pendiente ?? salida[salida.length - 1] ?? null;

  for (const f of fichas) {
    switch (f.k) {
      case 'corte':
        if (!numeroPrimero) cerrar();
        break;

      case 'tipo':
        cerrar();
        tipo = f.tipo; // aplica a lo que se diga después
        break;

      case 'sumar':
      case 'restar':
        if (pendiente) pendiente.op = f.k;
        else op = f.k;
        break;

      case 'borrar':
        cerrar();
        op = 'borrar';
        break;

      case 'corregir':
        corrigiendo = true;
        break;

      case 'num': {
        if (corrigiendo) {
          // "Pablo 3, no, 5" → el último nombre queda en 5.
          const u = ultimo();
          if (u) u.cantidad = f.valor;
          corrigiendo = false;
          break;
        }
        if (pendiente && pendiente.op !== 'borrar' && (pendiente.cantidad === null || pendiente.op !== 'fijar')) {
          if (pendiente.cantidad === null) {
            pendiente.cantidad = f.valor;
            if (!numeroPrimero) cerrar();
          }
          break;
        }
        // En modo "cantidad nombre" el número espera al siguiente nombre.
        // En modo "nombre cantidad" un número suelto se ignora.
        if (numeroPrimero) {
          cerrar();
          numeroEnEspera = f.valor;
        }
        break;
      }

      case 'nombre': {
        if (corrigiendo) {
          // "Francisco, no, Francesca" → se cambia el último nombre.
          corrigiendo = false;
          const u = ultimo();
          if (u && u === pendiente) {
            pendiente = { ...nuevo(f), cantidad: u.cantidad, op: u.op, tipo: u.tipo };
            break;
          }
          if (u) {
            salida.pop();
            pendiente = { ...nuevo(f), cantidad: u.cantidad, op: u.op, tipo: u.tipo };
            break;
          }
        }
        if (op === 'borrar') {
          cerrar();
          salida.push({ ...nuevo(f), op: 'borrar' });
          op = 'borrar'; // "borra Pablo y Juan"
          break;
        }
        cerrar();
        pendiente = nuevo(f);
        if (numeroEnEspera !== null) {
          pendiente.cantidad = numeroEnEspera;
          numeroEnEspera = null;
          cerrar();
        }
        break;
      }
    }
  }
  cerrar();

  // Un "otro"/"más" sin número suma 1; "menos" sin número resta 1.
  for (const d of salida) if ((d.op === 'sumar' || d.op === 'restar') && d.cantidad === null) d.cantidad = 1;
  return salida;
}

// ---------------------------------------------------------------------------

export function capitalizar(p: string): string {
  return p
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((s) => (s.length ? s[0].toLocaleUpperCase('es') + s.slice(1) : s))
    .join('');
}

/**
 * Convierte un texto pegado o leído de una foto en lista de nombres:
 * uno por renglón o separados por coma; quita viñetas, números y cantidades.
 */
export function leerLista(texto: string): string[] {
  const vistos = new Set<string>();
  const salida: string[] = [];
  for (const crudo of limpiarOCR(texto).split(/[\n,;]+/)) {
    const nombre = crudo
      .replace(/^\s*([-*•·>]|\d+\s*[.)-]|\d+\s+)\s*/, '') // viñetas y numeración
      .replace(/[\s:=x×-]*\d+\s*(pzs?|pzas?|piezas?)?\s*$/i, '') // cantidad al final
      .replace(/[^\p{L}\s'.-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const k = normalizar(nombre);
    if (!k || k.length < 2 || vistos.has(k)) continue;
    vistos.add(k);
    salida.push(nombre === nombre.toUpperCase() || nombre === nombre.toLowerCase() ? capitalizar(nombre) : nombre);
  }
  return salida;
}
