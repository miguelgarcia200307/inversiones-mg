// Genera íconos PNG y splash screens de iOS desde assets/logo-mark.svg.
// Herramienta local de desarrollo (no se despliega). Requiere sharp:
//   npm i --no-save sharp && npm run icons
// o bien SHARP_DIR=/ruta/a/node_modules/sharp node tools/generar-iconos.mjs
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_DIR || 'sharp');
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const marca = readFileSync(path.join(raiz, 'assets/logo-mark.svg'), 'utf8');

const defs = marca.slice(marca.indexOf('<defs>'), marca.indexOf('</defs>') + 7);
const letras = marca.slice(marca.indexOf('<g transform="translate(-14 -6)">'), marca.lastIndexOf('</g>') + 4);
const BG = '#F5F3EE';

/** Ícono a sangre completa (sin esquinas transparentes): iOS y Android aplican su propia máscara. */
function iconoCompleto(escala = 1) {
  const t = (512 - 512 * escala) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs}
    <rect width="512" height="512" fill="url(#bg)"/><rect width="512" height="512" fill="url(#glow)"/>
    <g transform="translate(${t} ${t}) scale(${escala})">${letras}</g></svg>`;
}

function splash(w, h) {
  const lado = Math.round(Math.min(w, h) * 0.26);
  const x = Math.round((w - lado) / 2), y = Math.round(h * 0.42 - lado / 2);
  const fs = Math.round(lado * 0.2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect width="${w}" height="${h}" fill="${BG}"/>
    <svg x="${x}" y="${y}" width="${lado}" height="${lado}" viewBox="0 0 512 512">${marca.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')}</svg>
    <text x="${w / 2}" y="${y + lado + fs * 2}" text-anchor="middle" fill="#121417" font-family="Segoe UI, -apple-system, Helvetica, Arial, sans-serif" font-size="${fs}" font-weight="700">Inversiones MG</text>
  </svg>`;
}

async function png(svg, size, destino) {
  const buf = Buffer.from(svg);
  const img = Array.isArray(size) ? sharp(buf, { density: 300 }).resize(size[0], size[1]) : sharp(buf, { density: 300 }).resize(size, size);
  await img.png({ compressionLevel: 9 }).toFile(path.join(raiz, destino));
  console.log('✓', destino);
}

// Pantallas de iPhone actuales (vertical): ancho × alto en px, ancho/alto CSS y densidad
export const PANTALLAS = [
  [1320, 2868, 440, 956, 3], // 16/17 Pro Max
  [1206, 2622, 402, 874, 3], // 16/17 Pro, 17
  [1260, 2736, 420, 912, 3], // Air
  [1290, 2796, 430, 932, 3], // 14/15 Pro Max, 15/16 Plus
  [1179, 2556, 393, 852, 3], // 14/15 Pro, 15, 16
  [1284, 2778, 428, 926, 3], // 12/13 Pro Max, 14 Plus
  [1170, 2532, 390, 844, 3], // 12, 13, 14, 12/13 Pro
  [1080, 2340, 360, 780, 3], // 12/13 mini
  [1125, 2436, 375, 812, 3], // X, XS, 11 Pro
  [1242, 2688, 414, 896, 3], // XS Max, 11 Pro Max
  [828, 1792, 414, 896, 2],  // XR, 11
  [1242, 2208, 414, 736, 3], // 6/7/8 Plus
  [750, 1334, 375, 667, 2],  // SE 2.ª/3.ª gen, 8
];

mkdirSync(path.join(raiz, 'assets/icons'), { recursive: true });
mkdirSync(path.join(raiz, 'assets/splash'), { recursive: true });

await png(iconoCompleto(0.92), 180, 'assets/icons/apple-touch-icon-180.png');
await png(marca, 192, 'assets/icons/icon-192.png');
await png(marca, 512, 'assets/icons/icon-512.png');
await png(iconoCompleto(0.7), 512, 'assets/icons/maskable-512.png'); // contenido dentro de la zona segura (80 %)
await png(marca, 32, 'assets/icons/favicon-32.png');
await png(marca, 96, 'assets/icons/pdf-logo.png');

const links = [];
for (const [w, h, cw, ch, dpr] of PANTALLAS) {
  const nombre = `assets/splash/splash-${w}x${h}.png`;
  await png(splash(w, h), [w, h], nombre);
  links.push(`<link rel="apple-touch-startup-image" media="(device-width: ${cw}px) and (device-height: ${ch}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)" href="./${nombre}">`);
}
writeFileSync(path.join(raiz, 'assets/splash/links.html'), links.join('\n') + '\n');
console.log('Listo. Las etiquetas <link> están en assets/splash/links.html');
