import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EstadoVoz, Motor } from './tipos';

export type NombreMotor = 'whisper' | 'telefono';

/**
 * Los motores se cargan con require() para que la app no truene si algún
 * módulo nativo no está (por ejemplo en Expo Go).
 */
function crearMotor(nombre: NombreMotor): Motor | null {
  try {
    if (nombre === 'whisper') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return new (require('./whisper').MotorWhisper)();
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return new (require('./telefono').MotorTelefono)();
  } catch {
    return null;
  }
}

export function useDictado(opciones: {
  motor: NombreMotor;
  pistas: string[];
  /** Texto completo de la grabación actual; se llama varias veces mientras se habla. */
  alTexto: (texto: string, final: boolean) => void;
  alIniciar?: () => void;
}) {
  const [estado, setEstado] = useState<EstadoVoz>('inactivo');
  const [nivel, setNivel] = useState(0);
  const [texto, setTexto] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const motores = useRef<Partial<Record<NombreMotor, Motor | null>>>({});
  const cb = useRef(opciones);
  cb.current = opciones;

  const motor = useCallback((n: NombreMotor) => {
    if (!(n in motores.current)) motores.current[n] = crearMotor(n);
    return motores.current[n] ?? null;
  }, []);

  // Cargar el modelo al abrir la app para que el primer dictado sea inmediato.
  useEffect(() => {
    motor(opciones.motor)?.preparar().catch(() => {});
  }, [opciones.motor, motor]);

  const disponible = !!motor(opciones.motor);

  const iniciar = useCallback(async () => {
    const m = motor(cb.current.motor);
    if (!m) return;
    setError(null);
    setTexto('');
    try {
      const permiso = await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync();
      if (!permiso.granted) {
        setError('Falta dar permiso al micrófono.');
        return;
      }
      cb.current.alIniciar?.();
      await m.iniciar(cb.current.pistas, {
        texto: (t, final) => {
          setTexto(t);
          cb.current.alTexto(t, final);
        },
        nivel: setNivel,
        estado: setEstado,
        procesando: setProcesando,
        error: setError,
      });
    } catch (e) {
      setEstado('inactivo');
      setError(`No se pudo iniciar el micrófono (${String(e)}).`);
    }
  }, [motor]);

  const detener = useCallback(async () => {
    await motor(cb.current.motor)?.detener();
  }, [motor]);

  return {
    disponible,
    estado,
    escuchando: estado === 'escuchando',
    ocupado: estado !== 'inactivo',
    procesando,
    nivel,
    texto,
    error,
    iniciar,
    detener,
    limpiarError: () => setError(null),
  };
}
