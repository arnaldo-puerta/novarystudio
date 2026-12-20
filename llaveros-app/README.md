# Llaveros — conteo por voz

App para celular (React Native + Expo) para dictar los nombres de los llaveros y
llevar la cuenta de **cuántos faltan** y **cuántos sobran**, sin escribir a mano.

## Cómo se usa

1. **Lista** → pega los nombres y apellidos que manejas (uno por renglón o separados por coma).
   Sirve para que la app los escriba con la ortografía correcta aunque el micrófono
   escuche algo distinto ("Francesco" → Francisco, "Ramires" → Ramírez, "Bictor" → Víctor).
2. Elige **Faltan** o **Sobran** arriba.
3. Presiona **Dictar** y habla: *"Francisco 3, Pablo 4, Ramírez ocho"*. Presiona otra vez para terminar.
   - Los números pueden ir en cifra o en palabras ("treinta y dos").
   - Puedes cambiar de lista mientras hablas: *"faltan Juan 2, sobran Pablo 1"*.
   - Si solo dices los nombres, aparecen con el cuadro de cantidad vacío para llenarlo después.
   - Un nombre o apellido que no está en la lista se agrega igual.
4. Ajusta con **−** / **+** o tocando el número. Toca un nombre para moverlo a la otra lista o borrarlo.
5. **Enviar** comparte el resumen (WhatsApp, notas, etc.). **Nuevo** limpia el conteo (la lista de nombres se queda).

Si algo salió mal en un dictado, **DESHACER** en el aviso negro lo regresa.
Todo se guarda en el celular aunque cierres la app.

## Instalar en el celular

El dictado usa el reconocimiento de voz del propio teléfono (`expo-speech-recognition`),
que **no viene dentro de Expo Go**. Hay que generar la app una vez:

```bash
npm install
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview   # genera un APK para instalar directo
```

Para iPhone: `npx eas-cli@latest build -p ios --profile preview` (requiere cuenta de Apple Developer).

En Expo Go (`npx expo start`) la app abre, pero el botón Dictar manda a **Escribir**,
donde puedes usar el micrófono del teclado del celular y el texto se interpreta igual.

## Desarrollo

```bash
npm test          # pruebas del intérprete de nombres y números (src/parser.ts)
npx tsc --noEmit  # revisión de tipos
```

- `src/parser.ts` — convierte el texto dictado en nombres + cantidades.
- `src/voz.ts` — micrófono (español de México, escucha continua).
- `src/estado.ts` — guardado en el celular y cómo se aplican los cambios al conteo.
- `App.tsx` — la pantalla.
