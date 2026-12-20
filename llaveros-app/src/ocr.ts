/**
 * Leer texto de una foto (lista impresa o escrita a mano) con ML Kit de Google.
 * El modelo viene dentro de la app: funciona sin internet.
 */
import * as ImagePicker from 'expo-image-picker';

type Reconocedor = { recognize(uri: string): Promise<{ text: string; blocks: { lines: { text: string }[] }[] }> };

let reconocedor: Reconocedor | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  reconocedor = require('@react-native-ml-kit/text-recognition').default as Reconocedor;
} catch {
  reconocedor = null;
}

export const ocrDisponible = () => !!reconocedor;

/** Toma o elige una foto y devuelve el texto renglón por renglón (null si se canceló). */
export async function leerFoto(origen: 'camara' | 'galeria'): Promise<string | null> {
  if (!reconocedor) throw new Error('La lectura de fotos no está disponible en esta versión de la app.');
  if (origen === 'camara') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error('Falta dar permiso a la cámara.');
  }
  const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: true };
  const r =
    origen === 'camara' ? await ImagePicker.launchCameraAsync(opciones) : await ImagePicker.launchImageLibraryAsync(opciones);
  if (r.canceled || !r.assets?.[0]) return null;
  const res = await reconocedor.recognize(r.assets[0].uri);
  // Renglón por renglón respeta mejor las listas que el texto corrido.
  const lineas = res.blocks.flatMap((b) => b.lines.map((l) => l.text.trim())).filter(Boolean);
  return lineas.length ? lineas.join('\n') : res.text;
}
