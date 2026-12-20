/**
 * Detector de voz por energía con piso de ruido adaptable.
 *
 * Recibe audio PCM de 16 bits y corta "segmentos" de habla cada vez que hay
 * una pausa. Así el modelo puede ir transcribiendo mientras se sigue hablando,
 * y no se le manda silencio ni ruido (que es lo que hace "alucinar" a Whisper).
 *
 * El piso de ruido se ajusta solo, así que funciona igual en un cuarto callado
 * que en un puesto con ruido de fondo.
 */

export interface OpcionesVad {
  frecuencia: number; // muestras por segundo
  pausaMs: number; // silencio que cierra un segmento
  minVozMs: number; // segmentos más cortos se descartan (golpes, tos)
  maxSegmentoMs: number; // se corta aunque no haya pausa
  prerollMs: number; // audio que se guarda antes de que empiece la voz
}

const DEFECTO: OpcionesVad = {
  frecuencia: 16000,
  pausaMs: 650,
  minVozMs: 220,
  maxSegmentoMs: 20000,
  prerollMs: 300,
};

const MARCO_MS = 20;

export class DetectorVoz {
  private o: OpcionesVad;
  private marco: number;
  private resto: Int16Array = new Int16Array(0);
  private preroll: Int16Array[] = [];
  private actual: Int16Array[] = [];
  private enVoz = false;
  private seguidosVoz = 0;
  private marcosSilencio = 0;
  private marcosVoz = 0;
  private piso: number | null = null;

  constructor(opciones: Partial<OpcionesVad> = {}) {
    this.o = { ...DEFECTO, ...opciones };
    this.marco = Math.round((this.o.frecuencia * MARCO_MS) / 1000);
  }

  /** Nivel de ruido de fondo estimado (0 a 1). */
  get ruido() {
    return this.piso ?? 0;
  }

  get hablando() {
    return this.enVoz;
  }

  /** Agrega audio. Devuelve los segmentos de voz que se cerraron y el nivel (0 a 1). */
  push(muestras: Int16Array): { segmentos: Int16Array[]; nivel: number } {
    const datos = new Int16Array(this.resto.length + muestras.length);
    datos.set(this.resto);
    datos.set(muestras, this.resto.length);

    const segmentos: Int16Array[] = [];
    let maxRms = 0;
    let p = 0;
    for (; p + this.marco <= datos.length; p += this.marco) {
      const m = datos.slice(p, p + this.marco);
      const rms = energia(m);
      maxRms = Math.max(maxRms, rms);
      const s = this.procesarMarco(m, rms);
      if (s) segmentos.push(s);
    }
    this.resto = datos.slice(p);
    return { segmentos, nivel: Math.min(1, Math.sqrt(maxRms / 0.2)) };
  }

  /** Cierra lo que se esté grabando (al presionar "Terminar"). */
  flush(): Int16Array | null {
    if (!this.enVoz) return null;
    return this.cerrar(true);
  }

  private procesarMarco(m: Int16Array, rms: number): Int16Array | null {
    // Piso de ruido: baja rápido, sube lento, y solo se ajusta fuera de la voz.
    if (this.piso === null) this.piso = Math.max(rms, 0.002);
    else if (!this.enVoz) {
      this.piso = rms < this.piso ? 0.9 * this.piso + 0.1 * rms : 0.995 * this.piso + 0.005 * rms;
      this.piso = Math.max(this.piso, 0.002);
    }
    const encender = Math.max(this.piso * 3.2, 0.012);
    const apagar = Math.max(this.piso * 2, 0.008);

    if (!this.enVoz) {
      this.preroll.push(m);
      const maxPre = Math.ceil(this.o.prerollMs / MARCO_MS);
      while (this.preroll.length > maxPre) this.preroll.shift();
      if (rms > encender) {
        this.seguidosVoz++;
        if (this.seguidosVoz >= 3) {
          this.enVoz = true;
          this.actual = [...this.preroll];
          this.preroll = [];
          this.marcosVoz = this.seguidosVoz;
          this.marcosSilencio = 0;
        }
      } else {
        this.seguidosVoz = 0;
      }
      return null;
    }

    this.actual.push(m);
    if (rms < apagar) this.marcosSilencio++;
    else {
      this.marcosSilencio = 0;
      this.marcosVoz++;
    }

    if (this.marcosSilencio * MARCO_MS >= this.o.pausaMs) return this.cerrar(false);
    if (this.actual.length * MARCO_MS >= this.o.maxSegmentoMs) {
      const s = this.cerrar(true);
      this.enVoz = true; // se sigue hablando
      return s;
    }
    return null;
  }

  private cerrar(forzado: boolean): Int16Array | null {
    // Quitar el silencio del final, dejando un poco de margen.
    const margen = Math.ceil(200 / MARCO_MS);
    const quitar = forzado ? 0 : Math.max(0, this.marcosSilencio - margen);
    const marcos = this.actual.slice(0, this.actual.length - quitar);
    const valido = this.marcosVoz * MARCO_MS >= this.o.minVozMs;

    this.enVoz = false;
    this.actual = [];
    this.seguidosVoz = 0;
    this.marcosSilencio = 0;
    this.marcosVoz = 0;
    if (!valido || !marcos.length) return null;
    return unir(marcos);
  }
}

export function energia(m: Int16Array): number {
  let suma = 0;
  for (let i = 0; i < m.length; i++) {
    const v = m[i] / 32768;
    suma += v * v;
  }
  return Math.sqrt(suma / Math.max(1, m.length));
}

export function unir(partes: Int16Array[], silencioEntre = 0): Int16Array {
  const total = partes.reduce((s, p) => s + p.length, 0) + silencioEntre * Math.max(0, partes.length - 1);
  const out = new Int16Array(total);
  let o = 0;
  partes.forEach((p, i) => {
    out.set(p, o);
    o += p.length + (i < partes.length - 1 ? silencioEntre : 0);
  });
  return out;
}

/** Decodifica base64 (lo que entrega el micrófono) a muestras de 16 bits. */
const TABLA = (() => {
  const t = new Uint8Array(128);
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < abc.length; i++) t[abc.charCodeAt(i)] = i;
  return t;
})();

export function base64APcm(b64: string): Int16Array {
  let largo = b64.length;
  while (largo > 0 && b64[largo - 1] === '=') largo--;
  const bytes = new Uint8Array(Math.floor((largo * 3) / 4));
  let j = 0;
  for (let i = 0; i < largo; i += 4) {
    const a = TABLA[b64.charCodeAt(i)];
    const b = TABLA[b64.charCodeAt(i + 1)];
    const c = i + 2 < largo ? TABLA[b64.charCodeAt(i + 2)] : 0;
    const d = i + 3 < largo ? TABLA[b64.charCodeAt(i + 3)] : 0;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (j < bytes.length) bytes[j++] = (n >> 16) & 255;
    if (j < bytes.length) bytes[j++] = (n >> 8) & 255;
    if (j < bytes.length) bytes[j++] = n & 255;
  }
  return new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2));
}
