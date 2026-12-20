/**
 * Descarga el modelo de voz Whisper que va DENTRO de la app (por eso la app
 * funciona sin internet). Se corre solo una vez, antes de compilar:
 *
 *   npm run modelo                      → modelo recomendado (small, máxima precisión)
 *   MODELO=base-q8_0 npm run modelo     → más ligero y rápido, para celulares viejos
 *
 * En EAS Build se corre solo (script "eas-build-post-install").
 *
 * Modelos (https://huggingface.co/ggerganov/whisper.cpp):
 *   small-q5_1  ~190 MB  muy buena precisión en español        (recomendado)
 *   base-q8_0    ~80 MB  buena precisión, 2-3 veces más rápido
 *   base-q5_1    ~60 MB  el más ligero aceptable para español
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const modelo = process.env.MODELO || 'small-q5_1';
const destino = join(raiz, 'assets', 'modelos', 'whisper.bin');
const marca = join(raiz, 'assets', 'modelos', 'whisper.modelo.txt');
const url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${modelo}.bin`;

if (existsSync(destino) && existsSync(marca) && readFileSync(marca, 'utf8').trim() === modelo && statSync(destino).size > 20e6) {
  console.log(`Modelo ${modelo} ya descargado.`);
  process.exit(0);
}

mkdirSync(dirname(destino), { recursive: true });
console.log(`Descargando modelo de voz ${modelo}…\n${url}`);
const r = await fetch(url);
if (!r.ok || !r.body) {
  console.error(`No se pudo descargar (${r.status}).`);
  process.exit(1);
}
const total = Number(r.headers.get('content-length') || 0);
let bajado = 0;
let ultimo = 0;
const cuerpo = Readable.fromWeb(r.body);
cuerpo.on('data', (c) => {
  bajado += c.length;
  if (total && Date.now() - ultimo > 2000) {
    ultimo = Date.now();
    console.log(`  ${((bajado / total) * 100).toFixed(0)}% (${(bajado / 1e6).toFixed(0)} MB)`);
  }
});
await pipeline(cuerpo, createWriteStream(destino + '.tmp'));
if (statSync(destino + '.tmp').size < 20e6) {
  console.error('El archivo descargado es demasiado pequeño; algo salió mal.');
  process.exit(1);
}
renameSync(destino + '.tmp', destino);
writeFileSync(marca, modelo);
console.log(`Listo: ${destino}`);
