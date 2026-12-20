export type EstadoVoz = 'inactivo' | 'cargando' | 'escuchando' | 'procesando';

export interface EventosMotor {
  /** Texto completo de esta grabación. `final` = ya terminó todo. */
  texto: (completo: string, final: boolean) => void;
  /** Nivel del micrófono, 0 a 1. */
  nivel: (n: number) => void;
  estado: (e: EstadoVoz) => void;
  procesando: (si: boolean) => void;
  error: (mensaje: string) => void;
}

export interface Motor {
  readonly nombre: string;
  preparar(): Promise<void>;
  iniciar(pistas: string[], ev: EventosMotor): Promise<void>;
  detener(): Promise<void>;
}
