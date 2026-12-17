// Plantillas de WhatsApp: lista y editor con vista previa en vivo (burbuja de WhatsApp),
// variables insertables, formato N/C/T, emojis, restaurar original y vista con datos de un cliente real.
import { h, vaciar, debounce } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja } from '../ui/sheet.js';
import { campo, vacio, botonNav } from '../ui/components.js';
import { confirmar } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { slugArchivo } from '../core/format.js';
import { VARIABLES, renderPlantilla, variablesMensaje, variablesUsadas, nombreCredito } from '../core/templates.js';
import * as store from '../services/store.js';
import { rpc, insertar, actualizar, eliminar, ejecutar } from '../services/api.js';
import { burbujaWA, urlPortal } from '../services/mensajes.js';
import { crearVista } from './_vista.js';

const EMOJIS = ['👋', '😊', '🙏', '🙌', '👍', '✅', '❌', '⚠️', '📌', '🔔', '📅', '🗓️', '⏰', '💰', '💵', '💳', '🏦', '📈', '📄', '🧾', '✨', '🎉', '🤝', '💚', '📞', '💬', '➡️', '🔸', '▫️', '☀️', '🌙', '⭐'];

// Datos de ejemplo para la vista previa cuando aún no hay clientes reales
function ejemplo(hoy) {
  const cr = { id: 0, consecutivo_cliente: 1, codigo: 'MG-0001', monto: 600000, valor_cuota: 150000, num_cuotas: 8, frecuencia: 'mensual', fecha_inicio: hoy, mora_activa: true, mora_tipo: 'fijo', mora_valor: 5000, mora_dias_gracia: 1, estado: 'activo', visibilidad: {} };
  const cuotas = Array.from({ length: 8 }, (_, i) => {
    const d = new Date(`${hoy}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + i - 2);
    return { id: i + 1, numero: i + 1, valor: 150000, pagado: i < 2 ? 150000 : 0, estado: i < 2 ? 'pagada' : 'pendiente', fecha_vencimiento: d.toISOString().slice(0, 10), mora_cobrada: 0, mora_condonada: 0 };
  });
  return { credito: cr, cliente: { nombre: 'Ana Pérez', telefono: '+573001234567', portal_token: 'ejemplo', portal_activo: true }, cuotas };
}

/** Abre el editor de una plantilla (o una nueva si no se pasa). */
export function abrirEditorPlantilla(pl = null) {
  const hoy = store.derivados().hoy;
  const nueva = !pl;
  const nombre = h('input.input', { type: 'text', maxlength: 60, placeholder: 'Ej.: Felicitación', value: pl?.nombre ?? '' });
  const emoji = h('input.input', { type: 'text', maxlength: 4, placeholder: '✨', value: pl?.emoji ?? '', 'aria-label': 'Emoji de la plantilla', style: { textAlign: 'center' } });
  const cuerpo = h('textarea.textarea', { rows: 10, maxlength: 4000, spellcheck: 'true', 'aria-label': 'Texto de la plantilla', style: { fontSize: '16px', lineHeight: '22px' } });
  cuerpo.value = pl?.cuerpo ?? '¡Hola {{primer_nombre}}! 👋\n\n';
  const preview = h('div.wa-preview', { 'aria-live': 'polite' });
  const aviso = h('div.field-hint');

  // ---------- Selector de cliente real para la vista previa ----------
  const { idx } = store.derivados();
  const opciones = store.datos().creditos
    .filter((c) => c.estado === 'activo')
    .map((c) => ({ c, cl: idx.clientes.get(c.cliente_id) }))
    .sort((a, b) => (a.cl?.nombre ?? '').localeCompare(b.cl?.nombre ?? '', 'es'));
  const selector = h('select.select', { 'aria-label': 'Ver con los datos de' },
    h('option', { value: '' }, 'Cliente de ejemplo'),
    opciones.map(({ c, cl }) => h('option', { value: String(c.id) }, `${cl?.nombre ?? 'Cliente'} · ${nombreCredito(c)}`)));
  if (opciones.length) selector.value = String(opciones[0].c.id);

  function contexto() {
    const id = Number(selector.value);
    if (id) {
      const credito = store.credito(id);
      const cliente = store.cliente(credito.cliente_id);
      const pago = store.pagosDe(id).find((p) => p.metodo !== 'renovacion');
      return { credito, cliente, cuotas: store.cuotasDe(id), pago: pago ?? { valor_total: credito.valor_cuota, fecha_pago: hoy } };
    }
    const e = ejemplo(hoy);
    return { ...e, pago: { valor_total: 150000, fecha_pago: hoy } };
  }
  const pintar = () => {
    const ctx = contexto();
    const vars = variablesMensaje({ ...ctx, ajustes: store.ajustes(), hoy, portalUrl: ctx.credito.id ? urlPortal(ctx.cliente) : 'https://…/portal.html#t=…', visibilidad: store.visibilidadDe(ctx.credito) });
    const texto = renderPlantilla(cuerpo.value, vars);
    vaciar(preview);
    preview.append(burbujaWA(texto || ' '));
    const desconocidas = variablesUsadas(cuerpo.value).filter((v) => !VARIABLES.some((x) => x.clave === v));
    aviso.textContent = desconocidas.length ? `Variables que no existen: ${desconocidas.map((d) => `{{${d}}}`).join(', ')}` : 'Si una variable queda vacía (por ejemplo, el saldo con el crédito pagado o apagado en las opciones), su línea se quita. Para que un título desaparezca junto con su dato, enciérralos así: {{#plan_pagos}} … {{/plan_pagos}}. Con {{^credito_pagado}} … {{/credito_pagado}} el texto sale solo si la variable está vacía.';
    aviso.classList.toggle('c-danger', desconocidas.length > 0);
  };
  cuerpo.addEventListener('input', debounce(pintar, 80));
  selector.addEventListener('change', pintar);

  // ---------- Inserción en el cursor ----------
  function insertarTexto(antes, despues = '') {
    const ini = cuerpo.selectionStart ?? cuerpo.value.length, fin = cuerpo.selectionEnd ?? ini;
    const sel = cuerpo.value.slice(ini, fin);
    cuerpo.setRangeText(antes + sel + despues, ini, fin, 'end');
    if (!sel && despues) { const p = ini + antes.length; cuerpo.setSelectionRange(p, p); }
    cuerpo.focus();
    vibrar('seleccion');
    pintar();
  }
  const fmt = (texto, clase, marca, etiqueta) => h('button', { type: 'button', class: clase, 'aria-label': etiqueta, title: etiqueta, onclick: () => insertarTexto(marca, marca) }, texto);
  const barraFmt = h('div.fmt-bar', { role: 'toolbar', 'aria-label': 'Formato de WhatsApp' },
    fmt('N', '', '*', 'Negrita'), fmt('C', 'i', '_', 'Cursiva'), fmt('T', 's', '~', 'Tachado'),
    h('button', { type: 'button', 'aria-label': 'Monoespaciado', title: 'Monoespaciado', style: { fontFamily: 'var(--font-mono)', fontSize: '13px' }, onclick: () => insertarTexto('```', '```') }, '</>'),
    h('button', { type: 'button', 'aria-label': 'Emojis', title: 'Emojis', 'aria-expanded': 'false', onclick: (e) => { emojis.hidden = !emojis.hidden; e.currentTarget.setAttribute('aria-expanded', String(!emojis.hidden)); } }, '😊'));
  const emojis = h('div.emoji-grid.mt-8', { hidden: true, role: 'group', 'aria-label': 'Emojis' }, EMOJIS.map((em) => h('button', { type: 'button', 'aria-label': `Insertar ${em}`, onclick: () => insertarTexto(em) }, em)));
  const variables = h('div.chips.scroll', { role: 'group', 'aria-label': 'Variables' },
    VARIABLES.map((v) => h('button.chip.small.var', { type: 'button', title: v.desc, 'aria-label': `Insertar ${v.desc}`, onclick: () => insertarTexto(`{{${v.clave}}}`) }, `{{${v.clave}}}`)));

  // ---------- Acciones ----------
  const guardar = h('button.btn.block', { type: 'button' }, icon('check'), nueva ? 'Crear plantilla' : 'Guardar');
  let guardado = false;
  const original = { nombre: pl?.nombre ?? '', cuerpo: cuerpo.value, emoji: pl?.emoji ?? '' };
  const sucio = () => nombre.value !== original.nombre || cuerpo.value !== original.cuerpo || emoji.value !== original.emoji;
  guardar.addEventListener('click', async () => {
    const n = nombre.value.trim(), c = cuerpo.value.trim();
    if (!n) { toast('Escribe un nombre', { tipo: 'aviso' }); nombre.focus(); return; }
    if (!c) { toast('El mensaje está vacío', { tipo: 'aviso' }); cuerpo.focus(); return; }
    const fila = { nombre: n, cuerpo: cuerpo.value.replace(/\s+$/, ''), emoji: emoji.value.trim() || null };
    try {
      const res = await ejecutar(guardar, async () => {
        if (!nueva) return (await actualizar('plantillas', { id: pl.id }, fila))[0];
        const base = slugArchivo(n).toLowerCase().replace(/-/g, '_').slice(0, 30) || 'plantilla';
        const clave = `p_${base}_${Math.random().toString(36).slice(2, 6)}`.replace(/[^a-z0-9_]/g, '');
        const orden = Math.max(100, ...store.datos().plantillas.map((p) => p.orden)) + 1;
        return insertar('plantillas', { ...fila, clave, orden, es_sistema: false });
      }, { exito: nueva ? 'Plantilla creada' : 'Plantilla guardada' });
      if (res) store.parchear('plantillas', res);
      guardado = true;
      hoja.cerrar(true);
    } catch { /* mostrado */ }
  });
  const extra = [];
  if (pl?.es_sistema) {
    const restaurar = h('button.btn.plain.block', { type: 'button' }, icon('deshacer'), 'Restaurar original');
    restaurar.addEventListener('click', async () => {
      const ok = await confirmar({ titulo: '¿Restaurar la plantilla original?', mensaje: 'Se reemplaza tu versión por la original de la app.', confirmar: 'Restaurar', destructivo: true });
      if (!ok) return;
      try {
        const res = await ejecutar(restaurar, () => rpc('restaurar_plantilla', { p_clave: pl.clave }), { exito: 'Plantilla restaurada' });
        if (res) { store.parchear('plantillas', res); nombre.value = res.nombre; cuerpo.value = res.cuerpo; emoji.value = res.emoji ?? ''; Object.assign(original, { nombre: res.nombre, cuerpo: res.cuerpo, emoji: res.emoji ?? '' }); pintar(); }
      } catch { /* mostrado */ }
    });
    extra.push(restaurar);
  } else if (pl) {
    const borrar = h('button.btn.tinted-danger.block', { type: 'button' }, icon('basura'), 'Eliminar plantilla');
    borrar.addEventListener('click', async () => {
      const ok = await confirmar({ titulo: `¿Eliminar "${pl.nombre}"?`, confirmar: 'Eliminar', destructivo: true });
      if (!ok) return;
      try {
        await ejecutar(borrar, () => eliminar('plantillas', { id: pl.id }), { exito: 'Plantilla eliminada' });
        store.quitar('plantillas', pl.id);
        guardado = true;
        hoja.cerrar(true);
      } catch { /* mostrado */ }
    });
    extra.push(borrar);
  }

  const hoja = abrirHoja({
    titulo: nueva ? 'Nueva plantilla' : pl.nombre, detente: 'completa', superficie: true,
    izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
    antesDeCerrar: async () => (guardado || !sucio() ? true : confirmar({ titulo: '¿Descartar los cambios?', confirmar: 'Descartar', destructivo: true })),
    contenido: h('div.stack',
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 76px', gap: '10px' } }, campo('Nombre', nombre), campo('Emoji', emoji)),
      h('div.field', h('span.field-label', 'Vista previa con los datos de'), selector),
      preview,
      h('div.field', h('label', { for: 'pl-cuerpo' }, 'Mensaje'), barraFmt, emojis, Object.assign(cuerpo, { id: 'pl-cuerpo' }), aviso),
      h('div.field', h('span.field-label', 'Variables (toca para insertar)'), variables),
      ...extra),
    pie: guardar,
  });
  pintar();
  return hoja;
}

/** Texto corto para la lista: sin formato de WhatsApp, sin líneas decorativas y con las variables legibles. */
function resumenCuerpo(cuerpo) {
  return cuerpo
    .replace(/\{\{\s*[#^/]\s*[a-z_]+\s*\}\}/g, '')
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, v) => `[${VARIABLES.find((x) => x.clave === v)?.desc ?? v}]`)
    .replace(/[*_~`]/g, '').replace(/[─—━-]{3,}/g, ' ')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/\s+/g, ' ').trim().slice(0, 90);
}

export default async function plantillas({ store: st, router }) {
  const v = crearVista({ titulo: 'Plantillas', router, derecha: [botonNav('mas', 'Nueva plantilla', () => abrirEditorPlantilla())] });
  function pintar() {
    vaciar(v.inner);
    const lista = st.datos().plantillas.slice().sort((a, b) => a.orden - b.orden || a.id - b.id);
    if (!lista.length) {
      v.inner.append(vacio({ ilus: 'notificaciones', titulo: 'Sin plantillas', texto: 'Crea tu primera plantilla de WhatsApp.', accion: { texto: 'Nueva plantilla', icono: 'mas', fn: () => abrirEditorPlantilla() } }));
      return;
    }
    const fila = (p) => h('button.list-item', { type: 'button', onclick: () => abrirEditorPlantilla(p) },
      p.emoji ? h('span.lead-icon', { style: { background: 'var(--surface-2)', fontSize: '19px' }, 'aria-hidden': 'true' }, p.emoji) : h('span.lead-icon', { style: { background: p.es_sistema ? 'var(--brand)' : 'var(--gold)' } }, icon('plantilla')),
      h('div.grow', h('div.title', p.nombre, p.es_sistema ? null : h('span.pill.gold', { style: { marginLeft: '8px', verticalAlign: '2px' } }, 'Propia')),
        h('div.sub', resumenCuerpo(p.cuerpo))),
      icon('chevron', 'chev'));
    const sistema = lista.filter((p) => p.es_sistema), propias = lista.filter((p) => !p.es_sistema);
    v.inner.append(h('div.list-header', 'De la app'), h('div.list', sistema.map(fila)),
      h('div.list-footer', 'Puedes editarlas y volver a la versión original cuando quieras.'));
    v.inner.append(h('div.list-header', 'Tus plantillas'), propias.length ? h('div.list', propias.map(fila)) : h('div.list-footer', 'Aún no has creado plantillas propias.'),
      h('button.btn.secondary.block.mt-16', { type: 'button', onclick: () => abrirEditorPlantilla() }, icon('mas'), 'Nueva plantilla'));
  }
  pintar();
  return { el: v.el, refrescar: pintar };
}
