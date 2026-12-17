// Inversiones MG — Edge Function "notify"
// Envía notificaciones Web Push (VAPID) al iPhone del inversionista.
//
// Dos formas de invocarla:
//  1) pg_cron (cada hora en punto) con el encabezado x-cron-secret = NOTIFY_SECRET.
//     Para cada usuario: a la hora de su resumen (ajustes.hora_resumen) prepara el lote "manana"
//     (resumen, previo, vence hoy, atraso, por finalizar) y a las 18:00 el lote "cierre".
//  2) Desde la app con el JWT del usuario: { "accion": "prueba" } envía un aviso de prueba.
//
// Secretos: NOTIFY_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// Librería: npm:web-push@3.6.7 (Node crypto compatible con el runtime Deno de Supabase).

import webpush from 'npm:web-push@3.6.7';
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  ?? (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default; } catch { return undefined; } })();
const NOTIFY_SECRET = Deno.env.get('NOTIFY_SECRET') ?? '';
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:notificaciones@inversionesmg.local';

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type Aviso = { id: number; tipo: string; titulo: string; cuerpo: string; url: string | null; credito_id?: number | null; cliente_id?: number | null };
type Lote = { nuevos: Aviso[]; badge: number };
type Mensaje = { title: string; body: string; url: string; tag: string };

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function iguales(a: string, b: string) {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0 && a.length > 0;
}

function horaBogota(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', hour: '2-digit', hourCycle: 'h23' }).format(d));
}

const ETIQUETA: Record<string, [string, string]> = {
  vence_hoy: ['vence hoy', 'vencen hoy'],
  atraso: ['en atraso', 'en atraso'],
  previo: ['próxima', 'próximas'],
  por_finalizar: ['por finalizar', 'por finalizar'],
};

/** Agrupa: los resúmenes van solos; si hay más de 3 eventos de cuotas, se envía uno solo. */
function armarMensajes(nuevos: Aviso[]): Mensaje[] {
  const generales = nuevos.filter((n) => ['resumen', 'cierre', 'prueba'].includes(n.tipo));
  const eventos = nuevos.filter((n) => !generales.includes(n));
  const out: Mensaje[] = generales.map((n) => ({ title: n.titulo, body: n.cuerpo, url: n.url ?? '#/inicio', tag: n.tipo }));
  if (eventos.length > 3) {
    const conteo = new Map<string, number>();
    for (const e of eventos) conteo.set(e.tipo, (conteo.get(e.tipo) ?? 0) + 1);
    const partes = [...conteo].map(([t, n]) => `${n} ${(ETIQUETA[t] ?? [t, t])[n === 1 ? 0 : 1]}`);
    out.push({ title: `Tienes ${eventos.length} avisos de cobro`, body: partes.join(' · '), url: '#/cobros', tag: 'grupo-cobros' });
  } else {
    for (const e of eventos) {
      out.push({ title: e.titulo, body: e.cuerpo, url: e.url ?? '#/cobros', tag: e.cliente_id ? `cliente-${e.cliente_id}` : e.tipo });
    }
  }
  return out;
}

async function enviar(admin: SupabaseClient, userId: string, lote: Lote) {
  if (!lote.nuevos?.length) return { enviados: 0, eliminadas: 0 };
  const { data: subs, error } = await admin.from('push_suscripciones').select('*').eq('user_id', userId);
  if (error) throw error;
  if (!subs?.length) return { enviados: 0, eliminadas: 0, sinSuscripciones: true };

  const mensajes = armarMensajes(lote.nuevos);
  let enviados = 0, eliminadas = 0;
  for (const s of subs) {
    let viva = true;
    for (const m of mensajes) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ ...m, badge: lote.badge }),
          { TTL: 60 * 60 * 12, urgency: 'high' },
        );
        enviados++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await admin.from('push_suscripciones').delete().eq('id', s.id);
          eliminadas++;
          viva = false;
          break;
        }
        console.error('Error enviando push', code, (e as Error).message);
      }
    }
    if (viva) await admin.from('push_suscripciones').update({ ultimo_uso: new Date().toISOString() }).eq('id', s.id);
  }
  return { enviados, eliminadas };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  if (!SERVICE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return json({ error: 'La función no está configurada' }, 500);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const body = await req.json().catch(() => ({}));
  const secreto = req.headers.get('x-cron-secret');

  try {
    // ---------- Modo programado (pg_cron) ----------
    if (secreto !== null) {
      if (!iguales(secreto, NOTIFY_SECRET)) return json({ error: 'No autorizado' }, 401);
      const hora = Number.isInteger(body.hora) ? body.hora : horaBogota();
      const { data: usuarios, error } = await admin.from('ajustes').select('user_id, hora_resumen');
      if (error) throw error;
      const resultados = [];
      for (const u of usuarios ?? []) {
        const horaResumen = Number(String(u.hora_resumen).slice(0, 2));
        const lotes: string[] = [];
        if (body.lote === 'manana' || body.lote === 'cierre') lotes.push(body.lote);
        else {
          if (horaResumen === hora) lotes.push('manana');
          if (hora === 18) lotes.push('cierre');
        }
        for (const l of lotes) {
          const { data, error: e2 } = await admin.rpc('notif_preparar', { p_user: u.user_id, p_lote: l });
          if (e2) throw e2;
          const r = await enviar(admin, u.user_id, data as Lote);
          resultados.push({ lote: l, nuevos: (data as Lote).nuevos.length, ...r });
        }
      }
      return json({ ok: true, hora, resultados });
    }

    // ---------- Modo usuario (desde la app, con su sesión) ----------
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!jwt) return json({ error: 'No autorizado' }, 401);
    const { data: { user }, error: eu } = await admin.auth.getUser(jwt);
    if (eu || !user) return json({ error: 'Sesión no válida' }, 401);

    if (body.accion === 'prueba') {
      const { data, error } = await admin.rpc('notif_prueba', { p_user: user.id });
      if (error) throw error;
      const r = await enviar(admin, user.id, data as Lote);
      return json({ ok: true, ...r });
    }
    return json({ error: 'Acción no válida' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message ?? 'Error interno' }, 500);
  }
});
