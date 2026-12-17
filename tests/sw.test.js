// El Service Worker precachea una lista fija (SHELL). Si se agrega un archivo de la app y no se
// incluye ahí, la app falla sin conexión; si la lista nombra un archivo que no existe, la
// instalación del SW falla completa (cache.addAll es todo o nada). Esta prueba evita ambos casos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const sw = readFileSync(join(RAIZ, 'sw.js'), 'utf8');
const bloque = sw.match(/const SHELL = \[([\s\S]*?)\];/);
const SHELL = [...bloque[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

function archivos(dir) {
  return readdirSync(join(RAIZ, dir)).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(join(RAIZ, ruta)).isDirectory() ? archivos(ruta) : [ruta];
  });
}
const rel = (p) => `./${relative(RAIZ, join(RAIZ, p)).split(sep).join('/')}`;

test('SHELL no tiene rutas repetidas', () => {
  assert.equal(new Set(SHELL).size, SHELL.length);
});

test('cada archivo de SHELL existe', () => {
  for (const u of SHELL) {
    if (u === './') continue;
    assert.ok(existsSync(join(RAIZ, u)), `No existe ${u}`);
  }
});

test('todo el JS, CSS y HTML de la app está en SHELL', () => {
  const app = [...archivos('js'), ...archivos('css'), 'index.html', 'portal.html', 'config.js', 'manifest.webmanifest'].map(rel);
  const faltan = app.filter((f) => !SHELL.includes(f));
  assert.deepEqual(faltan, [], `Faltan en SHELL: ${faltan.join(', ')}`);
});

test('los íconos del manifiesto están en SHELL', () => {
  const manifest = JSON.parse(readFileSync(join(RAIZ, 'manifest.webmanifest'), 'utf8'));
  for (const i of manifest.icons) assert.ok(SHELL.includes(rel(i.src)), `Falta ${i.src}`);
});

test('las librerías del CDN tienen versión exacta', () => {
  for (const u of [...sw.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/([^'"]+)/g)].map((m) => m[1])) {
    assert.match(u, /@\d+\.\d+\.\d+\//, `Versión no fijada: ${u}`);
  }
});
