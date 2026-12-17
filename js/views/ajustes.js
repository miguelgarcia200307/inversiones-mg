// Ajustes: negocio, capital, valores por defecto, tasa de referencia, notificaciones,
// visibilidad del plan, respaldos, cuenta, acerca de y cierre de sesión.
import { h, vaciar, conCarga } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { abrirHoja, hojaInfo } from '../ui/sheet.js';
import { campo, filaCampo, filaInterruptor, inputDinero, inputTelefono, chips, segmentado, stepper } from '../ui/components.js';
import { confirmar, alerta } from '../ui/dialog.js';
import { toast } from '../ui/toast.js';
import { vibrar } from '../ui/haptics.js';
import { cop, decimal, parseDecimal, normalizarTelefono, fechaHora, plural } from '../core/format.js';
import { supabase } from '../supabase.js';
import { APP_VERSION, LOGIN_DOMAIN } from '../../config.js';
import { urlApp } from './login.js';
import { actualizar, traducir } from '../services/api.js';
import { crearVista, seccion } from './_vista.js';
import { OPCIONES_VIS, VISIBILIDAD_DEFECTO } from '../core/templates.js';

/** Hoja para cambiar la contraseña (también tras abrir el enlace de recuperación). */
export function abrirCambioClave({ recuperacion = false } = {}) {
  const nueva = h('input.input', { type: 'password', autocomplete: 'new-password', minlength: 8, placeholder: 'Mínimo 8 caracteres', enterkeyhint: 'next' });
  const repetir = h('input.input', { type: 'password', autocomplete: 'new-password', minlength: 8, placeholder: 'Escríbela de nuevo', enterkeyhint: 'done' });
  const fN = campo('Nueva contraseña', nueva), fR = campo('Confirmar contraseña', repetir);
  const guardar = h('button.btn.block', { type: 'button' }, icon('candado'), 'Cambiar contraseña');
  guardar.addEventListener('click', async () => {
    fN.setError(null); fR.setError(null);
    if (nueva.value.length < 8) { fN.setError('Usa al menos 8 caracteres.'); vibrar('error'); return; }
    if (nueva.value !== repetir.value) { fR.setError('Las contraseñas no coinciden.'); vibrar('error'); return; }
    try {
      await conCarga(guardar, async () => {
        const { error } = await supabase.auth.updateUser({ password: nueva.value });
        if (error) throw traducir(error);
      });
      vibrar('exito');
      toast('Contraseña actualizada');
      hoja.cerrar(true);
      if (recuperacion) history.replaceState(null, '', `${location.pathname}#/inicio`);
    } catch (e) {
      vibrar('error');
      fN.setError(/same|different/i.test(e.original?.message ?? '') ? 'La nueva contraseña debe ser distinta de la actual.' : e.message);
    }
  });
  const hoja = abrirHoja({
    titulo: recuperacion ? 'Crea una contraseña nueva' : 'Cambiar contraseña', detente: 'completa',
    izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
    contenido: h('form.form', { onsubmit: (e) => { e.preventDefault(); guardar.click(); }, novalidate: true },
      recuperacion ? h('div.callout', icon('candado'), h('div', 'Abriste el enlace de recuperación. Escribe tu nueva contraseña.')) : null,
      fN, fR),
    pie: guardar,
  });
  setTimeout(() => nueva.focus(), 400);
  return hoja;
}

/**
 * Correo real para recuperar la contraseña. La cuenta puede entrar con un usuario (correo interno
 * @inversionesmg.local, que no recibe correos); aquí se cambia por un correo real con confirmación.
 */
export function abrirCorreoRecuperacion(usuario) {
  const actual = String(usuario?.email ?? '');
  const interno = actual.endsWith(`@${LOGIN_DOMAIN}`);
  const correo = h('input.input', { type: 'email', inputmode: 'email', autocomplete: 'email', autocapitalize: 'off', spellcheck: 'false', placeholder: 'tucorreo@ejemplo.com', enterkeyhint: 'send', value: interno ? '' : actual });
  const fC = campo('Correo', correo, { ayuda: 'Te llegará un enlace para confirmarlo. El cambio se aplica al tocarlo.' });
  const enviar = h('button.btn.block', { type: 'button' }, icon('enviar'), 'Enviar enlace de confirmación');
  enviar.addEventListener('click', async () => {
    fC.setError(null);
    const v = correo.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { fC.setError('Escribe un correo válido.'); vibrar('error'); return; }
    if (v.endsWith(`@${LOGIN_DOMAIN}`)) { fC.setError('Usa un correo real, que puedas abrir.'); vibrar('error'); return; }
    if (v === actual) { fC.setError('Ese ya es el correo de tu cuenta.'); vibrar('error'); return; }
    try {
      await conCarga(enviar, async () => {
        const { error } = await supabase.auth.updateUser({ email: v }, { emailRedirectTo: urlApp() });
        if (error) throw traducir(error);
      });
      vibrar('exito');
      toast('Revisa tu correo', { detalle: `Abre el enlace que enviamos a ${v} para confirmarlo.`, ms: 8000 });
      hoja.cerrar(true);
    } catch (e) {
      vibrar('error');
      fC.setError(e.message);
    }
  });
  const hoja = abrirHoja({
    titulo: 'Correo de recuperación', detente: 'completa',
    izquierda: { texto: 'Cancelar', fn: () => hoja.cerrar() },
    contenido: h('form.form', { onsubmit: (e) => { e.preventDefault(); enviar.click(); }, novalidate: true },
      h('div.callout', icon('info'), h('div', interno
        ? 'Hoy entras con tu usuario, que no tiene un correo real. Agrega uno para poder recuperar la contraseña con "Olvidé mi contraseña". Después de confirmarlo, entrarás con ese correo y tu misma contraseña.'
        : `Tu correo actual es ${actual}. Si lo cambias, entrarás con el nuevo después de confirmarlo.`)),
      usuario?.new_email ? h('div.callout.warning', icon('reloj'), h('div', `Pendiente de confirmar: ${usuario.new_email}. Abre el enlace que te enviamos.`)) : null,
      fC),
    pie: enviar,
  });
  setTimeout(() => correo.focus(), 400);
  return hoja;
}

export default async function ajustes({ store, router }) {
  const v = crearVista({ titulo: 'Ajustes', router });
  const usuario = store.usuario();

  async function guardar(cambios, { silencioso = false } = {}) {
    if (!navigator.onLine) { toast('Sin conexión', { tipo: 'aviso', detalle: 'Los ajustes se guardan cuando vuelva internet.' }); return false; }
    try {
      const filas = await actualizar('ajustes', { user_id: usuario.id }, cambios);
      store.parchear('ajustes', filas?.[0] ?? cambios);
      if (!silencioso) toast('Guardado', { ms: 1400 });
      return true;
    } catch (e) { vibrar('error'); toast(traducir(e).message, { tipo: 'error' }); return false; }
  }
  const info = (t, ...p) => h('button.info-btn', { type: 'button', 'aria-label': `Qué es ${t}`, onclick: () => hojaInfo(t, ...p) }, icon('info'));

  let estadoPush = 'inactivo';
  async function cargarEstadoPush() {
    const push = await import('../services/push.js');
    try { estadoPush = await push.estado(); } catch { estadoPush = 'no-soportado'; }
    if (estadoPush === 'activo') push.sincronizar();
  }

  function pintar() {
    const aj = store.ajustes();
    const scroll = v.el.scrollTop;
    vaciar(v.inner);

    // ---------- Perfil ----------
    const correoPerfil = String(usuario?.email ?? '');
    const usuarioPerfil = correoPerfil.endsWith(`@${LOGIN_DOMAIN}`) ? correoPerfil.slice(0, -(LOGIN_DOMAIN.length + 1)) : correoPerfil;
    v.inner.append(h('div.profile-card.mt-8',
      h('img.p-mark', { src: './assets/logo-mark.svg', alt: '', width: 56, height: 56 }),
      h('div.grow', h('div.t1', aj.nombre_negocio || 'Inversiones MG'), h('div.t2', usuarioPerfil ? `Sesión: ${usuarioPerfil}` : 'Tu negocio'))));

    // ---------- Negocio ----------
    const nombre = h('input.input', { type: 'text', maxlength: 80, value: aj.nombre_negocio ?? '', autocomplete: 'organization', enterkeyhint: 'done', placeholder: 'Nombre' });
    nombre.addEventListener('change', () => {
      const n = nombre.value.trim();
      if (!n) { nombre.value = aj.nombre_negocio; toast('El nombre no puede quedar vacío', { tipo: 'aviso' }); return; }
      guardar({ nombre_negocio: n });
    });
    const tel = inputTelefono({ valor: aj.telefono_negocio ?? '' });
    const fTel = filaCampo('WhatsApp', tel);
    tel.addEventListener('change', () => {
      if (!tel.value.trim()) { guardar({ telefono_negocio: null }); fTel.setError(null); return; }
      const n = normalizarTelefono(tel.value);
      if (!n) { fTel.setError('Escribe un número colombiano válido.'); return; }
      fTel.setError(null);
      guardar({ telefono_negocio: n });
    });
    v.inner.append(seccion('Negocio', h('div.list', filaCampo('Nombre', nombre), fTel),
      { pie: 'El WhatsApp aparece en los mensajes, el PDF y el botón del portal.' }));

    // ---------- Capital ----------
    const objetivo = inputDinero({ valor: aj.capital_objetivo, placeholder: 'Sin objetivo', etiqueta: 'Capital objetivo' });
    objetivo.addEventListener('change', () => guardar({ capital_objetivo: objetivo.getValor() }));
    const reinv = filaInterruptor('Reinvertir ganancias', 'Las ganancias cobradas cuentan como disponibles para prestar', !!aj.reinvertir_ganancias, async (val) => {
      if (!(await guardar({ reinvertir_ganancias: val }))) reinv.input.checked = !val;
    });
    v.inner.append(seccion('Capital', h('div.list', filaCampo('Meta de patrimonio', objetivo), reinv),
      { pie: 'Verás el avance hacia tu meta en la pestaña Capital.' }));

    // ---------- Créditos por defecto ----------
    const redondeo = chips([100, 500, 1000, 5000, 10000].map((n) => ({ id: String(n), texto: cop(n) })), String(aj.redondeo_cuota), (val) => guardar({ redondeo_cuota: Number(val) }), { scroll: true, pequenos: true, etiqueta: 'Redondeo de la cuota' });
    const moraZona = h('div.list');
    const pintarMora = () => {
      const a = store.ajustes();
      vaciar(moraZona);
      const act = filaInterruptor('Cobrar mora', 'Se propone al crear cada crédito', !!a.mora_activa_def, async (val) => { if (await guardar({ mora_activa_def: val }, { silencioso: true })) pintarMora(); else act.input.checked = !val; });
      moraZona.append(act);
      if (!a.mora_activa_def) return;
      const valor = a.mora_tipo_def === 'fijo'
        ? inputDinero({ valor: a.mora_valor_def, etiqueta: 'Pesos por día' })
        : Object.assign(h('input.input.num', { type: 'text', inputmode: 'decimal', placeholder: '0' }), { value: decimal(Number(a.mora_valor_def), 4).replace(/\./g, '') });
      valor.addEventListener('change', () => {
        const n = a.mora_tipo_def === 'fijo' ? valor.getValor() : parseDecimal(valor.value);
        if (!(n > 0)) { toast('Escribe un valor mayor que cero', { tipo: 'aviso' }); return; }
        guardar({ mora_valor_def: Math.min(n, a.mora_tipo_def === 'fijo' ? 1e12 : 100) });
      });
      const tope = inputDinero({ valor: a.mora_tope_def ?? 0, placeholder: 'Sin tope', etiqueta: 'Tope por cuota' });
      tope.addEventListener('change', () => guardar({ mora_tope_def: tope.getValor() || null }));
      moraZona.append(
        filaCampo('Tipo', segmentado([{ id: 'fijo', texto: '$ / día' }, { id: 'porcentaje', texto: '% / día' }], a.mora_tipo_def, async (t) => {
          if (await guardar({ mora_tipo_def: t, mora_valor_def: t === 'fijo' ? 5000 : 1 }, { silencioso: true })) pintarMora();
        }, { etiqueta: 'Tipo de mora' })),
        a.mora_tipo_def === 'fijo' ? filaCampo('Por día de atraso', valor) : filaCampo('% diario', valor, { sufijo: '%' }),
        filaCampo('Días de gracia', stepper({ valor: a.mora_dias_gracia_def, min: 0, max: 365, etiqueta: 'Días de gracia', onChange: debounceGuardar('mora_dias_gracia_def') })),
        filaCampo('Tope por cuota', tope));
    };
    pintarMora();
    v.inner.append(seccion('Créditos nuevos', h('div.stack',
      h('div.list', h('div.field-row.col', h('span.fr-label', 'Redondeo de la cuota'), redondeo,
        h('div.t-footnote.ink-3', { style: { marginTop: '-2px' } }, 'Se usa cuando defines el crédito por tasa.'))),
      moraZona), { pie: 'Estos valores se proponen al crear un crédito; en cada crédito puedes cambiarlos.' }));

    // ---------- Tasa de referencia ----------
    const ref = h('input.input.num', { type: 'text', inputmode: 'decimal', value: decimal(Number(aj.tasa_referencia_ea), 4).replace(/\./g, ''), placeholder: '0' });
    ref.addEventListener('change', () => {
      const n = parseDecimal(ref.value);
      if (!(n >= 0 && n <= 1000)) { toast('Escribe una tasa entre 0 y 1000 %', { tipo: 'aviso' }); return; }
      guardar({ tasa_referencia_ea: n });
    });
    v.inner.append(seccion('Tasa de referencia', h('div.list', filaCampo('Tasa EA', ref, { sufijo: '%' })),
      { pie: 'Rentabilidad de una inversión alternativa (por ejemplo, un CDT) para mostrarte cuánto más rinde cada crédito. Tus clientes nunca la ven.' }));

    // ---------- Notificaciones ----------
    v.inner.append(seccionNotificaciones(aj));

    // ---------- Visibilidad ----------
    const vis = { ...VISIBILIDAD_DEFECTO, ...aj.visibilidad_def };
    v.inner.append(seccion('Mensajes y plan: qué ve el cliente', h('div.list', OPCIONES_VIS.map(({ clave: k, texto: t, sub: sub0, pdf }) => {
      const sub = [sub0, !pdf ? 'Solo en mensajes' : null].filter(Boolean).join(' · ') || undefined;
      const fila = filaInterruptor(t, sub, !!vis[k], async (val) => {
        vis[k] = val;
        if (!(await guardar({ visibilidad_def: { ...vis } }, { silencioso: true }))) { vis[k] = !val; fila.input.checked = !val; }
      });
      return fila;
    })), { pie: 'Valores por defecto para los mensajes de WhatsApp, el PDF y el portal. Cada crédito puede cambiarlos al enviar un mensaje; lo que elijas se recuerda para ese crédito.' }));

    // ---------- Respaldo ----------
    v.inner.append(seccionRespaldo());

    // ---------- Plantillas ----------
    v.inner.append(seccion('Mensajes', h('div.list', h('button.list-item', { type: 'button', onclick: () => router.navegar('#/plantillas') },
      h('span.lead-icon', { style: { background: '#15803D' } }, icon('whatsapp')), h('div.grow', h('div.title', 'Plantillas de WhatsApp'), h('div.sub', 'Edita los mensajes y crea los tuyos')), icon('chevron', 'chev')))));

    // ---------- Cuenta ----------
    const correoCuenta = String(usuario?.email ?? '');
    const usuarioInterno = correoCuenta.endsWith(`@${LOGIN_DOMAIN}`);
    const usuarioTxt = usuarioInterno ? correoCuenta.slice(0, -(LOGIN_DOMAIN.length + 1)) : correoCuenta;
    const salir = h('button.btn.tinted-danger.block', { type: 'button' }, icon('salir'), 'Cerrar sesión');
    salir.addEventListener('click', async () => {
      const ok = await confirmar({ titulo: '¿Cerrar sesión?', mensaje: 'Se borran los datos guardados en este dispositivo y dejarás de recibir notificaciones aquí.', confirmar: 'Cerrar sesión', destructivo: true });
      if (!ok) return;
      await conCarga(salir, async () => {
        try { (await import('../services/push.js')).desactivar(); } catch { /* sin push */ }
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) toast(traducir(error).message, { tipo: 'error' });
      });
    });
    v.inner.append(seccion('Cuenta', h('div.stack',
      h('div.list',
        h('div.kv', h('span.k', usuarioInterno ? 'Usuario' : 'Correo'), h('span.v.ink-2', usuarioTxt)),
        h('button.list-item', { type: 'button', onclick: () => (navigator.onLine ? abrirCorreoRecuperacion(usuario) : toast('Sin conexión', { tipo: 'aviso' })) },
          h('span.lead-icon', { style: { background: 'var(--info)' } }, icon('enviar')),
          h('div.grow', h('div.title', 'Correo de recuperación'), h('div.sub', usuario?.new_email ? `Pendiente de confirmar: ${usuario.new_email}` : usuarioInterno ? 'Sin correo: agrega uno para recuperar la contraseña' : correoCuenta)),
          icon('chevron', 'chev')),
        h('button.list-item', { type: 'button', onclick: () => (navigator.onLine ? abrirCambioClave() : toast('Sin conexión', { tipo: 'aviso' })) },
          h('span.lead-icon', { style: { background: 'var(--ink-2)' } }, icon('candado')), h('div.grow', h('div.title', 'Cambiar contraseña')), icon('chevron', 'chev'))),
      salir)));

    // ---------- Acerca de ----------
    const i = store.info();
    v.inner.append(seccion('Acerca de', h('div.list',
      h('div.kv', h('span.k', 'Versión'), h('span.v', APP_VERSION)),
      h('div.kv', h('span.k', 'Datos actualizados'), h('span.v', i.cargadoAt ? fechaHora(i.cargadoAt) : '—')),
      h('button.list-item', { type: 'button', onclick: async () => (await import('../app.js')).guiaInstalacion() },
        h('span.lead-icon', { style: { background: 'var(--info)' } }, icon('agregarInicio')), h('div.grow', h('div.title', 'Instalar en el iPhone')), icon('chevron', 'chev'))),
    { pie: 'Inversiones MG · Tus datos están protegidos con seguridad a nivel de fila en Supabase. Ni las tasas ni las ganancias se muestran nunca a tus clientes.' }));

    requestAnimationFrame(() => { v.el.scrollTop = scroll; });
  }

  const temporizadores = {};
  function debounceGuardar(campoNombre) {
    return (valor) => {
      clearTimeout(temporizadores[campoNombre]);
      temporizadores[campoNombre] = setTimeout(() => guardar({ [campoNombre]: valor }), 500);
    };
  }

  function seccionNotificaciones(aj) {
    const cont = h('div.stack');
    const estadoTxt = {
      activo: ['Activadas en este dispositivo', 'c-success'],
      inactivo: ['Desactivadas en este dispositivo', 'ink-2'],
      denegado: ['Bloqueadas: actívalas en Ajustes del iPhone → Notificaciones → Inversiones MG', 'c-danger'],
      'no-soportado': ['Este navegador no admite notificaciones push', 'ink-2'],
      instalar: ['Primero instala la app en tu pantalla de inicio', 'c-warning'],
    }[estadoPush];
    const activar = h('button.btn.block', { type: 'button' }, icon('campana'), 'Activar notificaciones');
    activar.addEventListener('click', async () => {
      if (estadoPush === 'instalar') { (await import('../app.js')).guiaInstalacion(); return; }
      try {
        await conCarga(activar, async () => { await (await import('../services/push.js')).activar(); });
        estadoPush = 'activo'; vibrar('exito'); toast('Notificaciones activadas'); pintar();
      } catch (e) { vibrar('error'); alerta('No se pudieron activar', e.message); }
    });
    const prueba = h('button.btn.secondary', { type: 'button' }, icon('enviar'), 'Probar');
    prueba.addEventListener('click', async () => {
      try {
        const r = await conCarga(prueba, async () => (await import('../services/push.js')).probar());
        vibrar('exito');
        toast('Notificación enviada', { detalle: `Llegará en unos segundos a ${r?.enviados ?? 1} ${r?.enviados === 1 ? 'dispositivo' : 'dispositivos'}.` });
        store.recargar(['notificaciones']).catch(() => {});
      } catch (e) { vibrar('error'); toast(e.message, { tipo: 'error' }); }
    });
    const desactivar = h('button.btn.secondary', { type: 'button' }, 'Desactivar');
    desactivar.addEventListener('click', async () => {
      try {
        await conCarga(desactivar, async () => (await import('../services/push.js')).desactivar());
        estadoPush = 'inactivo'; toast('Notificaciones desactivadas'); pintar();
      } catch (e) { toast(traducir(e).message, { tipo: 'error' }); }
    });
    const tonoEstado = { activo: 'var(--success)', denegado: 'var(--danger)', instalar: 'var(--warning)' }[estadoPush] ?? 'var(--ink-3)';
    cont.append(h('div.list', h('div.list-item.with-icon',
      h('span.lead-icon', { style: { background: tonoEstado } }, icon('campana')),
      h('div.grow', h('div.title', 'Este dispositivo'), h('div.sub.wrap', { class: estadoTxt[1], style: { whiteSpace: 'normal' } }, estadoTxt[0])))));
    if (estadoPush === 'activo') cont.append(h('div.btn-row', prueba, desactivar));
    else if (estadoPush !== 'no-soportado' && estadoPush !== 'denegado') cont.append(activar);

    const tipo = (k, t, sub, extra) => {
      const fila = filaInterruptor(t, sub, !!aj[k], async (val) => { if (await guardar({ [k]: val }, { silencioso: true })) pintar(); else fila.input.checked = !val; });
      return [fila, aj[k] && extra ? extra() : null];
    };
    const horas = h('select.select', { 'aria-label': 'Hora del resumen' },
      Array.from({ length: 10 }, (_, i) => i + 5).map((hh) => h('option', { value: `${String(hh).padStart(2, '0')}:00:00` }, `${hh > 12 ? hh - 12 : hh}:00 ${hh < 12 ? 'a. m.' : 'p. m.'}`)));
    horas.value = String(aj.hora_resumen ?? '07:00:00').slice(0, 2) + ':00:00';
    horas.addEventListener('change', () => guardar({ hora_resumen: horas.value }));
    const lista = h('div.list',
      ...tipo('notif_resumen', 'Resumen matutino', 'Cuánto cobras hoy y qué está vencido', () => filaCampo('Hora del resumen', horas)),
      ...tipo('notif_previo', 'Aviso previo', `${aj.notif_previo_dias} ${aj.notif_previo_dias === 1 ? 'día' : 'días'} antes del vencimiento`, () => filaCampo('Días de anticipación',
        stepper({ valor: aj.notif_previo_dias, min: 1, max: 15, etiqueta: 'Días de anticipación', onChange: debounceGuardar('notif_previo_dias') }))),
      ...tipo('notif_vence_hoy', 'Vence hoy', 'Cada cuota que vence en el día'),
      ...tipo('notif_atraso', 'Atrasos', 'Con la mora acumulada', () => h('div.field-row.col',
        h('span.fr-label', 'Avisar en estos días de atraso'),
        chips([1, 2, 3, 5, 7, 10, 15, 30].map((d) => ({ id: String(d), texto: String(d) })), (aj.notif_atraso_dias ?? []).map(String), (sel) => {
          if (!sel.length) { toast('Elige al menos un día', { tipo: 'aviso' }); return; }
          debounceGuardar('notif_atraso_dias')(sel.map(Number).sort((a, b) => a - b));
        }, { multi: true, pequenos: true, etiqueta: 'Días de atraso' }))),
      ...tipo('notif_por_finalizar', 'Crédito por finalizar', 'Cuando la última cuota está próxima'),
      ...tipo('notif_cierre', 'Cierre del día (6:00 p. m.)', 'Lo que quedó sin cobrar hoy'));
    cont.append(lista);
    return seccion('Notificaciones', cont, { pie: 'En iPhone se necesita iOS 16.4 o superior y la app instalada en la pantalla de inicio. Los avisos no se repiten: cada cuota se notifica una sola vez por tipo y día.' });
  }

  function seccionRespaldo() {
    const csv = h('button.btn.secondary', { type: 'button' }, icon('descargar'), 'CSV');
    const json = h('button.btn.secondary', { type: 'button' }, icon('descargar'), 'JSON');
    csv.addEventListener('click', async () => {
      try { const r = await conCarga(csv, async () => (await import('../services/backup.js')).exportarCSV()); if (r !== 'cancelado') toast('Respaldo CSV listo', { detalle: 'Un archivo por tabla.' }); }
      catch (e) { toast(traducir(e).message, { tipo: 'error' }); }
    });
    json.addEventListener('click', async () => {
      try { const r = await conCarga(json, async () => (await import('../services/backup.js')).exportarJSON()); if (r !== 'cancelado') toast('Respaldo JSON listo', { detalle: 'Guárdalo en un lugar seguro.' }); }
      catch (e) { toast(traducir(e).message, { tipo: 'error' }); }
    });
    const archivo = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    const importar = h('button.btn.plain.block', { type: 'button' }, icon('cargar'), 'Importar respaldo JSON');
    importar.addEventListener('click', () => { if (!navigator.onLine) { toast('Sin conexión', { tipo: 'aviso' }); return; } archivo.click(); });
    archivo.addEventListener('change', async () => {
      const f = archivo.files?.[0];
      archivo.value = '';
      if (!f) return;
      if (f.size > 50 * 1024 * 1024) { alerta('Archivo muy grande', 'El respaldo supera 50 MB.'); return; }
      const backup = await import('../services/backup.js');
      const r = backup.validarRespaldo(await f.text());
      if (!r.ok) { vibrar('error'); alerta('Respaldo no válido', r.error); return; }
      const c = r.conteo;
      const ok = await confirmar({
        titulo: '¿Reemplazar todos tus datos?', destructivo: true, confirmar: 'Reemplazar',
        mensaje: `El respaldo${r.exportado ? ` del ${fechaHora(r.exportado)}` : ''} tiene ${plural(c.clientes, 'cliente', 'clientes')}, ${plural(c.creditos, 'crédito', 'créditos')} y ${plural(c.pagos, 'pago', 'pagos')}. Tus datos actuales se borran y se reemplazan. No se puede deshacer.`,
      });
      if (!ok) return;
      const seguro = await confirmar({ titulo: 'Confirma la importación', mensaje: 'Escribe REEMPLAZAR para continuar.', confirmar: 'Importar', destructivo: true, campo: { placeholder: 'REEMPLAZAR', requerido: true } });
      if (!seguro || String(seguro).trim().toUpperCase() !== 'REEMPLAZAR') { if (seguro) toast('Importación cancelada', { tipo: 'aviso' }); return; }
      try {
        await conCarga(importar, async () => { await backup.importar(r.datos); await store.recargarTodo(); });
        vibrar('exito');
        toast('Respaldo importado', { detalle: `${plural(c.clientes, 'cliente', 'clientes')} y ${plural(c.creditos, 'crédito', 'créditos')}.` });
      } catch (e) { vibrar('error'); alerta('No se pudo importar', traducir(e).message); }
    });
    return seccion('Respaldo', h('div.stack', h('div.btn-row', csv, json), importar, archivo),
      { pie: 'Exporta tus datos con frecuencia. El JSON se puede importar de nuevo; los CSV se abren en Excel o Google Sheets.' });
  }

  await cargarEstadoPush();
  pintar();
  // No repintar mientras se escribe en un campo (se perdería el foco)
  const refrescar = () => {
    const a = document.activeElement;
    if (a && v.el.contains(a) && a.matches('input:not([type=checkbox]), textarea, select')) return;
    pintar();
  };
  return { el: v.el, refrescar };
}
