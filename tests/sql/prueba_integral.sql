-- Inversiones MG — Prueba integral de la base de datos.
-- Crea dos usuarios de prueba, un crédito, pagos parciales y múltiples, mora, condonación,
-- deshacer, renovación, castigo, recuperación, finalización, RLS y portal.
-- TODO se revierte al final: el bloque termina con una excepción "PRUEBAS OK" a propósito.
-- Ejecutar con un rol administrador (SQL Editor del dashboard o la API de administración).

do $prueba$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  v_hoy date := public.hoy_bogota();
  v_ini date := public.hoy_bogota() - 150;
  v_cliente bigint; v_token text; v_cr jsonb; v_cr_id bigint; v_cr2_id bigint; v_cr3_id bigint;
  v_r jsonb; v_pago_ult bigint; v_n bigint; v_caja bigint; v_txt text; v_ok boolean;
  q public.cuotas; cr public.creditos;
  v_cap bigint; v_gan bigint; v_portal jsonb;
  v_venc date[];
  pasos text[] := '{}';
begin
  -- Usuarios de prueba
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prueba1-' || u1 || '@test.invalid', '', now(), now(), now(), '{}', '{}'),
         (u2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prueba2-' || u2 || '@test.invalid', '', now(), now(), now(), '{}', '{}');

  -- Actuar como el usuario 1
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  perform public.asegurar_datos_iniciales();
  select count(*) into v_n from public.plantillas;
  assert v_n = 7, 'deben existir 7 plantillas por defecto, hay ' || v_n;
  pasos := array_append(pasos, ('datos iniciales')::text);

  insert into public.movimientos_capital (fecha, tipo, valor, descripcion) values (v_ini - 1, 'aporte', 5000000, 'Capital inicial');
  insert into public.clientes (nombre, telefono, documento, direccion) values ('Ana Pérez', '+573001234567', '1020304050', 'Calle 1 # 2-3')
    returning id, portal_token into v_cliente, v_token;
  assert char_length(v_token) = 43, 'token del portal de 43 caracteres';

  -- Crédito: $600.000, 8 × $150.000 mensual, mora 1 día de gracia y $5.000 fijos
  v_cr := public.crear_credito(jsonb_build_object('cliente_id', v_cliente, 'monto', 600000, 'modo_calculo', 'cuota',
    'valor_cuota', 150000, 'num_cuotas', 8, 'frecuencia', 'mensual', 'regla_fechas', 'dias_exactos', 'fecha_inicio', v_ini,
    'mora_activa', true, 'mora_dias_gracia', 1, 'mora_tipo', 'fijo', 'mora_valor', 5000));
  v_cr_id := (v_cr ->> 'id')::bigint;
  assert v_cr ->> 'codigo' = 'MG-0001', 'código MG-0001';
  assert (v_cr ->> 'consecutivo_cliente')::int = 1, 'Crédito 1';
  select array_agg(fecha_vencimiento order by numero) into v_venc from public.cuotas where credito_id = v_cr_id;
  assert array_length(v_venc, 1) = 8 and v_venc[1] = v_ini + 30 and v_venc[8] = v_ini + 240, 'fechas con días exactos';
  select sum(valor) into v_caja from public.movimientos_capital;
  assert v_caja = 4400000, 'caja tras desembolso = 4.400.000, es ' || v_caja;
  pasos := array_append(pasos, ('crear crédito')::text);

  -- Fechas del plan: casos obligatorios
  assert (select array_agg(fecha order by numero) from public.fechas_plan('2026-11-15', 8, 'mensual', 'dias_exactos'))
    = array['2026-12-15','2027-01-14','2027-02-13','2027-03-15','2027-04-14','2027-05-14','2027-06-13','2027-07-13']::date[], 'fechas 15 nov 2026';
  assert (select array_agg(fecha order by numero) from public.fechas_plan('2027-01-31', 3, 'mensual', 'mismo_dia_mes'))
    = array['2027-02-28','2027-03-31','2027-04-30']::date[], 'mismo día 31 ene 2027';
  assert (select array_agg(fecha order by numero) from public.fechas_plan('2027-01-15', 4, 'quincenal', 'mismo_dia_mes'))
    = array['2027-01-30','2027-02-15','2027-02-28','2027-03-15']::date[], 'quincenal mismo día';
  pasos := array_append(pasos, ('fechas')::text);

  -- Pago parcial
  v_r := public.registrar_pago(v_cr_id, 100000, v_venc[1], 'efectivo', 'abono');
  select * into q from public.cuotas where credito_id = v_cr_id and numero = 1;
  assert q.estado = 'parcial' and q.pagado = 100000, 'cuota 1 parcial';
  assert (v_r -> 'aplicaciones' -> 0 ->> 'porcion_capital')::bigint = 50000, 'porción capital 50 %';
  pasos := array_append(pasos, ('pago parcial')::text);

  -- Pago múltiple: completa cuota 1 y paga cuota 2
  v_r := public.registrar_pago(v_cr_id, 200000, v_venc[1], 'nequi');
  assert jsonb_array_length(v_r -> 'aplicaciones') = 2, 'dos aplicaciones';
  assert (select count(*) from public.cuotas where credito_id = v_cr_id and estado = 'pagada') = 2, 'dos cuotas pagadas';
  pasos := array_append(pasos, ('pago múltiple')::text);

  -- Sobrepago rechazado
  v_ok := false;
  begin
    perform public.registrar_pago(v_cr_id, 5000000, v_hoy, 'efectivo');
  exception when others then
    v_ok := sqlerrm like 'El pago supera lo que debe%';
  end;
  assert v_ok, 'sobrepago rechazado';
  -- Fecha futura rechazada
  v_ok := false;
  begin perform public.registrar_pago(v_cr_id, 1000, v_hoy + 1, 'efectivo'); exception when others then v_ok := true; end;
  assert v_ok, 'pago con fecha futura rechazado';
  pasos := array_append(pasos, ('rechazo sobrepago')::text);

  -- Mora con gracia: 3 días de atraso en cuota 3 → 2 días cobrables × $5.000
  select public.mora_pendiente(c, k, v_venc[3] + 3) into v_n from public.cuotas c, public.creditos k
    where c.credito_id = v_cr_id and c.numero = 3 and k.id = v_cr_id;
  assert v_n = 10000, 'mora 10.000, es ' || v_n;
  v_r := public.registrar_pago(v_cr_id, 160000, v_venc[3] + 3, 'efectivo');
  select * into q from public.cuotas where credito_id = v_cr_id and numero = 3;
  assert q.estado = 'pagada' and q.mora_cobrada = 10000, 'cuota 3 pagada con mora cobrada';
  pasos := array_append(pasos, ('mora')::text);

  -- Condonación total de la mora de la cuota 4 (5 días → 4 cobrables = $20.000)
  v_r := public.registrar_pago(v_cr_id, 150000, v_venc[4] + 5, 'transferencia', null, 20000);
  select * into q from public.cuotas where credito_id = v_cr_id and numero = 4;
  assert q.estado = 'pagada' and q.mora_condonada = 20000 and q.mora_cobrada = 0, 'condonación';
  v_pago_ult := (v_r ->> 'pago_id')::bigint;
  pasos := array_append(pasos, ('condonación')::text);

  -- Deshacer: solo el último pago
  v_ok := false;
  begin
    perform public.deshacer_pago((select min(id) from public.pagos where credito_id = v_cr_id));
  exception when others then v_ok := sqlerrm like 'Solo puedes deshacer el último pago%';
  end;
  assert v_ok, 'no se deshace un pago anterior';
  perform public.deshacer_pago(v_pago_ult);
  select * into q from public.cuotas where credito_id = v_cr_id and numero = 4;
  assert q.estado = 'pendiente' and q.pagado = 0 and q.mora_condonada = 0, 'deshacer revierte la cuota';
  assert not exists (select 1 from public.movimientos_capital where pago_id = v_pago_ult), 'deshacer revierte el movimiento';
  pasos := array_append(pasos, ('deshacer')::text);

  -- No se puede escribir directamente en tablas de dinero
  -- (en producción cada petición es su propia transacción; aquí se limpia la marca de RPC a mano)
  perform set_config('app.rpc', '', true);
  v_ok := false;
  begin update public.cuotas set pagado = valor, estado = 'pagada' where credito_id = v_cr_id and numero = 8;
        get diagnostics v_n = row_count; v_ok := v_n = 0;
  exception when others then v_ok := true; end;
  assert v_ok, 'cuotas no editables fuera de las RPC';
  v_ok := false;
  begin update public.creditos set monto = 1 where id = v_cr_id; exception when others then v_ok := true; end;
  assert v_ok, 'condiciones del crédito protegidas';
  v_ok := false;
  begin update public.creditos set estado = 'finalizado' where id = v_cr_id; exception when others then v_ok := true; end;
  assert v_ok, 'estado protegido';
  update public.creditos set mora_valor = 6000, notas = 'Editado' where id = v_cr_id; -- permitido
  update public.creditos set mora_valor = 5000 where id = v_cr_id;
  pasos := array_append(pasos, ('protecciones')::text);

  -- Renovación: saldo de cuotas 4..8 (5 × 150.000) sin mora + $200.000 nuevos
  select sum(valor) into v_caja from public.movimientos_capital;
  v_r := public.renovar_credito(v_cr_id, 200000, false, jsonb_build_object('monto', 950000, 'modo_calculo', 'cuota',
    'valor_cuota', 200000, 'num_cuotas', 8, 'frecuencia', 'quincenal', 'fecha_inicio', v_hoy, 'mora_activa', false));
  v_cr2_id := (v_r ->> 'id')::bigint;
  select * into cr from public.creditos where id = v_cr_id;
  assert cr.estado = 'renovado', 'original renovado';
  assert not exists (select 1 from public.cuotas where credito_id = v_cr_id and estado <> 'pagada'), 'cuotas originales saldadas';
  select * into cr from public.creditos where id = v_cr2_id;
  assert cr.monto = 950000 and cr.saldo_trasladado = 750000 and cr.efectivo_entregado = 200000 and cr.credito_origen_id = v_cr_id, 'crédito nuevo';
  assert cr.codigo = 'MG-0002' and cr.consecutivo_cliente = 2, 'Crédito 2 MG-0002';
  assert (select sum(valor) from public.movimientos_capital) = v_caja - 200000, 'solo el efectivo nuevo sale de la caja';
  select sum(porcion_capital) into v_cap from public.pago_aplicaciones where credito_id = v_cr_id;
  assert v_cap = 600000, 'capital recuperado del original = monto exacto, es ' || v_cap;
  pasos := array_append(pasos, ('renovación')::text);

  -- Renovación con saldo cambiado se rechaza
  v_ok := false;
  begin
    perform public.renovar_credito(v_cr2_id, 0, false, jsonb_build_object('monto', 1, 'valor_cuota', 1000, 'num_cuotas', 1, 'frecuencia', 'mensual'));
  exception when others then v_ok := sqlerrm like 'El saldo del crédito cambió%';
  end;
  assert v_ok, 'renovación con monto desactualizado rechazada';

  -- Castigo, recuperación y reactivación
  v_ok := false;
  begin perform public.castigar_credito(v_cr2_id, ''); exception when others then v_ok := true; end;
  assert v_ok, 'castigo exige nota';
  perform public.castigar_credito(v_cr2_id, 'No responde');
  assert (select estado from public.creditos where id = v_cr2_id) = 'castigado', 'castigado';
  perform public.registrar_pago(v_cr2_id, 160000, v_hoy, 'efectivo', 'recuperación');
  select coalesce(sum(porcion_capital), 0) into v_cap from public.pago_aplicaciones where credito_id = v_cr2_id;
  assert v_cap = 95000, 'recuperación reduce la pérdida (capital 160.000 × 950/1600 = 95.000), es ' || v_cap;
  perform public.reactivar_credito(v_cr2_id);
  assert (select estado from public.creditos where id = v_cr2_id) = 'activo', 'reactivado';
  pasos := array_append(pasos, ('castigo y recuperación')::text);

  -- Finalización automática
  v_cr := public.crear_credito(jsonb_build_object('cliente_id', v_cliente, 'monto', 100000, 'valor_cuota', 60000, 'num_cuotas', 2,
    'frecuencia', 'semanal', 'fecha_inicio', v_hoy - 20));
  v_cr3_id := (v_cr ->> 'id')::bigint;
  v_r := public.registrar_pago(v_cr3_id, 120000, v_hoy, 'efectivo');
  assert (v_r ->> 'finalizado')::boolean, 'finaliza al pagar todo';
  select * into cr from public.creditos where id = v_cr3_id;
  assert cr.estado = 'finalizado' and cr.finalizado_at is not null, 'estado finalizado';
  select sum(porcion_capital), sum(porcion_ganancia) into v_cap, v_gan from public.pago_aplicaciones where credito_id = v_cr3_id;
  assert v_cap = 100000 and v_gan = 20000, 'capital y ganancia exactos';
  -- Deshacer el pago que finalizó → vuelve a activo
  perform public.deshacer_pago((v_r ->> 'pago_id')::bigint);
  assert (select estado from public.creditos where id = v_cr3_id) = 'activo', 'deshacer reabre el crédito';
  pasos := array_append(pasos, ('finalización')::text);

  -- Invariante: patrimonio = caja + capital en la calle
  -- caja + Σ(monto − capital recuperado) de activos/castigados = aportes + ganancia realizada − 0
  select sum(valor) into v_caja from public.movimientos_capital;
  select sum(cr2.monto - coalesce((select sum(porcion_capital) from public.pago_aplicaciones a where a.credito_id = cr2.id), 0))
    into v_cap from public.creditos cr2 where cr2.estado in ('activo', 'castigado');
  select sum(porcion_ganancia + a_mora) into v_gan from public.pago_aplicaciones;
  assert v_caja + v_cap = 5000000 + v_gan, format('invariante de capital: caja %s + calle %s <> aportes + ganancia %s', v_caja, v_cap, 5000000 + v_gan);
  pasos := array_append(pasos, ('invariante de capital')::text);

  -- Notificaciones (como servicio): preparar y no duplicar
  execute 'reset role';
  v_r := public.notif_preparar(u1, 'manana');
  v_n := jsonb_array_length(v_r -> 'nuevos');
  v_r := public.notif_preparar(u1, 'manana');
  assert jsonb_array_length(v_r -> 'nuevos') = 0, 'notificaciones sin duplicados';
  pasos := array_append(pasos, (('notificaciones (' || v_n || ' nuevas, insignia ' || (v_r ->> 'badge') || ')'))::text);

  -- RLS: el usuario 2 no ve nada del usuario 1
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.clientes) = 0, 'RLS clientes';
  assert (select count(*) from public.creditos) = 0, 'RLS créditos';
  assert (select count(*) from public.cuotas) = 0, 'RLS cuotas';
  assert (select count(*) from public.movimientos_capital) = 0, 'RLS movimientos';
  v_ok := false;
  begin perform public.registrar_pago(v_cr2_id, 1000, v_hoy, 'efectivo'); exception when others then v_ok := sqlerrm like 'Crédito no encontrado%'; end;
  assert v_ok, 'usuario 2 no puede pagar créditos ajenos';
  v_ok := false;
  begin
    perform public.crear_credito(jsonb_build_object('cliente_id', v_cliente, 'monto', 1000, 'valor_cuota', 1000, 'num_cuotas', 1, 'frecuencia', 'mensual'));
  exception when others then v_ok := true; end;
  assert v_ok, 'usuario 2 no puede crear créditos a clientes ajenos';
  pasos := array_append(pasos, ('RLS segundo usuario')::text);

  -- anon: sin acceso a tablas; solo el portal
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  v_ok := false;
  begin perform count(*) from public.clientes; exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'anon no lee tablas';
  v_ok := false;
  begin perform public.registrar_pago(v_cr2_id, 1000, v_hoy, 'efectivo'); exception when insufficient_privilege then v_ok := true; end;
  assert v_ok, 'anon no ejecuta RPC privadas';
  v_portal := public.portal_cliente(v_token);
  assert v_portal -> 'cliente' ->> 'nombre' = 'Ana Pérez', 'portal devuelve el cliente';
  assert jsonb_array_length(v_portal -> 'creditos') = 3, 'portal: 3 créditos (activo, finalizado/renovado)';
  v_txt := v_portal::text;
  assert v_txt !~* '(tasa|ganancia|porcion|capital|nota|rendimiento|documento|telefono"\s*:\s*"\+57300)', 'portal sin datos internos';
  assert (v_portal -> 'creditos' -> 0 ->> 'monto') is null, 'portal oculta el monto por defecto';
  assert public.portal_cliente('token-invalido') is null, 'token inválido no devuelve nada';
  assert public.portal_cliente(repeat('a', 43)) is null, 'token inexistente no devuelve nada';
  pasos := array_append(pasos, ('portal y anon')::text);

  execute 'reset role';
  raise exception 'PRUEBAS OK (% pasos): %', array_length(pasos, 1), array_to_string(pasos, ' · ');
end $prueba$;
