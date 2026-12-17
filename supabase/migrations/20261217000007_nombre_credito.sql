-- Inversiones MG — Nombre (título) opcional del crédito
-- Un crédito puede tener un nombre propio ("Financiación de zapatos y reloj", "Crédito en efectivo"...).
-- Si no lo tiene, se sigue llamando "Crédito N". El nombre aparece en la app, en los mensajes de WhatsApp,
-- en el PDF, en el portal del cliente y en las notificaciones. Se puede poner o cambiar en cualquier
-- momento (también en créditos con pagos): no es una condición financiera, así que el trigger no lo bloquea.

alter table public.creditos
  add column if not exists titulo text
  constraint creditos_titulo_largo check (titulo is null or char_length(btrim(titulo)) between 1 and 80);

-- Nombre que se muestra: el título si existe, si no "Crédito N"
create or replace function app_private.nombre_credito(p_titulo text, p_consecutivo integer) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(btrim(p_titulo), ''), 'Crédito ' || p_consecutivo)
$$;
revoke execute on function app_private.nombre_credito(text, integer) from public, anon;
grant execute on function app_private.nombre_credito(text, integer) to authenticated, service_role;

-- ------------------------------------------------------------------
-- Crear / renovar: guarda el título que llegue en p.titulo
-- ------------------------------------------------------------------
create or replace function app_private.insertar_credito(
  p jsonb, p_cliente_id bigint, p_monto bigint, p_trasladado bigint, p_efectivo bigint, p_origen bigint
) returns public.creditos
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_cliente public.clientes;
  v_n integer; v_consec integer; v_codigo text;
  cr public.creditos;
  v_valor_cuota bigint := (p ->> 'valor_cuota')::bigint;
  v_num integer := (p ->> 'num_cuotas')::integer;
  v_frec text := p ->> 'frecuencia';
  v_regla text := coalesce(p ->> 'regla_fechas', 'dias_exactos');
  v_inicio date := coalesce((p ->> 'fecha_inicio')::date, public.hoy_bogota());
begin
  if v_uid is null then raise exception 'Sesión no válida' using errcode = '28000'; end if;
  perform app_private.iniciar_rpc();
  select * into v_cliente from public.clientes where id = p_cliente_id;
  if not found then raise exception 'Cliente no encontrado' using errcode = 'P0002'; end if;
  if v_valor_cuota is null or v_valor_cuota <= 0 then raise exception 'El valor de la cuota debe ser mayor que cero' using errcode = 'P0001'; end if;
  if v_num is null or v_num < 1 or v_num > 1000 then raise exception 'El número de cuotas debe estar entre 1 y 1.000' using errcode = 'P0001'; end if;
  if v_valor_cuota::numeric * v_num < p_monto then
    raise exception 'El total de las cuotas no cubre el valor prestado' using errcode = 'P0001';
  end if;
  if v_regla = 'mismo_dia_mes' and v_frec not in ('mensual', 'quincenal') then v_regla := 'dias_exactos'; end if;

  -- Consecutivos sin carreras entre transacciones del mismo usuario
  perform pg_advisory_xact_lock(hashtextextended('creditos:' || v_uid::text, 0));
  select coalesce(max(substring(codigo from 4)::integer), 0) + 1 into v_n from public.creditos where user_id = v_uid;
  select coalesce(max(consecutivo_cliente), 0) + 1 into v_consec from public.creditos where cliente_id = p_cliente_id;
  v_codigo := 'MG-' || lpad(v_n::text, 4, '0');

  insert into public.creditos (
    user_id, cliente_id, consecutivo_cliente, codigo, monto, modo_calculo, tasa_mensual, valor_cuota, num_cuotas,
    frecuencia, regla_fechas, fecha_inicio, mora_activa, mora_dias_gracia, mora_tipo, mora_valor, mora_tope,
    credito_origen_id, saldo_trasladado, efectivo_entregado, visibilidad, notas, titulo
  ) values (
    v_uid, p_cliente_id, v_consec, v_codigo, p_monto, coalesce(p ->> 'modo_calculo', 'cuota'),
    nullif(p ->> 'tasa_mensual', '')::numeric, v_valor_cuota, v_num, v_frec, v_regla, v_inicio,
    coalesce((p ->> 'mora_activa')::boolean, false), coalesce((p ->> 'mora_dias_gracia')::integer, 0),
    coalesce(p ->> 'mora_tipo', 'fijo'), coalesce((p ->> 'mora_valor')::numeric, 0), nullif(p ->> 'mora_tope', '')::bigint,
    p_origen, p_trasladado, p_efectivo, coalesce(p -> 'visibilidad', '{}'::jsonb), nullif(btrim(p ->> 'notas'), ''),
    nullif(btrim(p ->> 'titulo'), '')
  ) returning * into cr;

  insert into public.cuotas (user_id, credito_id, numero, fecha_vencimiento, valor)
  select v_uid, cr.id, f.numero, f.fecha, v_valor_cuota
  from public.fechas_plan(v_inicio, v_num, v_frec, v_regla) f;

  if p_efectivo > 0 then
    insert into public.movimientos_capital (user_id, fecha, tipo, valor, credito_id, descripcion)
    values (v_uid, v_inicio, 'desembolso', -p_efectivo, cr.id, 'Desembolso ' || v_codigo);
  end if;
  return cr;
end $$;


-- ------------------------------------------------------------------
-- Corregir: p.titulo cambia el nombre (vacío lo quita); si no viene, se conserva
-- ------------------------------------------------------------------
create or replace function public.editar_credito(p_credito_id bigint, p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  cr public.creditos;
  v_cliente bigint; v_consec integer;
  v_monto bigint; v_valor_cuota bigint; v_num integer; v_frec text; v_regla text; v_inicio date; v_efectivo bigint;
begin
  if v_uid is null then raise exception 'Sesión no válida' using errcode = '28000'; end if;
  perform app_private.iniciar_rpc();
  select * into cr from public.creditos where id = p_credito_id for update;
  if not found then raise exception 'Crédito no encontrado' using errcode = 'P0002'; end if;
  if cr.estado <> 'activo' then raise exception 'Solo se pueden corregir créditos activos' using errcode = 'P0001'; end if;
  if exists (select 1 from public.pagos where credito_id = cr.id) then
    raise exception 'Este crédito ya tiene pagos. Deshaz los pagos para corregir sus condiciones, o elimínalo y créalo de nuevo' using errcode = 'P0001';
  end if;

  v_cliente := coalesce((p ->> 'cliente_id')::bigint, cr.cliente_id);
  v_monto := coalesce((p ->> 'monto')::bigint, cr.monto);
  v_valor_cuota := coalesce((p ->> 'valor_cuota')::bigint, cr.valor_cuota);
  v_num := coalesce((p ->> 'num_cuotas')::integer, cr.num_cuotas);
  v_frec := coalesce(p ->> 'frecuencia', cr.frecuencia);
  v_regla := coalesce(p ->> 'regla_fechas', cr.regla_fechas);
  v_inicio := coalesce((p ->> 'fecha_inicio')::date, cr.fecha_inicio);

  if v_monto <= 0 then raise exception 'El valor prestado debe ser mayor que cero' using errcode = 'P0001'; end if;
  if v_valor_cuota <= 0 then raise exception 'El valor de la cuota debe ser mayor que cero' using errcode = 'P0001'; end if;
  if v_num < 1 or v_num > 1000 then raise exception 'El número de cuotas debe estar entre 1 y 1.000' using errcode = 'P0001'; end if;
  if public.dias_periodo(v_frec) is null then raise exception 'Frecuencia inválida' using errcode = 'P0001'; end if;
  if v_valor_cuota::numeric * v_num < v_monto then
    raise exception 'El total de las cuotas no cubre el valor prestado' using errcode = 'P0001';
  end if;
  if v_regla = 'mismo_dia_mes' and v_frec not in ('mensual', 'quincenal') then v_regla := 'dias_exactos'; end if;

  -- En una renovación el saldo trasladado es fijo y el cliente no cambia
  if cr.credito_origen_id is not null then
    if v_cliente <> cr.cliente_id then raise exception 'Una renovación no se puede pasar a otro cliente' using errcode = 'P0001'; end if;
    if v_monto < cr.saldo_trasladado then
      raise exception 'En una renovación el valor no puede ser menor que el saldo trasladado' using errcode = 'P0001';
    end if;
  end if;
  v_efectivo := v_monto - cr.saldo_trasladado;

  -- Cambio de cliente: nuevo consecutivo "Crédito N" para ese cliente
  v_consec := cr.consecutivo_cliente;
  if v_cliente <> cr.cliente_id then
    perform 1 from public.clientes where id = v_cliente;
    if not found then raise exception 'Cliente no encontrado' using errcode = 'P0002'; end if;
    perform pg_advisory_xact_lock(hashtextextended('creditos:' || v_uid::text, 0));
    select coalesce(max(consecutivo_cliente), 0) + 1 into v_consec from public.creditos where cliente_id = v_cliente;
  end if;

  update public.creditos set
    cliente_id = v_cliente, consecutivo_cliente = v_consec,
    monto = v_monto, efectivo_entregado = v_efectivo,
    modo_calculo = coalesce(p ->> 'modo_calculo', cr.modo_calculo),
    tasa_mensual = case when p ? 'tasa_mensual' then nullif(p ->> 'tasa_mensual', '')::numeric else cr.tasa_mensual end,
    valor_cuota = v_valor_cuota, num_cuotas = v_num, frecuencia = v_frec, regla_fechas = v_regla, fecha_inicio = v_inicio,
    mora_activa = coalesce((p ->> 'mora_activa')::boolean, cr.mora_activa),
    mora_dias_gracia = coalesce((p ->> 'mora_dias_gracia')::integer, cr.mora_dias_gracia),
    mora_tipo = coalesce(p ->> 'mora_tipo', cr.mora_tipo),
    mora_valor = coalesce((p ->> 'mora_valor')::numeric, cr.mora_valor),
    mora_tope = case when p ? 'mora_tope' then nullif(p ->> 'mora_tope', '')::bigint else cr.mora_tope end,
    notas = case when p ? 'notas' then nullif(btrim(p ->> 'notas'), '') else cr.notas end,
    titulo = case when p ? 'titulo' then nullif(btrim(p ->> 'titulo'), '') else cr.titulo end
  where id = cr.id
  returning * into cr;

  -- Plan nuevo (sin pagos, no hay nada aplicado a las cuotas viejas)
  delete from public.cuotas where credito_id = cr.id;
  insert into public.cuotas (user_id, credito_id, numero, fecha_vencimiento, valor)
  select cr.user_id, cr.id, f.numero, f.fecha, v_valor_cuota
  from public.fechas_plan(v_inicio, v_num, v_frec, v_regla) f;

  -- Desembolso con el valor y la fecha corregidos
  delete from public.movimientos_capital where credito_id = cr.id and tipo = 'desembolso';
  if v_efectivo > 0 then
    insert into public.movimientos_capital (user_id, fecha, tipo, valor, credito_id, descripcion)
    values (cr.user_id, v_inicio, 'desembolso', -v_efectivo, cr.id, 'Desembolso ' || cr.codigo);
  end if;

  return jsonb_build_object('id', cr.id, 'codigo', cr.codigo, 'consecutivo_cliente', cr.consecutivo_cliente);
end $$;

-- ------------------------------------------------------------------
-- Portal del cliente: muestra el nombre del crédito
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
        'nombre', app_private.nombre_credito(cr.titulo, cr.consecutivo_cliente),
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

-- ------------------------------------------------------------------
-- Notificaciones: usan el nombre del crédito
-- ------------------------------------------------------------------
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
           public.mora_pendiente(q, cr, v_hoy) as mora, cr.id as credito_id, cr.num_cuotas,
           app_private.nombre_credito(cr.titulo, cr.consecutivo_cliente) as nombre_credito, cl.nombre, (q.fecha_vencimiento - v_hoy) as dias
    from public.cuotas q
    join public.creditos cr on cr.id = q.credito_id
    join public.clientes cl on cl.id = cr.cliente_id
    where q.user_id = p_user and q.estado <> 'pagada' and cr.estado = 'activo'
    with no data;
  truncate _pend;
  insert into _pend
    select q.id, q.numero, q.fecha_vencimiento, q.valor - q.pagado,
           public.mora_pendiente(q, cr, v_hoy), cr.id, cr.num_cuotas,
           app_private.nombre_credito(cr.titulo, cr.consecutivo_cliente), cl.nombre, (q.fecha_vencimiento - v_hoy)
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
          '🏁 ' || nombre || ' está por terminar su ' || nombre_credito || ': la última cuota vence en '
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
          '📌 Hoy vence: ' || nombre || ' · ' || nombre_credito || ' · ' || app_private.formato_cop(saldo),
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
