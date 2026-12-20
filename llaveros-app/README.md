# Llaveros — conteo por voz, 100% sin internet

App para celular (React Native + Expo) para dictar los nombres de los llaveros y
llevar la cuenta de **cuántos faltan** y **cuántos sobran**, sin escribir a mano.

**Todo funciona sin internet.** La voz, la lectura de fotos y tus listas se
procesan y se guardan solo en el celular. En Android, la versión para instalar
se compila **sin permiso de internet**: el sistema no deja que la app se conecte
a nada.

## Cómo se usa

1. **Lista** → pon los nombres y apellidos que manejas, uno por renglón. Puedes
   **tomarle foto a tu hoja** (impresa o a mano) y la app los lee sola.
2. Elige **Faltan** o **Sobran** arriba.
3. Presiona **Dictar** y habla de corrido. El anillo rojo se mueve con tu voz
   (así sabes que te está oyendo). Los nombres van apareciendo mientras hablas.
   Presiona otra vez para terminar.
4. Ajusta con **−** / **+** o tocando el número. Toca un nombre para moverlo a la otra lista o borrarlo.
5. **Enviar** comparte el resumen (WhatsApp, notas, etc.).
   En **⚙︎ Ajustes** está “Empezar conteo nuevo” (la lista de nombres se queda).

### Qué entiende

| Dices | Resultado |
|---|---|
| “Francisco 3, Pablo 4, Ramírez ocho” | nombre y cantidad |
| “tres Franciscos, cuatro Pablos” | cantidad antes del nombre, plurales |
| “faltan Juan 2, sobran Pablo 1” | cambia de lista mientras hablas |
| “Pablo 3, no, perdón, 5” | corrige el último número |
| “Francisco, no, Francesca 2” | corrige el último nombre |
| “Pablo más 2”, “Juan otro”, “Ramírez menos 1” | suma o resta a lo que ya tenía |
| “borra a Mauricio” | lo quita del conteo |
| “treinta y dos”, “ciento veinte”, “media docena”, “un par”, “ninguno” | números en palabras |
| “Mauricio, Pablo, Juan” | solo nombres: quedan con la cantidad vacía para llenarla |

Y corrige lo que el micrófono escucha mal usando tu lista: “Francesco” → Francisco,
“Bictor” → Víctor, “Jimena” → Ximena, “Juancarlos” → Juan Carlos, “Ramires” → Ramírez.
Cuando un nombre se parece casi igual a dos de la lista, el renglón muestra
**“¿Seguro? También se parece a…”** para elegir con un toque.

Si algo salió mal en un dictado, **DESHACER** regresa todo ese dictado.

## Cómo funciona por dentro

- **Voz — Whisper** (whisper.cpp, vía `whisper.rn`): modelo de inteligencia
  artificial de reconocimiento de voz **incluido dentro de la app**. Un detector
  de voz corta el audio en cada pausa y lo va transcribiendo mientras se sigue
  hablando; si el celular va atrasado, junta los tramos para no trabarse. Recibe
  tu lista de nombres como pista para escribirlos bien. Se filtran las frases que
  Whisper “inventa” con ruido (“Subtítulos por…”, “[Música]”).
- **Voz — motor del teléfono** (opcional, en Ajustes): el reconocimiento del
  celular forzado a trabajar sin conexión (`requiresOnDeviceRecognition`).
  Necesita tener descargado el español sin conexión (hay un botón para eso).
- **Texto** (`src/parser.ts`): interpreta nombres, números y órdenes, con
  comparación por ortografía y por sonido en español de México.
- **Fotos** (ML Kit de Google, modelo incluido en la app): lee listas impresas
  o escritas a mano y corrige confusiones típicas (“Pab1o” → Pablo).

## Instalar en el celular

El modelo de voz se mete dentro de la app al compilarla. Necesitas una cuenta
gratuita de Expo (https://expo.dev):

```bash
npm install
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview   # APK para instalar directo
```

EAS descarga el modelo solo durante la compilación (script `eas-build-post-install`).
El APK final ya lo trae y no necesita internet nunca.

Para iPhone: `npx eas-cli@latest build -p ios --profile preview` (requiere cuenta de Apple Developer).

### Elegir el modelo de voz

| Modelo | Tamaño | Para qué |
|---|---|---|
| `small-q5_1` (predeterminado) | ~190 MB | máxima precisión en español |
| `base-q8_0` | ~80 MB | 2-3 veces más rápido; para celulares de gama baja |

Para usar el ligero, en `eas.json` agrega en el perfil `"env": { "MODELO": "base-q8_0" }`
(o localmente `MODELO=base-q8_0 npm run modelo`).

## Desarrollo

```bash
npm run modelo        # descarga el modelo de voz a assets/modelos/ (una vez)
npm test              # pruebas del intérprete y del detector de voz
npm run typecheck
npx eas-cli@latest build -p android --profile development   # app de desarrollo (esta sí usa internet para conectarse a tu computadora)
```

Expo Go no sirve para esta app: el motor de voz y la lectura de fotos son
módulos nativos.

- `src/parser.ts` — intérprete de nombres, números, correcciones y órdenes.
- `src/voz/whisper.ts` — motor Whisper (micrófono → detector de voz → transcripción).
- `src/voz/vad.ts` — detector de voz con piso de ruido adaptable.
- `src/voz/telefono.ts` — motor del teléfono sin conexión.
- `src/ocr.ts` — lectura de fotos.
- `src/estado.ts` — guardado en el celular y cómo se aplican los cambios.
- `App.tsx` — la pantalla.
