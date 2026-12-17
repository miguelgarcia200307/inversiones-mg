// Servidor local que simula GitHub Pages bajo un subdirectorio: http://localhost:5173/inversionesmg/
// Uso: node tools/serve.mjs [puerto] [subdirectorio]
// Sirve 404.html (con estado 404) para rutas inexistentes, igual que GitHub Pages.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUERTO = Number(process.argv[2] ?? 5173);
const BASE = `/${String(process.argv[3] ?? 'inversionesmg').replace(/^\/|\/$/g, '')}/`;
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
const OCULTOS = ['node_modules', '.git', 'supabase', 'tests', 'tools'];

async function enviar(res, ruta, estado = 200) {
  const cuerpo = await readFile(ruta);
  res.writeHead(estado, { 'Content-Type': TIPOS[extname(ruta)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(cuerpo);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/' || url.pathname === BASE.slice(0, -1)) { res.writeHead(302, { Location: BASE }); res.end(); return; }
    if (!url.pathname.startsWith(BASE)) { await enviar(res, join(RAIZ, '404.html'), 404); return; }
    const rel = decodeURIComponent(url.pathname.slice(BASE.length)) || 'index.html';
    const ruta = normalize(join(RAIZ, rel));
    if (!ruta.startsWith(RAIZ + sep) || OCULTOS.some((o) => rel.split('/')[0] === o)) { await enviar(res, join(RAIZ, '404.html'), 404); return; }
    const info = await stat(ruta).catch(() => null);
    if (info?.isDirectory()) { await enviar(res, join(ruta, 'index.html')); return; }
    if (!info) { await enviar(res, join(RAIZ, '404.html'), 404); return; }
    await enviar(res, ruta);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Error: ${e.message}`);
  }
}).listen(PUERTO, () => console.log(`Inversiones MG en http://localhost:${PUERTO}${BASE}`));
