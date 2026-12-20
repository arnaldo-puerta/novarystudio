/**
 * Motor alterno: el reconocimiento de voz del propio teléfono, forzado a
 * funcionar SIN internet (requiresOnDeviceRecognition). Necesita que el
 * paquete de español sin conexión esté descargado en el teléfono.
 */
import { ExpoSpeechRecognitionModule as Voz } from 'expo-speech-recognition';
import type { EventosMotor, Motor } from './tipos';

export class MotorTelefono implements Motor {
  readonly nombre = 'telefono';
  private subs: { remove(): void }[] = [];
  private finales: string[] = [];
  private parcial = '';
  private fin: (() => void) | null = null;

  async preparar() {}

  static disponible() {
    try {
      return Voz.isRecognitionAvailable() && Voz.supportsOnDeviceRecognition();
    } catch {
      return false;
    }
  }

  /** Abre la descarga del español sin conexión (Android). */
  static descargarIdioma() {
    return Voz.androidTriggerOfflineModelDownload({ locale: 'es-MX' });
  }

  async iniciar(pistas: string[], ev: EventosMotor) {
    this.finales = [];
    this.parcial = '';
    const completo = () => [...this.finales, this.parcial].filter(Boolean).join(' ');
    this.subs.forEach((s) => s.remove());
    this.subs = [
      Voz.addListener('result', (e) => {
        const t = e.results[0]?.transcript?.trim() ?? '';
        if (e.isFinal) {
          if (t) this.finales.push(t);
          this.parcial = '';
          ev.texto(completo(), false);
        } else {
          this.parcial = t;
          ev.texto(completo(), false);
        }
      }),
      Voz.addListener('volumechange', (e) => ev.nivel(Math.max(0, Math.min(1, (e.value + 2) / 12)))),
      Voz.addListener('error', (e) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        ev.error(
          e.error === 'not-allowed'
            ? 'Falta dar permiso al micrófono.'
            : e.error === 'language-not-supported' || e.error === 'network' || e.error === 'service-not-allowed'
              ? 'El teléfono no tiene el español sin conexión. Descárgalo en Ajustes → Motor de voz, o usa el motor Whisper.'
              : `No se pudo escuchar (${e.error}).`,
        );
      }),
      Voz.addListener('end', () => {
        ev.nivel(0);
        ev.texto(completo(), true);
        ev.estado('inactivo');
        this.subs.forEach((s) => s.remove());
        this.subs = [];
        this.fin?.();
        this.fin = null;
      }),
    ];

    Voz.start({
      lang: 'es-MX',
      requiresOnDeviceRecognition: true, // nunca usa internet
      interimResults: true,
      continuous: true,
      addsPunctuation: false,
      contextualStrings: pistas.slice(0, 100),
      volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      androidIntentOptions: {
        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
        EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
      },
    });
    ev.estado('escuchando');
  }

  detener() {
    return new Promise<void>((resolve) => {
      if (!this.subs.length) return resolve();
      this.fin = resolve;
      Voz.stop();
    });
  }
}
