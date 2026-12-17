-- Inversiones MG — Funciones de negocio y RPC atómicas
-- Las RPC son security invoker (respetan RLS) y cada una corre en una sola transacción.
-- Su lógica es la misma de js/core (schedule.js, mora.js, payments.js).

-- ------------------------------------------------------------------
-- Contexto RPC: las tablas de dinero solo se escriben desde las funciones
-- ------------------------------------------------------------------
create or replace function app_private.en_rpc() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.rpc', true), '') = 'on'
$$;

create or replace function app_private.iniciar_rpc() returns void
language sql volatile set search_path = '' as $$
  select set_config('app.rpc', 'on', true);
$$;

alter policy cuotas_insert on public.cuotas with check (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy cuotas_update on public.cuotas using (user_id = (select auth.uid()) and app_private.en_rpc()) with check (user_id = (select auth.uid()));
alter policy cuotas_delete on public.cuotas using (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy pagos_insert on public.pagos with check (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy pagos_update on public.pagos using (user_id = (select auth.uid()) and app_private.en_rpc()) with check (user_id = (select auth.uid()));
alter policy pagos_delete on public.pagos using (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy pago_aplicaciones_insert on public.pago_aplicaciones with check (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy pago_aplicaciones_update on public.pago_aplicaciones using (user_id = (select auth.uid()) and app_private.en_rpc()) with check (user_id = (select auth.uid()));
alter policy pago_aplicaciones_delete on public.pago_aplicaciones using (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy creditos_insert on public.creditos with check (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy creditos_delete on public.creditos using (user_id = (select auth.uid()) and app_private.en_rpc());
alter policy movimientos_capital_insert on public.movimientos_capital
  with check (user_id = (select auth.uid()) and (tipo in ('aporte', 'retiro', 'ajuste') or app_private.en_rpc()));
alter policy movimientos_capital_update on public.movimientos_capital
  using (user_id = (select auth.uid()) and (tipo in ('aporte', 'retiro', 'ajuste') or app_private.en_rpc()))
  with check (user_id = (select auth.uid()) and (tipo in ('aporte', 'retiro', 'ajuste') or app_private.en_rpc()));
alter policy movimientos_capital_delete on public.movimientos_capital
  using (user_id = (select auth.uid()) and (tipo in ('aporte', 'retiro', 'ajuste') or app_private.en_rpc()));

-- El estado del crédito solo cambia mediante las RPC
create or replace function app_private.proteger_estado_credito() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.estado is distinct from old.estado or new.castigado_at is distinct from old.castigado_at
      or new.finalizado_at is distinct from old.finalizado_at or new.nota_castigo is distinct from old.nota_castigo)
     and not app_private.en_rpc() then
    raise exception 'El estado del crédito solo cambia al registrar pagos, renovar o castigar' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger creditos_proteger_estado before update on public.creditos
  for each row execute function app_private.proteger_estado_credito();

-- ------------------------------------------------------------------
-- Fechas del plan (igual a js/core/schedule.js)
-- ------------------------------------------------------------------
create or replace function public.dias_periodo(p_frecuencia text) returns integer
language sql immutable set search_path = '' as $$
  select case p_frecuencia when 'diaria' then 1 when 'semanal' then 7 when 'quincenal' then 15 when 'mensual' then 30 end
$$;

create or replace function app_private.ultimo_dia(p_y integer, p_m integer) returns integer
language sql immutable set search_path = '' as $$
  select extract(day from (make_date(p_y, p_m, 1) + interval '1 month' - interval '1 day'))::integer
$$;

create or replace function public.fechas_plan(p_inicio date, p_n integer, p_frecuencia text, p_regla text)
returns table (numero integer, fecha date)
language plpgsql immutable set search_path = '' as $$
declare
  k integer; d integer; a integer; b integer; y integer; m integer; t integer; yy integer; mm integer;
  segunda boolean; dia integer;
begin
  if p_n is null or p_n < 1 then raise exception 'El número de cuotas debe ser mayor que cero' using errcode = 'P0001'; end if;
  if public.dias_periodo(p_frecuencia) is null then raise exception 'Frecuencia inválida' using errcode = 'P0001'; end if;

  if coalesce(p_regla, 'dias_exactos') <> 'mismo_dia_mes' or p_frecuencia not in ('mensual', 'quincenal') then
    for k in 1..p_n loop
      numero := k; fecha := p_inicio + k * public.dias_periodo(p_frecuencia); return next;
    end loop;
    return;
  end if;

  y := extract(year from p_inicio)::integer; m := extract(month from p_inicio)::integer; d := extract(day from p_inicio)::integer;
  if p_frecuencia = 'mensual' then
    for k in 1..p_n loop
      t := (m - 1) + k; yy := y + t / 12; mm := t % 12 + 1;
      numero := k; fecha := make_date(yy, mm, least(d, app_private.ultimo_dia(yy, mm))); return next;
    end loop;
    return;
  end if;

  -- Quincenal, mismo día: anclas a y a + 15
  a := case when d <= 15 then d else d - 15 end; b := a + 15;
  yy := y; mm := m; segunda := d > 15;
  for k in 1..p_n loop
    if segunda then
      mm := mm + 1; if mm > 12 then mm := 1; yy := yy + 1; end if; segunda := false;
    else
      segunda := true;
    end if;
    dia := case when segunda then b else a end;
    numero := k; fecha := make_date(yy, mm, least(dia, app_private.ultimo_dia(yy, mm))); return next;
  end loop;
end $$;

-- ------------------------------------------------------------------
-- Mora (igual a js/core/mora.js)
-- ------------------------------------------------------------------
create or replace function public.mora_devengada(c public.cuotas, cr public.creditos, p_fecha date) returns bigint
language sql immutable set search_path = '' as $$
  select case
    when not cr.mora_activa or c.pagado >= c.valor then 0::bigint
    else least(
      coalesce(cr.mora_tope, 9223372036854775807),
      round(
        greatest(0, (p_fecha - c.fecha_vencimiento) - greatest(0, cr.mora_dias_gracia))::numeric
        * case when cr.mora_tipo = 'porcentaje' then (c.valor - c.pagado) * cr.mora_valor / 100 else cr.mora_valor end
      )
    )::bigint
  end
$$;

create or replace function public.mora_pendiente(c public.cuotas, cr public.creditos, p_fecha date) returns bigint
language sql immutable set search_path = '' as $$
  select case when c.pagado >= c.valor then 0::bigint
    else greatest(0, public.mora_devengada(c, cr, p_fecha) - c.mora_cobrada - c.mora_condonada) end
$$;

-- ------------------------------------------------------------------
-- Aplicación de un pago (interna, compartida por registrar_pago y renovar_credito)
-- ------------------------------------------------------------------
create or replace function app_private.aplicar_pago(
  p_credito_id bigint, p_valor bigint, p_fecha date, p_metodo text, p_nota text, p_condonar bigint, p_tipo_mov text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  cr public.creditos;
  c public.cuotas;
  v_pago_id bigint;
  v_total numeric;
  v_pagado_antes bigint;
  v_saldo_total bigint;
  v_mora_total bigint;
  v_condonar bigint;
  v_resto bigint;
  v_cond_resto bigint;
  v_mora bigint; v_cond bigint; v_a_mora bigint; v_a_cuota bigint; v_saldo bigint; v_cap bigint; v_nuevo bigint;
  v_apps jsonb := '[]'::jsonb;
  v_finalizado boolean := false;
begin
  perform app_private.iniciar_rpc();
  select * into cr from public.creditos where id = p_credito_id for update;
  if not found then raise exception 'Crédito no encontrado' using errcode = 'P0002'; end if;
  if cr.estado not in ('activo', 'castigado') then
    raise exception 'Este crédito está %; no admite pagos', cr.estado using errcode = 'P0001';
  end if;
  if p_valor is null or p_valor <= 0 then raise exception 'El valor del pago debe ser mayor que cero' using errcode = 'P0001'; end if;
  if p_fecha is null then raise exception 'La fecha del pago es obligatoria' using errcode = 'P0001'; end if;
  if p_fecha > public.hoy_bogota() then raise exception 'La fecha del pago no puede ser futura' using errcode = 'P0001'; end if;
  if p_fecha < cr.fecha_inicio then raise exception 'La fecha del pago no puede ser anterior al inicio del crédito' using errcode = 'P0001'; end if;

  select coalesce(sum(q.valor - q.pagado), 0), coalesce(sum(public.mora_pendiente(q, cr, p_fecha)), 0)
    into v_saldo_total, v_mora_total
  from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada';

  if v_saldo_total = 0 then raise exception 'Este crédito no tiene cuotas pendientes' using errcode = 'P0001'; end if;
  v_condonar := least(greatest(coalesce(p_condonar, 0), 0), v_mora_total);
  if p_valor > v_saldo_total + v_mora_total - v_condonar then
    raise exception 'El pago supera lo que debe. No se permiten abonos a capital' using errcode = 'P0001';
  end if;

  insert into public.pagos (user_id, credito_id, fecha_pago, valor_total, mora_condonada, metodo, nota)
  values (cr.user_id, cr.id, p_fecha, p_valor, v_condonar, p_metodo, nullif(btrim(p_nota), ''))
  returning id into v_pago_id;

  select coalesce(sum(q.pagado), 0) into v_pagado_antes from public.cuotas q where q.credito_id = cr.id;
  v_total := cr.valor_cuota::numeric * cr.num_cuotas;
  v_resto := p_valor;
  v_cond_resto := v_condonar;

  for c in select * from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada' order by q.numero for update loop
    exit when v_resto = 0 and v_cond_resto = 0;
    v_mora := public.mora_pendiente(c, cr, p_fecha);
    v_cond := least(v_cond_resto, v_mora);
    v_cond_resto := v_cond_resto - v_cond;
    v_a_mora := least(v_resto, v_mora - v_cond);
    v_resto := v_resto - v_a_mora;
    v_saldo := c.valor - c.pagado;
    v_a_cuota := least(v_resto, v_saldo);
    v_resto := v_resto - v_a_cuota;

    if v_a_mora + v_a_cuota + v_cond > 0 then
      -- Porción de capital con redondeo acumulado: al terminar suma exactamente el monto
      v_cap := (div((v_pagado_antes + v_a_cuota)::numeric * cr.monto, v_total) - div(v_pagado_antes::numeric * cr.monto, v_total))::bigint;
      v_pagado_antes := v_pagado_antes + v_a_cuota;
      v_nuevo := c.pagado + v_a_cuota;

      insert into public.pago_aplicaciones (user_id, pago_id, credito_id, cuota_id, a_cuota, a_mora, mora_condonada, porcion_capital, porcion_ganancia)
      values (cr.user_id, v_pago_id, cr.id, c.id, v_a_cuota, v_a_mora, v_cond, v_cap, v_a_cuota - v_cap);

      update public.cuotas set
        pagado = v_nuevo,
        mora_cobrada = mora_cobrada + v_a_mora,
        mora_condonada = mora_condonada + v_cond,
        estado = case when v_nuevo = valor then 'pagada' when v_nuevo > 0 then 'parcial' else 'pendiente' end,
        pagada_at = case when v_nuevo = valor then now() else null end,
        fecha_pagada = case when v_nuevo = valor then p_fecha else null end
      where id = c.id;

      v_apps := v_apps || jsonb_build_object('cuota_id', c.id, 'numero', c.numero, 'a_cuota', v_a_cuota, 'a_mora', v_a_mora,
        'mora_condonada', v_cond, 'porcion_capital', v_cap, 'completa', v_nuevo = c.valor);
    end if;
  end loop;

  insert into public.movimientos_capital (user_id, fecha, tipo, valor, credito_id, pago_id, descripcion)
  values (cr.user_id, p_fecha, p_tipo_mov, p_valor, cr.id, v_pago_id,
          case when p_tipo_mov = 'recaudo' then 'Pago ' || cr.codigo else 'Renovación ' || cr.codigo end);

  if not exists (select 1 from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada') and p_metodo <> 'renovacion' then
    update public.creditos set estado = 'finalizado', finalizado_at = now() where id = cr.id;
    v_finalizado := true;
  end if;

  return jsonb_build_object('pago_id', v_pago_id, 'finalizado', v_finalizado, 'aplicaciones', v_apps, 'mora_condonada', v_condonar);
end $$;

-- ------------------------------------------------------------------
-- Inserción de un crédito con su plan (interna)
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
    credito_origen_id, saldo_trasladado, efectivo_entregado, visibilidad, notas
  ) values (
    v_uid, p_cliente_id, v_consec, v_codigo, p_monto, coalesce(p ->> 'modo_calculo', 'cuota'),
    nullif(p ->> 'tasa_mensual', '')::numeric, v_valor_cuota, v_num, v_frec, v_regla, v_inicio,
    coalesce((p ->> 'mora_activa')::boolean, false), coalesce((p ->> 'mora_dias_gracia')::integer, 0),
    coalesce(p ->> 'mora_tipo', 'fijo'), coalesce((p ->> 'mora_valor')::numeric, 0), nullif(p ->> 'mora_tope', '')::bigint,
    p_origen, p_trasladado, p_efectivo, coalesce(p -> 'visibilidad', '{}'::jsonb), nullif(btrim(p ->> 'notas'), '')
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
-- RPC públicas
-- ------------------------------------------------------------------

-- Crea ajustes y plantillas por defecto si faltan (se llama al iniciar sesión)
create or replace function public.asegurar_datos_iniciales() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sesión no válida' using errcode = '28000'; end if;
  insert into public.ajustes (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  insert into public.plantillas (user_id, clave, nombre, cuerpo, emoji, orden, es_sistema)
  select auth.uid(), s.clave, s.nombre, s.cuerpo, s.emoji, s.orden, true
  from public.plantillas_sistema s
  where not exists (select 1 from public.plantillas p where p.user_id = auth.uid() and p.clave = s.clave);
end $$;

create or replace function public.restaurar_plantilla(p_clave text) returns public.plantillas
language plpgsql security invoker set search_path = '' as $$
declare r public.plantillas;
begin
  update public.plantillas p set nombre = s.nombre, cuerpo = s.cuerpo, emoji = s.emoji
  from public.plantillas_sistema s
  where p.clave = s.clave and p.clave = p_clave and p.user_id = auth.uid()
  returning p.* into r;
  if r.id is null then raise exception 'Esta plantilla no tiene una versión original' using errcode = 'P0002'; end if;
  return r;
end $$;

create or replace function public.crear_credito(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_monto bigint := (p ->> 'monto')::bigint;
  cr public.creditos;
begin
  if v_monto is null or v_monto <= 0 then raise exception 'El valor prestado debe ser mayor que cero' using errcode = 'P0001'; end if;
  cr := app_private.insertar_credito(p, (p ->> 'cliente_id')::bigint, v_monto, 0, v_monto, null);
  return jsonb_build_object('id', cr.id, 'codigo', cr.codigo, 'consecutivo_cliente', cr.consecutivo_cliente);
end $$;

create or replace function public.registrar_pago(
  p_credito_id bigint, p_valor bigint, p_fecha date, p_metodo text, p_nota text default null, p_mora_condonar bigint default 0
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if p_metodo is null or p_metodo not in ('efectivo', 'transferencia', 'nequi', 'daviplata', 'otro') then
    raise exception 'Método de pago inválido' using errcode = 'P0001';
  end if;
  return app_private.aplicar_pago(p_credito_id, p_valor, p_fecha, p_metodo, p_nota, p_mora_condonar, 'recaudo');
end $$;

create or replace function public.deshacer_pago(p_pago_id bigint) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  pg public.pagos; cr public.creditos; a public.pago_aplicaciones; v_nuevo bigint;
begin
  perform app_private.iniciar_rpc();
  select * into pg from public.pagos where id = p_pago_id for update;
  if not found then raise exception 'Pago no encontrado' using errcode = 'P0002'; end if;
  if pg.metodo = 'renovacion' then raise exception 'El pago interno de una renovación no se puede deshacer' using errcode = 'P0001'; end if;
  if pg.created_at < now() - interval '30 days' then
    raise exception 'Solo se pueden deshacer pagos registrados en los últimos 30 días' using errcode = 'P0001';
  end if;
  select * into cr from public.creditos where id = pg.credito_id for update;
  if exists (select 1 from public.pagos where credito_id = pg.credito_id and id > pg.id) then
    raise exception 'Solo puedes deshacer el último pago de este crédito' using errcode = 'P0001';
  end if;
  if cr.estado = 'renovado' then raise exception 'Este crédito ya fue renovado' using errcode = 'P0001'; end if;

  for a in select * from public.pago_aplicaciones where pago_id = pg.id loop
    update public.cuotas set
      pagado = pagado - a.a_cuota,
      mora_cobrada = mora_cobrada - a.a_mora,
      mora_condonada = mora_condonada - a.mora_condonada,
      estado = case when pagado - a.a_cuota = valor then 'pagada' when pagado - a.a_cuota > 0 then 'parcial' else 'pendiente' end,
      pagada_at = case when pagado - a.a_cuota = valor then pagada_at else null end,
      fecha_pagada = case when pagado - a.a_cuota = valor then fecha_pagada else null end
    where id = a.cuota_id;
  end loop;

  delete from public.pagos where id = pg.id; -- borra en cascada aplicaciones y movimiento de capital

  if cr.estado = 'finalizado' then
    update public.creditos set estado = case when castigado_at is not null then 'castigado' else 'activo' end, finalizado_at = null
    where id = cr.id;
  end if;
  return jsonb_build_object('pago_id', pg.id, 'credito_id', cr.id);
end $$;

create or replace function public.renovar_credito(
  p_credito_id bigint, p_efectivo bigint, p_incluir_mora boolean, p jsonb
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  cr public.creditos; nuevo public.creditos;
  v_hoy date := public.hoy_bogota();
  v_saldo bigint; v_mora bigint; v_trasl bigint; v_ef bigint := greatest(coalesce(p_efectivo, 0), 0);
begin
  perform app_private.iniciar_rpc();
  select * into cr from public.creditos where id = p_credito_id for update;
  if not found then raise exception 'Crédito no encontrado' using errcode = 'P0002'; end if;
  if cr.estado <> 'activo' then raise exception 'Solo se pueden renovar créditos activos' using errcode = 'P0001'; end if;
  if cr.fecha_inicio > v_hoy then raise exception 'No se puede renovar un crédito que aún no inicia' using errcode = 'P0001'; end if;

  select coalesce(sum(q.valor - q.pagado), 0), coalesce(sum(public.mora_pendiente(q, cr, v_hoy)), 0)
    into v_saldo, v_mora
  from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada';
  if v_saldo = 0 then raise exception 'Este crédito no tiene saldo pendiente para renovar' using errcode = 'P0001'; end if;
  v_trasl := v_saldo + case when coalesce(p_incluir_mora, false) then v_mora else 0 end;

  -- Si el cliente calculó la cuota con otro saldo (p. ej. cambió la mora), se rechaza para no crear un plan equivocado
  if (p ? 'monto') and (p ->> 'monto')::bigint <> v_trasl + v_ef then
    raise exception 'El saldo del crédito cambió. Vuelve a calcular la renovación' using errcode = 'P0001';
  end if;

  -- 1) Saldar el crédito original con un pago interno de renovación
  perform app_private.aplicar_pago(cr.id, v_trasl, v_hoy, 'renovacion', 'Renovación',
    case when coalesce(p_incluir_mora, false) then 0 else v_mora end, 'renovacion_entrada');
  update public.creditos set estado = 'renovado', finalizado_at = now() where id = cr.id;

  -- 2) Crédito nuevo: saldo trasladado + efectivo nuevo
  nuevo := app_private.insertar_credito(p, cr.cliente_id, v_trasl + v_ef, v_trasl, v_ef, cr.id);
  insert into public.movimientos_capital (user_id, fecha, tipo, valor, credito_id, descripcion)
  values (nuevo.user_id, v_hoy, 'renovacion_salida', -v_trasl, nuevo.id, 'Saldo trasladado de ' || cr.codigo);

  return jsonb_build_object('id', nuevo.id, 'codigo', nuevo.codigo, 'consecutivo_cliente', nuevo.consecutivo_cliente,
    'saldo_trasladado', v_trasl, 'efectivo', v_ef);
end $$;

create or replace function public.castigar_credito(p_credito_id bigint, p_nota text) returns void
language plpgsql security invoker set search_path = '' as $$
declare cr public.creditos;
begin
  perform app_private.iniciar_rpc();
  select * into cr from public.creditos where id = p_credito_id for update;
  if not found then raise exception 'Crédito no encontrado' using errcode = 'P0002'; end if;
  if cr.estado <> 'activo' then raise exception 'Solo se pueden castigar créditos activos' using errcode = 'P0001'; end if;
  if char_length(btrim(coalesce(p_nota, ''))) < 3 then raise exception 'Escribe una nota que explique el castigo' using errcode = 'P0001'; end if;
  update public.creditos set estado = 'castigado', castigado_at = now(), nota_castigo = btrim(p_nota) where id = cr.id;
end $$;

create or replace function public.reactivar_credito(p_credito_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare cr public.creditos;
begin
  perform app_private.iniciar_rpc();
  select * into cr from public.creditos where id = p_credito_id for update;
  if not found then raise exception 'Crédito no encontrado' using errcode = 'P0002'; end if;
  if cr.estado <> 'castigado' then raise exception 'Solo se pueden reactivar créditos castigados' using errcode = 'P0001'; end if;
  update public.creditos set
    estado = case when exists (select 1 from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada') then 'activo' else 'finalizado' end,
    finalizado_at = case when exists (select 1 from public.cuotas q where q.credito_id = cr.id and q.estado <> 'pagada') then null else now() end,
    castigado_at = null, nota_castigo = null
  where id = cr.id;
end $$;

create or replace function public.regenerar_token_portal(p_cliente_id bigint) returns text
language plpgsql security invoker set search_path = '' as $$
declare v text;
begin
  update public.clientes set portal_token = public.nuevo_token() where id = p_cliente_id returning portal_token into v;
  if v is null then raise exception 'Cliente no encontrado' using errcode = 'P0002'; end if;
  return v;
end $$;

-- Avanza (nunca retrocede) la secuencia de id de una tabla hasta su máximo
create or replace function app_private.avanzar_secuencia(p_tabla text) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_seq text := pg_get_serial_sequence('public.' || p_tabla, 'id'); v_max bigint;
begin
  execute format('select coalesce(max(id), 0) from public.%I', p_tabla) into v_max;
  perform setval(v_seq, greatest(coalesce(pg_sequence_last_value(v_seq::regclass), 1), v_max, 1));
end $$;

-- ------------------------------------------------------------------
-- Respaldo: importar (reemplaza todos los datos del usuario, en una sola transacción)
-- ------------------------------------------------------------------
create or replace function public.importar_respaldo(p jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  t text;
  v_cont jsonb := '{}'::jsonb;
  v_n integer;
begin
  if v_uid is null then raise exception 'Sesión no válida' using errcode = '28000'; end if;
  if p ->> 'app' is distinct from 'inversiones-mg' or (p ->> 'version')::integer is distinct from 1 then
    raise exception 'El archivo no es un respaldo válido de Inversiones MG' using errcode = 'P0001';
  end if;
  foreach t in array array['clientes', 'creditos', 'cuotas', 'pagos', 'pago_aplicaciones', 'movimientos_capital', 'plantillas'] loop
    if jsonb_typeof(p -> 'tablas' -> t) is distinct from 'array' then
      raise exception 'Al respaldo le falta la tabla %', t using errcode = 'P0001';
    end if;
  end loop;
  perform app_private.iniciar_rpc();

  -- Borrar datos actuales del usuario (en orden de dependencias)
  delete from public.notificaciones_log where user_id = v_uid;
  delete from public.movimientos_capital where user_id = v_uid;
  delete from public.pago_aplicaciones where user_id = v_uid;
  delete from public.pagos where user_id = v_uid;
  delete from public.cuotas where user_id = v_uid;
  update public.creditos set credito_origen_id = null where user_id = v_uid;
  delete from public.creditos where user_id = v_uid;
  delete from public.clientes where user_id = v_uid;
  delete from public.plantillas where user_id = v_uid;

  insert into public.clientes select (jsonb_populate_record(null::public.clientes, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'clientes') x;
  -- Un solo INSERT: las llaves foráneas entre créditos (renovaciones) se verifican al final de la sentencia
  insert into public.creditos select (jsonb_populate_record(null::public.creditos, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'creditos') x order by (x ->> 'id')::bigint;
  insert into public.cuotas select (jsonb_populate_record(null::public.cuotas, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'cuotas') x;
  insert into public.pagos select (jsonb_populate_record(null::public.pagos, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'pagos') x;
  insert into public.pago_aplicaciones select (jsonb_populate_record(null::public.pago_aplicaciones, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'pago_aplicaciones') x;
  insert into public.movimientos_capital select (jsonb_populate_record(null::public.movimientos_capital, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'movimientos_capital') x;
  insert into public.plantillas select (jsonb_populate_record(null::public.plantillas, x || jsonb_build_object('user_id', v_uid))).*
    from jsonb_array_elements(p -> 'tablas' -> 'plantillas') x;
  if jsonb_typeof(p -> 'tablas' -> 'ajustes') = 'array' and jsonb_array_length(p -> 'tablas' -> 'ajustes') > 0 then
    delete from public.ajustes where user_id = v_uid;
    insert into public.ajustes select (jsonb_populate_record(null::public.ajustes, (p -> 'tablas' -> 'ajustes' -> 0) || jsonb_build_object('user_id', v_uid))).*;
  end if;

  -- Ajustar secuencias para que los próximos id no choquen
  perform app_private.avanzar_secuencia('clientes');
  perform app_private.avanzar_secuencia('creditos');
  perform app_private.avanzar_secuencia('cuotas');
  perform app_private.avanzar_secuencia('pagos');
  perform app_private.avanzar_secuencia('pago_aplicaciones');
  perform app_private.avanzar_secuencia('movimientos_capital');
  perform app_private.avanzar_secuencia('plantillas');

  foreach t in array array['clientes', 'creditos', 'cuotas', 'pagos', 'movimientos_capital'] loop
    v_cont := v_cont || jsonb_build_object(t, jsonb_array_length(p -> 'tablas' -> t));
  end loop;
  perform public.asegurar_datos_iniciales();
  return v_cont;
end $$;

-- ------------------------------------------------------------------
-- Permisos de ejecución
-- ------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.asegurar_datos_iniciales(), public.restaurar_plantilla(text), public.crear_credito(jsonb),
  public.registrar_pago(bigint, bigint, date, text, text, bigint), public.deshacer_pago(bigint),
  public.renovar_credito(bigint, bigint, boolean, jsonb), public.castigar_credito(bigint, text),
  public.reactivar_credito(bigint), public.regenerar_token_portal(bigint), public.importar_respaldo(jsonb),
  public.hoy_bogota(), public.nuevo_token(), public.dias_periodo(text), public.fechas_plan(date, integer, text, text),
  public.mora_devengada(public.cuotas, public.creditos, date), public.mora_pendiente(public.cuotas, public.creditos, date)
to authenticated;
revoke execute on all functions in schema app_private from public, anon;
grant execute on all functions in schema app_private to authenticated;
