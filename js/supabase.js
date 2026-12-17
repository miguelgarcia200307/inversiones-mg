// Cliente único de Supabase. Versión exacta: @supabase/supabase-js 2.120.1 (jsDelivr, ES module).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    // La sesión permanece abierta indefinidamente en el dispositivo.
    persistSession: true,
    autoRefreshToken: true,
    // Flujo implícito: el enlace de recuperación funciona aunque se abra en Safari y no en la app instalada.
    detectSessionInUrl: true,
    flowType: 'implicit',
    storageKey: 'inversionesmg-auth',
  },
  global: { headers: { 'x-client-info': 'inversiones-mg/1.0' } },
});
