-- Inversiones MG — Portal público del cliente y preparación de notificaciones push

-- ------------------------------------------------------------------
-- Portal del cliente (solo lectura, por token)
-- Devuelve SOLO datos aptos para el cliente: nunca tasas, ganancias, rendimiento, capital ni notas.
-- ------------------------------------------------------------------
create or replace function public.portal_cliente(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  cl public.clientes;
  aj public.ajustes;
  v_hoy date := public.hoy_bogota();
  v_creditos jsonb;
begin
  if p_token is null or char_length(p_token) < 43 or char_length(p_token) > 64 or p_token !~ '^[A-Za-z0-9_-]+$' then
    return null;
  end if;
  select * into cl from public.clientes where portal_token = p_token and portal_activo;
  if not found then return null; end if;
  select * into aj from public.ajustes where user_id = cl.user_id;

  select coalesce(jsonb_agg(d.obj order by d.activo desc, d.consecutivo desc), '[]'::jsonb) into v_creditos
  from (
    select
      cr.estado = 'activo' as activo,
      cr.consecutivo_cliente as consecutivo,
      jsonb_build_object(
        'nombre', 'Crédito ' || cr.consecutivo_cliente,
        'codigo', cr.codigo,
        'estado', cr.estado,
        'fecha_inicio', cr.fecha_inicio,
        'frecuencia', cr.frecuencia,
        'valor_cuota', cr.valor_cuota,
        'num_cuotas', cr.num_cuotas,
        'visibilidad', jsonb_build_object(
          'mostrar_monto', coalesce((v.vis ->> 'mostrar_monto')::boolean, false),
          'mostrar_total', coalesce((v.vis ->> 'mostrar_total')::boolean, true),
          'mostrar_saldo', coalesce((v.vis ->> 'mostrar_saldo')::boolean, true)),
        'monto', case when coalesce((v.vis ->> 'mostrar_monto')::boolean, false) then cr.monto end,
        'total', case when coalesce((v.vis ->> 'mostrar_total')::boolean, true) then cr.valor_cuota * cr.num_cuotas end,
        'saldo_pendiente', case when coalesce((v.vis ->> 'mostrar_saldo')::boolean, true)
          then (select coalesce(sum(q.valor - q.pagado), 0) from public.cuotas q where q.credito_id = cr.id) end,
        'mora_pendiente', case when cr.estado = 'activo'
          then (select coalesce(sum(public.mora_pendiente(q, cr, v_hoy)), 0) from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada')
          else 0 end,
        'cuotas', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'numero', q.numero, 'fecha', q.fecha_vencimiento, 'valor', q.valor, 'pagado', q.pagado, 'estado', q.estado,
            'mora', case when cr.estado = 'activo' then public.mora_pendiente(q, cr, v_hoy) else 0 end
          ) order by q.numero), '[]'::jsonb)
          from public.cuotas q where q.credito_id = cr.id),
        'pagos', (
          select coalesce(jsonb_agg(jsonb_build_object('fecha', pg.fecha_pago, 'valor', pg.valor_total) order by pg.fecha_pago desc, pg.id desc), '[]'::jsonb)
          from public.pagos pg where pg.credito_id = cr.id and pg.metodo <> 'renovacion')
      ) as obj
    from public.creditos cr
    cross join lateral (select coalesce(aj.visibilidad_def, '{}'::jsonb) || cr.visibilidad as vis) v
    where cr.cliente_id = cl.id and cr.estado in ('activo', 'finalizado', 'renovado')
  ) d;

  return jsonb_build_object(
    'cliente', jsonb_build_object('nombre', cl.nombre),
    'negocio', jsonb_build_object('nombre', coalesce(aj.nombre_negocio, 'Inversiones MG'), 'telefono', aj.telefono_negocio),
    'hoy', v_hoy,
    'creditos', v_creditos
  );
end $$;

revoke execute on function public.portal_cliente(text) from public;
grant execute on function public.portal_cliente(text) to anon, authenticated;

-- ------------------------------------------------------------------
-- Notificaciones: preparar eventos del día (solo service_role / Edge Function)
-- Inserta en notificaciones_log; la restricción única evita duplicados.
-- Devuelve únicamente los avisos NUEVOS y la insignia (vencidos + hoy).
-- ------------------------------------------------------------------
create or replace function app_private.formato_cop(v bigint) returns text
language sql immutable set search_path = '' as $$
  select '$' || replace(to_char(coalesce(v, 0), 'FM999G999G999G999G999'), ',', '.')
$$;

create or replace function public.notif_preparar(p_user uuid, p_lote text, p_fecha date default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  aj public.ajustes;
  v_hoy date := coalesce(p_fecha, public.hoy_bogota());
  v_nuevos jsonb := '[]'::jsonb;
  v_badge integer;
  v_hoy_n integer; v_hoy_total bigint; v_venc_n integer; v_venc_total bigint;
  v_pagos_n integer; v_pagos_total bigint;
begin
  select * into aj from public.ajustes where user_id = p_user;
  if not found then return jsonb_build_object('nuevos', '[]'::jsonb, 'badge', 0); end if;

  create temp table if not exists _ev (
    cuota_id bigint, credito_id bigint, tipo text, titulo text, cuerpo text, url text
  ) on commit drop;
  truncate _ev;

  -- Cuotas pendientes de créditos activos con su contexto
  create temp table if not exists _pend on commit drop as
    select q.id as cuota_id, q.numero, q.fecha_vencimiento, q.valor - q.pagado as saldo,
           public.mora_pendiente(q, cr, v_hoy) as mora, cr.id as credito_id, cr.num_cuotas, cr.consecutivo_cliente,
           cl.nombre, (q.fecha_vencimiento - v_hoy) as dias
    from public.cuotas q
    join public.creditos cr on cr.id = q.credito_id
    join public.clientes cl on cl.id = cr.cliente_id
    where q.user_id = p_user and q.estado <> 'pagada' and cr.estado = 'activo'
    with no data;
  truncate _pend;
  insert into _pend
    select q.id, q.numero, q.fecha_vencimiento, q.valor - q.pagado,
           public.mora_pendiente(q, cr, v_hoy), cr.id, cr.num_cuotas, cr.consecutivo_cliente, cl.nombre, (q.fecha_vencimiento - v_hoy)
    from public.cuotas q
    join public.creditos cr on cr.id = q.credito_id
    join public.clientes cl on cl.id = cr.cliente_id
    where q.user_id = p_user and q.estado <> 'pagada' and cr.estado = 'activo';

  if p_lote = 'manana' then
    if aj.notif_resumen then
      select count(*), coalesce(sum(saldo), 0) into v_hoy_n, v_hoy_total from _pend where dias = 0;
      select count(*), coalesce(sum(saldo + mora), 0) into v_venc_n, v_venc_total from _pend where dias < 0;
      if v_hoy_n > 0 or v_venc_n > 0 then
        insert into _ev values (null, null, 'resumen', 'Resumen del día',
          '☀️ ' || case when v_hoy_n > 0
            then 'Hoy cobras ' || app_private.formato_cop(v_hoy_total) || ' · ' || v_hoy_n || case when v_hoy_n = 1 then ' cuota.' else ' cuotas.' end
            else 'Hoy no tienes cuotas que venzan.' end
          || case when v_venc_n > 0
            then ' Hay ' || v_venc_n || case when v_venc_n = 1 then ' vencida por ' else ' vencidas por ' end || app_private.formato_cop(v_venc_total) || '.'
            else '' end,
          '#/cobros');
      end if;
    end if;

    if aj.notif_por_finalizar then
      insert into _ev
        select cuota_id, credito_id, 'por_finalizar', 'Crédito por finalizar',
          '🏁 ' || nombre || ' está por terminar su Crédito ' || consecutivo_cliente || ': la última cuota vence en '
          || dias || case when dias = 1 then ' día' else ' días' end || ' · ' || app_private.formato_cop(saldo),
          '#/credito/' || credito_id
        from _pend where numero = num_cuotas and dias = aj.notif_previo_dias;
    end if;

    if aj.notif_previo then
      insert into _ev
        select cuota_id, credito_id, 'previo', 'Cuota próxima',
          '🔔 En ' || dias || case when dias = 1 then ' día' else ' días' end || ' vence la cuota ' || numero || '/' || num_cuotas
          || ' de ' || nombre || ' · ' || app_private.formato_cop(saldo),
          '#/credito/' || credito_id
        from _pend where dias = aj.notif_previo_dias
          and not (aj.notif_por_finalizar and numero = num_cuotas);
    end if;

    if aj.notif_vence_hoy then
      insert into _ev
        select cuota_id, credito_id, 'vence_hoy', 'Vence hoy',
          '📌 Hoy vence: ' || nombre || ' · Crédito ' || consecutivo_cliente || ' · ' || app_private.formato_cop(saldo),
          '#/credito/' || credito_id
        from _pend where dias = 0;
    end if;

    if aj.notif_atraso then
      insert into _ev
        select cuota_id, credito_id, 'atraso', 'Cuota vencida',
          '⚠️ ' || nombre || ' tiene ' || (-dias) || case when -dias = 1 then ' día' else ' días' end
          || ' de retraso en la cuota ' || numero || ' · ' || app_private.formato_cop(saldo)
          || case when mora > 0 then ' + mora ' || app_private.formato_cop(mora) else '' end,
          '#/credito/' || credito_id
        from _pend where dias < 0 and (-dias) = any (aj.notif_atraso_dias);
    end if;

  elsif p_lote = 'cierre' then
    if aj.notif_cierre then
      select count(*), coalesce(sum(valor_total), 0) into v_pagos_n, v_pagos_total
      from public.pagos where user_id = p_user and fecha_pago = v_hoy and metodo <> 'renovacion';
      select count(*), coalesce(sum(saldo), 0) into v_hoy_n, v_hoy_total from _pend where dias = 0;
      if v_pagos_n > 0 or v_hoy_n > 0 then
        insert into _ev values (null, null, 'cierre', 'Cierre del día',
          '🌙 ' || case when v_pagos_n > 0
            then 'Hoy recibiste ' || app_private.formato_cop(v_pagos_total) || ' en ' || v_pagos_n || case when v_pagos_n = 1 then ' pago.' else ' pagos.' end
            else 'Hoy no registraste pagos.' end
          || case when v_hoy_n > 0
            then ' Quedan ' || v_hoy_n || case when v_hoy_n = 1 then ' cuota de hoy' else ' cuotas de hoy' end || ' por ' || app_private.formato_cop(v_hoy_total) || '.'
            else ' Todo lo de hoy quedó cobrado.' end,
          '#/cobros');
      end if;
    end if;
  else
    raise exception 'Lote inválido: %', p_lote;
  end if;

  with ins as (
    insert into public.notificaciones_log (user_id, cuota_id, credito_id, tipo, fecha, titulo, cuerpo, url)
    select p_user, e.cuota_id, e.credito_id, e.tipo, v_hoy, e.titulo, e.cuerpo, e.url from _ev e
    on conflict on constraint notificaciones_unica do nothing
    returning *
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', ins.id, 'tipo', ins.tipo, 'titulo', ins.titulo, 'cuerpo', ins.cuerpo, 'url', ins.url,
      'credito_id', ins.credito_id, 'cliente_id', cr.cliente_id) order by ins.id), '[]'::jsonb)
    into v_nuevos
  from ins left join public.creditos cr on cr.id = ins.credito_id;

  select count(*) into v_badge from _pend where dias <= 0;
  return jsonb_build_object('nuevos', v_nuevos, 'badge', v_badge);
end $$;

-- Aviso de prueba (se puede repetir: actualiza el registro del día)
create or replace function public.notif_prueba(p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r public.notificaciones_log; v_badge integer;
begin
  insert into public.notificaciones_log (user_id, cuota_id, credito_id, tipo, fecha, titulo, cuerpo, url)
  values (p_user, null, null, 'prueba', public.hoy_bogota(), 'Inversiones MG',
          '✅ Las notificaciones están activas en este dispositivo.', '#/inicio')
  on conflict on constraint notificaciones_unica do update set enviado_at = now(), leida = false
  returning * into r;
  select count(*) into v_badge
  from public.cuotas q join public.creditos cr on cr.id = q.credito_id
  where q.user_id = p_user and q.estado <> 'pagada' and cr.estado = 'activo' and q.fecha_vencimiento <= public.hoy_bogota();
  return jsonb_build_object('nuevos', jsonb_build_array(jsonb_build_object('id', r.id, 'tipo', r.tipo, 'titulo', r.titulo,
    'cuerpo', r.cuerpo, 'url', r.url)), 'badge', v_badge);
end $$;

revoke execute on function public.notif_preparar(uuid, text, date) from public, anon, authenticated;
revoke execute on function public.notif_prueba(uuid) from public, anon, authenticated;
grant execute on function public.notif_preparar(uuid, text, date) to service_role;
grant execute on function public.notif_prueba(uuid) to service_role;
revoke execute on function app_private.formato_cop(bigint) from public, anon;
