/**
 * Motor de voz 100% sin internet: Whisper (whisper.cpp) corriendo dentro del
 * celular, con el modelo incluido en la app.
 *
 * - El micrófono entrega audio crudo (16 kHz, mono, 16 bits).
 * - El detector de voz corta en las pausas y cada tramo se transcribe mientras
 *   se sigue hablando. Si el celular va atrasado, los tramos se juntan y se
 *   procesan de una vez (así un celular lento no se queda trabado).
 * - Se le pasa a Whisper la lista de nombres como "pista" para que los escriba
 *   bien y use números en cifra ("Francisco 3, Pablo 4").
 */
import LiveAudioStream from '@fugood/react-native-audio-pcm-stream';
import { limpiarTranscripcion } from '../parser';
import { DetectorVoz, base64APcm, unir } from './vad';
import type { EventosMotor, Motor } from './tipos';

const FRECUENCIA = 16000;
const MAX_LOTE_MS = 25000; // Whisper trabaja en ventanas de 30 s

/** Lo que usamos de whisper.rn (se carga con require para no depender de sus tipos internos). */
interface WhisperContext {
  transcribeData(
    data: ArrayBuffer,
    options: {
      language?: string;
      prompt?: string;
      beamSize?: number;
      bestOf?: number;
      temperature?: number;
      maxThreads?: number;
    },
  ): { stop: () => Promise<void>; promise: Promise<{ result: string; isAborted: boolean }> };
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { initWhisper } = require('whisper.rn/index') as {
  initWhisper: (o: { filePath: number | string; useGpu?: boolean }) => Promise<WhisperContext>;
};

// El modelo lo descarga `npm run modelo` antes de compilar (ver README).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const MODELO = require('../../assets/modelos/whisper.bin');

let contexto: WhisperContext | null = null;
let cargando: Promise<WhisperContext> | null = null;

function cargarModelo() {
  if (contexto) return Promise.resolve(contexto);
  if (!cargando) {
    cargando = initWhisper({ filePath: MODELO, useGpu: true })
      .then((c: WhisperContext) => (contexto = c))
      .catch((e: unknown) => {
        cargando = null;
        throw e;
      });
  }
  return cargando;
}

/** Pista para Whisper: ejemplo del formato + nombres de la lista. */
export function armarPista(nombres: string[], textoPrevio: string): string {
  const ejemplo = 'Conteo de llaveros: Francisco 3, Pablo 4, Ramírez 8, faltan Juan 2, sobran Ana 1.';
  let lista = '';
  for (const n of nombres) {
    if (lista.length + n.length + 2 > 420) break;
    lista += (lista ? ', ' : '') + n;
  }
  const previo = textoPrevio.slice(-160);
  return [lista && `Nombres: ${lista}.`, ejemplo, previo].filter(Boolean).join(' ');
}

export class MotorWhisper implements Motor {
  readonly nombre = 'whisper';
  private ev: EventosMotor | null = null;
  private vad = new DetectorVoz({ frecuencia: FRECUENCIA });
  private espera: Int16Array[] = [];
  private textos: string[] = [];
  private trabajando: Promise<void> | null = null;
  private pistas: string[] = [];
  private activo = false;
  private ultimoNivel = 0;

  preparar() {
    return cargarModelo().then(() => undefined);
  }

  async iniciar(pistas: string[], ev: EventosMotor) {
    this.ev = ev;
    this.pistas = pistas;
    this.textos = [];
    this.espera = [];
    this.vad = new DetectorVoz({ frecuencia: FRECUENCIA });

    if (!contexto) {
      ev.estado('cargando');
      await cargarModelo();
    }

    LiveAudioStream.init({
      sampleRate: FRECUENCIA,
      channels: 1,
      bitsPerSample: 16,
      audioSource: 6, // VOICE_RECOGNITION: sin efectos que distorsionan la voz
      bufferSize: 4096,
      wavFile: '',
    });
    LiveAudioStream.on('data', (b64: string) => this.recibir(b64));
    LiveAudioStream.start();
    this.activo = true;
    ev.estado('escuchando');
  }

  private recibir(b64: string) {
    if (!this.activo) return;
    const { segmentos, nivel } = this.vad.push(base64APcm(b64));
    const ahora = Date.now();
    if (ahora - this.ultimoNivel > 80) {
      this.ultimoNivel = ahora;
      this.ev?.nivel(nivel);
    }
    for (const s of segmentos) this.encolar(s);
  }

  private encolar(seg: Int16Array) {
    this.espera.push(seg);
    if (!this.trabajando) this.trabajando = this.procesar().finally(() => (this.trabajando = null));
  }

  private async procesar() {
    while (this.espera.length && contexto) {
      const ctx: WhisperContext = contexto;
      // Juntar todo lo que esté esperando (hasta 25 s) en un solo lote.
      const lote: Int16Array[] = [];
      let muestras = 0;
      while (this.espera.length && (muestras + this.espera[0].length) / FRECUENCIA * 1000 <= MAX_LOTE_MS) {
        const s = this.espera.shift()!;
        lote.push(s);
        muestras += s.length;
      }
      if (!lote.length) lote.push(this.espera.shift()!);
      const audio = unir(lote, Math.round(FRECUENCIA * 0.25));

      this.ev?.estado(this.activo ? 'escuchando' : 'procesando');
      this.ev?.procesando(true);
      try {
        const { promise } = ctx.transcribeData(audio.buffer as ArrayBuffer, {
          language: 'es',
          prompt: armarPista(this.pistas, this.textos.join(' ')),
          beamSize: 5,
          bestOf: 5,
          temperature: 0,
          maxThreads: 4,
        });
        const r = await promise;
        const texto = limpiarTranscripcion(r.result ?? '');
        if (texto && /\p{L}|\d/u.test(texto)) {
          this.textos.push(texto);
          this.ev?.texto(this.textos.join(' '), false);
        }
      } catch (e) {
        this.ev?.error(`No se pudo procesar el audio (${String(e)})`);
      } finally {
        this.ev?.procesando(false);
      }
    }
  }

  async detener() {
    if (!this.activo) return;
    this.activo = false;
    try {
      await LiveAudioStream.stop();
    } catch {
      // ya estaba detenido
    }
    const resto = this.vad.flush();
    if (resto) this.encolar(resto);
    this.ev?.nivel(0);
    if (this.trabajando || this.espera.length) {
      this.ev?.estado('procesando');
      while (this.trabajando) await this.trabajando;
    }
    this.ev?.texto(this.textos.join(' '), true);
    this.ev?.estado('inactivo');
  }
}
