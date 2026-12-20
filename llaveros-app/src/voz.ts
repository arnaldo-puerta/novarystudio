import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Dictado por voz con expo-speech-recognition.
 *
 * El módulo nativo no viene en Expo Go: ahí `disponible` queda en false y la app
 * ofrece escribir (o usar el micrófono del teclado del celular).
 */

type Modulo = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

let modulo: Modulo | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  modulo = require('expo-speech-recognition').ExpoSpeechRecognitionModule as Modulo;
} catch {
  modulo = null;
}

export function useDictado(opciones: {
  /** Nombres para ayudar al reconocimiento (iOS / Android 13+). */
  pistas: string[];
  /** Se llama con el texto completo al terminar de escuchar. */
  alTerminar: (texto: string) => void;
}) {
  const [escuchando, setEscuchando] = useState(false);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const finales = useRef<string[]>([]);
  const parcial = useRef('');
  const alTerminar = useRef(opciones.alTerminar);
  alTerminar.current = opciones.alTerminar;

  const disponible = (() => {
    try {
      return !!modulo && modulo.isRecognitionAvailable();
    } catch {
      return false;
    }
  })();

  useEffect(() => {
    if (!modulo) return;
    const subs = [
      modulo.addListener('start', () => {
        finales.current = [];
        parcial.current = '';
        setTexto('');
        setError(null);
        setEscuchando(true);
      }),
      modulo.addListener('result', (e) => {
        const t = e.results[0]?.transcript ?? '';
        if (e.isFinal) {
          if (t.trim()) finales.current.push(t.trim());
          parcial.current = '';
        } else {
          parcial.current = t;
        }
        setTexto([...finales.current, parcial.current].filter(Boolean).join(' '));
      }),
      modulo.addListener('error', (e) => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        setError(
          e.error === 'not-allowed'
            ? 'Falta dar permiso al micrófono.'
            : e.error === 'network'
              ? 'Sin internet para reconocer la voz.'
              : 'No se pudo escuchar. Intenta de nuevo.',
        );
      }),
      modulo.addListener('end', () => {
        setEscuchando(false);
        const completo = [...finales.current, parcial.current].filter(Boolean).join(' ').trim();
        finales.current = [];
        parcial.current = '';
        if (completo) alTerminar.current(completo);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  const iniciar = useCallback(async () => {
    if (!modulo) return;
    const permiso = await modulo.requestPermissionsAsync();
    if (!permiso.granted) {
      setError('Falta dar permiso al micrófono.');
      return;
    }
    modulo.start({
      lang: 'es-MX',
      interimResults: true,
      continuous: true,
      addsPunctuation: false,
      contextualStrings: opciones.pistas.slice(0, 100),
      androidIntentOptions: {
        // Que no corte mientras uno busca el siguiente llavero.
        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
        EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 4000,
      },
    });
  }, [opciones.pistas]);

  const detener = useCallback(() => {
    modulo?.stop();
  }, []);

  return { disponible, escuchando, texto, error, iniciar, detener, limpiarError: () => setError(null) };
}
