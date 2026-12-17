// Notificaciones push (Web Push + VAPID). El permiso se pide solo con un toque del usuario.
import { supabase } from '../supabase.js';
import { VAPID_PUBLIC_KEY } from '../../config.js';
import { ErrorApp, traducir } from './api.js';

const esIOSDispositivo = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function soportado() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/**
 * @returns {Promise<'activo'|'inactivo'|'denegado'|'no-soportado'|'instalar'>}
 *   'instalar' = iPhone en Safari: hay que agregar la app a la pantalla de inicio primero.
 */
export async function estado() {
  if (esIOSDispositivo && !instalada()) return 'instalar';
  if (!soportado()) return 'no-soportado';
  if (Notification.permission === 'denied') return 'denegado';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'activo' : 'inactivo';
}

function claveBytes(base64url) {
  const relleno = '='.repeat((4 - (base64url.length % 4)) % 4);
  const b = atob((base64url + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

function nombreDispositivo() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Mac/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Navegador';
}

async function guardarSuscripcion(sub) {
  const j = sub.toJSON();
  const { error } = await supabase.from('push_suscripciones').upsert({
    endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, dispositivo: nombreDispositivo(),
  }, { onConflict: 'endpoint' });
  if (error) throw traducir(error);
}

/** Pide permiso (debe llamarse desde un toque), se suscribe y guarda la suscripción. */
export async function activar() {
  if (esIOSDispositivo && !instalada()) throw new ErrorApp('Primero agrega la app a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde allí.');
  if (!soportado()) throw new ErrorApp('Este navegador no admite notificaciones push. En iPhone se necesita iOS 16.4 o superior.');
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new ErrorApp(permiso === 'denied' ? 'Bloqueaste las notificaciones. Actívalas en Ajustes del iPhone → Notificaciones → Inversiones MG.' : 'No se concedió el permiso.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveBytes(VAPID_PUBLIC_KEY) });
  await guardarSuscripcion(sub);
  return sub;
}

/** Vuelve a guardar la suscripción si existe (por si el servidor la borró o cambió). */
export async function sincronizar() {
  try {
    if (!soportado() || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await guardarSuscripcion(sub);
  } catch { /* silencioso: se reintenta en el próximo arranque */ }
}

export async function desactivar() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  const { error } = await supabase.from('push_suscripciones').delete().eq('endpoint', endpoint);
  if (error) throw traducir(error);
}

/** Envía una notificación de prueba a todos los dispositivos del usuario. */
export async function probar() {
  const { data, error } = await supabase.functions.invoke('notify', { body: { accion: 'prueba' } });
  if (error) {
    let detalle = '';
    try { detalle = (await error.context?.json?.())?.error ?? ''; } catch { /* */ }
    throw new ErrorApp(detalle || 'No se pudo enviar la notificación de prueba.', { original: error });
  }
  if (data?.sinSuscripciones) throw new ErrorApp('No hay dispositivos suscritos. Toca "Activar notificaciones" primero.');
  return data;
}
