-- Inversiones MG — Corregir y eliminar créditos
-- Corregir: cambia las condiciones (cliente, valor, cuota, número de cuotas, frecuencia, fechas, fecha de inicio)
--   de un crédito activo que aún no tiene pagos. El plan de cuotas se vuelve a generar completo.
-- Eliminar: borra el crédito con su plan, sus pagos y sus movimientos de caja. Si era una renovación,
--   el crédito original vuelve a quedar activo con su saldo.

-- ------------------------------------------------------------------
-- Las condiciones siguen protegidas fuera de las RPC; dentro de una RPC se pueden corregir.
-- ------------------------------------------------------------------
create or replace function app_private.proteger_credito() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app_private.en_rpc() then return new; end if;
  if new.monto <> old.monto or new.valor_cuota <> old.valor_cuota or new.num_cuotas <> old.num_cuotas
     or new.frecuencia <> old.frecuencia or new.regla_fechas <> old.regla_fechas or new.fecha_inicio <> old.fecha_inicio
     or new.cliente_id <> old.cliente_id or new.codigo <> old.codigo or new.consecutivo_cliente <> old.consecutivo_cliente
     or new.user_id <> old.user_id or new.saldo_trasladado <> old.saldo_trasladado or new.efectivo_entregado <> old.efectivo_entregado
     or new.modo_calculo <> old.modo_calculo or new.tasa_mensual is distinct from old.tasa_mensual
     or new.credito_origen_id is distinct from old.credito_origen_id then
    raise exception 'Las condiciones de un crédito no se pueden modificar después de creado' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ------------------------------------------------------------------
-- Revierte un pago: devuelve las cuotas a su estado anterior y borra el pago
-- (en cascada se van sus aplicaciones y su movimiento de caja).
-- ------------------------------------------------------------------
create or replace function app_private.revertir_pago(p_pago_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare a public.pago_aplicaciones;
begin
  for a in select * from public.pago_aplicaciones where pago_id = p_pago_id loop
    update public.cuotas set
      pagado = pagado - a.a_cuota,
      mora_cobrada = mora_cobrada - a.a_mora,
      mora_condonada = mora_condonada - a.mora_condonada,
      estado = case when pagado - a.a_cuota = valor then 'pagada' when pagado - a.a_cuota > 0 then 'parcial' else 'pendiente' end,
      pagada_at = case when pagado - a.a_cuota = valor then pagada_at else null end,
      fecha_pagada = case when pagado - a.a_cuota = valor then fecha_pagada else null end
    where id = a.cuota_id;
  end loop;
  delete from public.pagos where id = p_pago_id;
end $$;

-- ------------------------------------------------------------------
-- Corregir un crédito sin pagos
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
    notas = case when p ? 'notas' then nullif(btrim(p ->> 'notas'), '') else cr.notas end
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
-- Eliminar un crédito (con sus cuotas, pagos y movimientos)
-- ------------------------------------------------------------------
create or replace function public.eliminar_credito(p_credito_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  cr public.creditos; ori public.creditos; v_hijo public.creditos; v_pago bigint;
begin
  if auth.uid() is null then raise exception 'Sesión no válida' using errcode = '28000'; end if;
  perform app_private.iniciar_rpc();
  select * into cr from public.creditos where id = p_credito_id for update;
  if not found then raise exception 'Crédito no encontrado' using errcode = 'P0002'; end if;

  select * into v_hijo from public.creditos where credito_origen_id = cr.id limit 1;
  if found then
    raise exception 'Este crédito se renovó en el %. Elimina primero ese crédito para deshacer la renovación', v_hijo.codigo using errcode = 'P0001';
  end if;

  -- Si es una renovación, el crédito original recupera su saldo y vuelve a la cartera
  if cr.credito_origen_id is not null then
    select * into ori from public.creditos where id = cr.credito_origen_id for update;
    if found then
      select id into v_pago from public.pagos where credito_id = ori.id and metodo = 'renovacion' order by id desc limit 1;
      if v_pago is not null then perform app_private.revertir_pago(v_pago); end if;
      update public.creditos set
        estado = case when castigado_at is not null then 'castigado'
                      when exists (select 1 from public.cuotas q where q.credito_id = ori.id and q.estado <> 'pagada') then 'activo'
                      else 'finalizado' end,
        finalizado_at = case when exists (select 1 from public.cuotas q where q.credito_id = ori.id and q.estado <> 'pagada') then null else finalizado_at end
      where id = ori.id;
    end if;
  end if;

  -- En cascada: cuotas, pagos, aplicaciones, movimientos de caja y avisos del crédito
  delete from public.creditos where id = cr.id;
  return jsonb_build_object('id', cr.id, 'codigo', cr.codigo, 'credito_origen_id', cr.credito_origen_id);
end $$;

revoke execute on function public.editar_credito(bigint, jsonb), public.eliminar_credito(bigint) from public, anon;
grant execute on function public.editar_credito(bigint, jsonb), public.eliminar_credito(bigint) to authenticated;
revoke execute on function app_private.revertir_pago(bigint) from public, anon;
grant execute on function app_private.revertir_pago(bigint) to authenticated;
