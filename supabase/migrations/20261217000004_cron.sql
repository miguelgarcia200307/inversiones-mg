-- Inversiones MG — Programación de notificaciones con pg_cron + pg_net
-- La Edge Function "notify" se invoca cada hora en punto. Ella decide, para cada usuario,
-- si es la hora de su resumen matutino (ajustes.hora_resumen, por defecto 07:00 Bogotá)
-- o la hora del cierre (18:00 Bogotá). Así un cambio de hora en Ajustes aplica sin tocar el cron.
--
-- Requiere dos secretos en Vault (ver README):
--   notify_url    = https://<ref>.supabase.co/functions/v1/notify
--   notify_secret = secreto compartido (el mismo que NOTIFY_SECRET de la función)

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function app_private.invocar_notify() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_secret';
  if v_url is null or v_secret is null then
    raise warning 'Faltan los secretos notify_url / notify_secret en Vault';
    return null;
  end if;
  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := jsonb_build_object('origen', 'cron'),
    timeout_milliseconds := 55000
  );
end $$;
revoke execute on function app_private.invocar_notify() from public, anon, authenticated;

select cron.schedule('inversionesmg-notify', '0 * * * *', 'select app_private.invocar_notify()');
