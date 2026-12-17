// Inversiones MG — Configuración pública.
// La clave publicable (anon) es pública por diseño: la seguridad depende de RLS en la base de datos.
// NUNCA pongas aquí la clave secreta (sb_secret_…) ni la clave privada VAPID.
export const SUPABASE_URL = 'https://ulvmvyysykizsmtpqudd.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_9sKx8jw_d-q1eUwvnlioPw_j60bNAp9';
export const VAPID_PUBLIC_KEY = 'BF1CYA2s2EGbe1fyrqBut58vblmO_bz274cLXI4ba-1JD-7RjtUVDwN1_WQGEVpvWx9UUSCkvEdy33B2adQFUzA';

// Si en el login se escribe un usuario sin "@", se completa con este dominio (ej.: miguel123 → miguel123@inversionesmg.local)
export const LOGIN_DOMAIN = 'inversionesmg.local';

export const APP_VERSION = '1.0.0';
