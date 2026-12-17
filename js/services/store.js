// Estado de la app: carga los datos del usuario, los guarda en IndexedDB para usarlos sin conexión
// y expone los derivados calculados con el motor financiero (js/core). Ninguna vista calcula por su cuenta.
import { supabase } from '../supabase.js';
import { leer, guardar, borrarTodo } from './db.js';
import { traducir } from './api.js';
import { hoyBogota } from '../core/format.js';
import {
  indexar, estadosCreditos, agendaCobros, resumenCapital, calificarCliente, exposicionCliente, estadoGeneralCliente,
} from '../core/calc.js';
import { VISIBILIDAD_DEFECTO } from '../core/templates.js';

const TABLAS = {
  clientes: { tabla: 'clientes' },
  creditos: { tabla: 'creditos' },
  cuotas: { tabla: 'cuotas' },
  pagos: { tabla: 'pagos' },
  aplicaciones: { tabla: 'pago_aplicaciones' },
  movimientos: { tabla: 'movimientos_capital' },
  plantillas: { tabla: 'plantillas' },
  notificaciones: { tabla: 'notificaciones_log', limite: 300, orden: 'enviado_at', desc: true },
};
export const GRUPO_CREDITOS = ['creditos', 'cuotas', 'pagos', 'aplicaciones', 'movimientos'];

export const AJUSTES_DEFECTO = {
  nombre_negocio: 'Inversiones MG', telefono_negocio: null, capital_objetivo: 0, reinvertir_ganancias: true,
  redondeo_cuota: 1000, tasa_referencia_ea: 10, mora_activa_def: true, mora_dias_gracia_def: 1, mora_tipo_def: 'fijo',
  mora_valor_def: 5000, mora_tope_def: null, visibilidad_def: { ...VISIBILIDAD_DEFECTO },
  notif_resumen: true, notif_previo: true, notif_previo_dias: 2, notif_vence_hoy: true, notif_atraso: true,
  notif_atraso_dias: [1, 3, 7, 15], notif_por_finalizar: true, notif_cierre: true, hora_resumen: '07:00:00',
};

const estado = {
  usuario: null,
  datos: { clientes: [], creditos: [], cuotas: [], pagos: [], aplicaciones: [], movimientos: [], plantillas: [], notificaciones: [], ajustes: { ...AJUSTES_DEFECTO } },
  cargado: false,
  cargadoAt: null,
  origen: null, // 'red' | 'cache'
  version: 0,
};
const oyentes = new Set();
let memo = null;

export function suscribir(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
function emitir(tablas) { estado.version++; memo = null; for (const fn of oyentes) { try { fn(tablas); } catch (e) { console.error(e); } } }

export const datos = () => estado.datos;
export const usuario = () => estado.usuario;
/** Actualiza el usuario de Auth (p. ej. tras pedir un cambio de correo) sin recargar datos. */
export function actualizarUsuario(user) { if (user && user.id === estado.usuario?.id) { estado.usuario = user; emitir(['usuario']); } }
export const ajustes = () => ({ ...AJUSTES_DEFECTO, ...estado.datos.ajustes });
export const info = () => ({ cargado: estado.cargado, cargadoAt: estado.cargadoAt, origen: estado.origen, version: estado.version });

async function traerTabla(clave) {
  const cfg = TABLAS[clave];
  const filas = [];
  const paso = 1000;
  for (let desde = 0; ; desde += paso) {
    let q = supabase.from(cfg.tabla).select('*');
    q = cfg.orden ? q.order(cfg.orden, { ascending: !cfg.desc }).order('id', { ascending: !cfg.desc }) : q.order('id');
    const hasta = cfg.limite ? Math.min(desde + paso, cfg.limite) - 1 : desde + paso - 1;
    const { data, error } = await q.range(desde, hasta);
    if (error) throw traducir(error);
    filas.push(...data);
    if (data.length < paso || (cfg.limite && filas.length >= cfg.limite)) break;
  }
  return filas;
}

async function traerAjustes() {
  const { data, error } = await supabase.from('ajustes').select('*').maybeSingle();
  if (error) throw traducir(error);
  return data ?? { ...AJUSTES_DEFECTO };
}

function claveCache() { return `datos:${estado.usuario?.id}`; }

async function persistir() {
  await guardar(claveCache(), { datos: estado.datos, cargadoAt: estado.cargadoAt });
}

/** Arranque: primero la copia local (pintado inmediato), luego la red. */
export async function iniciar(user) {
  estado.usuario = user;
  const cache = await leer(claveCache());
  if (cache?.datos) {
    estado.datos = { ...estado.datos, ...cache.datos };
    estado.cargadoAt = cache.cargadoAt;
    estado.origen = 'cache';
    estado.cargado = true;
    emitir(Object.keys(TABLAS));
  }
  try {
    await recargarTodo();
  } catch (e) {
    if (!estado.cargado) throw e;
    // Sin red: seguimos con la copia local
  }
}

export async function recargarTodo() {
  await supabase.rpc('asegurar_datos_iniciales');
  const claves = Object.keys(TABLAS);
  const [ajustesFila, ...tablas] = await Promise.all([traerAjustes(), ...claves.map(traerTabla)]);
  claves.forEach((k, i) => { estado.datos[k] = tablas[i]; });
  estado.datos.ajustes = ajustesFila;
  estado.cargadoAt = new Date().toISOString();
  estado.origen = 'red';
  estado.cargado = true;
  emitir(claves);
  persistir();
}

/** Recarga solo algunas tablas (después de escribir). */
export async function recargar(claves = GRUPO_CREDITOS) {
  const lista = claves.filter((k) => k === 'ajustes' || TABLAS[k]);
  const res = await Promise.all(lista.map((k) => (k === 'ajustes' ? traerAjustes() : traerTabla(k))));
  lista.forEach((k, i) => { estado.datos[k] = res[i]; });
  estado.cargadoAt = new Date().toISOString();
  estado.origen = 'red';
  emitir(lista);
  persistir();
}

/** Actualiza localmente filas ya escritas en la base (sin volver a pedirlas). */
export function parchear(clave, fila) {
  if (clave === 'ajustes') { estado.datos.ajustes = { ...estado.datos.ajustes, ...fila }; }
  else {
    const arr = estado.datos[clave];
    const i = arr.findIndex((x) => x.id === fila.id);
    if (i >= 0) arr[i] = { ...arr[i], ...fila }; else arr.push(fila);
  }
  emitir([clave]);
  persistir();
}

export function quitar(clave, id) {
  estado.datos[clave] = estado.datos[clave].filter((x) => x.id !== id);
  emitir([clave]);
  persistir();
}

export async function limpiar() {
  estado.usuario = null;
  estado.cargado = false;
  estado.datos = { clientes: [], creditos: [], cuotas: [], pagos: [], aplicaciones: [], movimientos: [], plantillas: [], notificaciones: [], ajustes: { ...AJUSTES_DEFECTO } };
  memo = null;
  await borrarTodo();
}

// ------------------------------------------------------------------
// Derivados (memorizados por versión de datos y fecha)
// ------------------------------------------------------------------
export function derivados() {
  const hoy = hoyBogota();
  if (memo && memo.version === estado.version && memo.hoy === hoy) return memo;
  const d = estado.datos;
  const idx = indexar(d);
  const estados = estadosCreditos(d, hoy, idx);
  const agenda = agendaCobros(d, hoy, idx);
  const aj = ajustes();
  const resumen = resumenCapital(d, hoy, { reinvertir: aj.reinvertir_ganancias }, idx, estados);
  const creditosPorCliente = new Map();
  for (const c of d.creditos) {
    if (!creditosPorCliente.has(c.cliente_id)) creditosPorCliente.set(c.cliente_id, []);
    creditosPorCliente.get(c.cliente_id).push(c);
  }
  for (const arr of creditosPorCliente.values()) arr.sort((a, b) => b.consecutivo_cliente - a.consecutivo_cliente);
  memo = { version: estado.version, hoy, idx, estados, agenda, resumen, creditosPorCliente };
  return memo;
}

export function cliente(id) { return derivados().idx.clientes.get(Number(id)) ?? null; }
export function credito(id) { return derivados().idx.creditos.get(Number(id)) ?? null; }
export function cuotasDe(creditoId) { return derivados().idx.cuotas.get(Number(creditoId)) ?? []; }
export function aplicacionesDe(creditoId) { return derivados().idx.aplicaciones.get(Number(creditoId)) ?? []; }
export function pagosDe(creditoId) {
  return [...(derivados().idx.pagos.get(Number(creditoId)) ?? [])].sort((a, b) => b.id - a.id);
}
export function creditosDe(clienteId) { return derivados().creditosPorCliente.get(Number(clienteId)) ?? []; }

export function resumenCliente(clienteId) {
  const { idx, estados, hoy } = derivados();
  const crs = creditosDe(clienteId);
  return {
    creditos: crs,
    calificacion: calificarCliente(crs, idx, hoy),
    exposicion: exposicionCliente(crs, estados),
    estadoGeneral: estadoGeneralCliente(crs, estados),
  };
}

export function plantilla(clave) { return estado.datos.plantillas.find((p) => p.clave === clave) ?? null; }

export function visibilidadDe(credito) {
  return { ...VISIBILIDAD_DEFECTO, ...(ajustes().visibilidad_def ?? {}), ...(credito?.visibilidad ?? {}) };
}

/** Cobros vencidos + de hoy (para la insignia del ícono). */
export function conteoInsignia() {
  return derivados().agenda.filter((x) => x.dias <= 0).length;
}

export function noLeidas() { return estado.datos.notificaciones.filter((n) => !n.leida).length; }
