-- Inversiones MG — Prueba de corregir y eliminar créditos.
-- TODO se revierte al final: el bloque termina con una excepción "PRUEBAS OK" a propósito.
-- Ejecutar con un rol administrador (SQL Editor del dashboard o la API de administración).

do $prueba$
declare
  u1 uuid := gen_random_uuid();
  v_hoy date := public.hoy_bogota();
  v_cl1 bigint; v_cl2 bigint; v_cr jsonb; v_id bigint; v_id2 bigint; v_nuevo bigint;
  v_n bigint; v_caja bigint; v_ok boolean; v_venc date[]; cr public.creditos;
  pasos text[] := '{}';
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prueba-ed-' || u1 || '@test.invalid', '', now(), now(), now(), '{}', '{}');
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.asegurar_datos_iniciales();

  insert into public.movimientos_capital (fecha, tipo, valor, descripcion) values (v_hoy - 100, 'aporte', 5000000, 'Capital');
  insert into public.clientes (nombre, telefono, documento, direccion) values ('Ana', '+573001234567', '1020304050', 'Calle 1 # 2-3') returning id into v_cl1;
  insert into public.clientes (nombre, telefono, documento, direccion) values ('Beto', '+573007654321', '1098765432', 'Carrera 4 # 5-6') returning id into v_cl2;

  -- Crédito con fecha equivocada
  v_cr := public.crear_credito(jsonb_build_object('cliente_id', v_cl1, 'monto', 600000, 'valor_cuota', 150000, 'num_cuotas', 8,
    'frecuencia', 'mensual', 'fecha_inicio', v_hoy + 40));
  v_id := (v_cr ->> 'id')::bigint;

  -- La protección sigue fuera de las RPC (cada petición de la app es su propia transacción:
  -- aquí se limpia la marca que dejó crear_credito para simular una petición nueva)
  perform set_config('app.rpc', '', true);
  v_ok := false;
  begin update public.creditos set fecha_inicio = v_hoy where id = v_id; exception when others then v_ok := sqlerrm like 'Las condiciones%'; end;
  assert v_ok, 'fecha_inicio sigue protegida fuera de la RPC';
  pasos := array_append(pasos, 'protección directa'::text);

  -- Corregir fecha, valor, cuotas y cliente
  perform public.editar_credito(v_id, jsonb_build_object('cliente_id', v_cl2, 'monto', 500000, 'valor_cuota', 100000, 'num_cuotas', 6,
    'frecuencia', 'mensual', 'regla_fechas', 'dias_exactos', 'fecha_inicio', v_hoy - 10, 'notas', 'corregido'));
  select * into cr from public.creditos where id = v_id;
  assert cr.fecha_inicio = v_hoy - 10 and cr.monto = 500000 and cr.efectivo_entregado = 500000 and cr.num_cuotas = 6, 'condiciones corregidas';
  assert cr.cliente_id = v_cl2 and cr.consecutivo_cliente = 1 and cr.codigo = 'MG-0001', 'cliente y consecutivo';
  select array_agg(fecha_vencimiento order by numero) into v_venc from public.cuotas where credito_id = v_id;
  assert array_length(v_venc, 1) = 6 and v_venc[1] = v_hoy + 20 and v_venc[6] = v_hoy + 170, 'plan regenerado';
  assert (select sum(valor) from public.cuotas where credito_id = v_id) = 600000, 'valor de las cuotas';
  select count(*), sum(valor) into v_n, v_caja from public.movimientos_capital where credito_id = v_id;
  assert v_n = 1 and v_caja = -500000, 'un solo desembolso corregido';
  assert (select fecha from public.movimientos_capital where credito_id = v_id) = v_hoy - 10, 'desembolso con la fecha nueva';
  pasos := array_append(pasos, 'corregir'::text);

  -- Validaciones
  v_ok := false;
  begin perform public.editar_credito(v_id, jsonb_build_object('valor_cuota', 10000)); exception when others then v_ok := sqlerrm like 'El total de las cuotas%'; end;
  assert v_ok, 'cuotas que no cubren el monto';
  perform public.registrar_pago(v_id, 100000, v_hoy, 'efectivo');
  v_ok := false;
  begin perform public.editar_credito(v_id, jsonb_build_object('fecha_inicio', v_hoy)); exception when others then v_ok := sqlerrm like 'Este crédito ya tiene pagos%'; end;
  assert v_ok, 'no se corrige con pagos';
  pasos := array_append(pasos, 'validaciones'::text);

  -- Renovar y eliminar la renovación: el original vuelve a activo con su saldo
  v_cr := public.renovar_credito(v_id, 100000, false, jsonb_build_object('valor_cuota', 120000, 'num_cuotas', 6, 'frecuencia', 'mensual', 'fecha_inicio', v_hoy));
  v_nuevo := (v_cr ->> 'id')::bigint;
  assert (select estado from public.creditos where id = v_id) = 'renovado', 'renovado';
  v_ok := false;
  begin perform public.eliminar_credito(v_id); exception when others then v_ok := sqlerrm like 'Este crédito se renovó%'; end;
  assert v_ok, 'no se elimina un crédito renovado sin eliminar su renovación';
  perform public.eliminar_credito(v_nuevo);
  assert not exists (select 1 from public.creditos where id = v_nuevo), 'renovación eliminada';
  select * into cr from public.creditos where id = v_id;
  assert cr.estado = 'activo' and cr.finalizado_at is null, 'el original vuelve a activo';
  assert (select count(*) from public.pagos where credito_id = v_id) = 1, 'queda solo el pago real';
  assert (select sum(pagado) from public.cuotas where credito_id = v_id) = 100000, 'cuotas restauradas';
  assert not exists (select 1 from public.movimientos_capital where tipo in ('renovacion_entrada', 'renovacion_salida')), 'sin movimientos de renovación';
  pasos := array_append(pasos, 'eliminar renovación'::text);

  -- Eliminar con pagos: se va todo, la caja vuelve al aporte
  perform public.eliminar_credito(v_id);
  assert not exists (select 1 from public.creditos), 'sin créditos';
  assert not exists (select 1 from public.cuotas) and not exists (select 1 from public.pagos) and not exists (select 1 from public.pago_aplicaciones), 'sin cuotas ni pagos';
  select sum(valor) into v_caja from public.movimientos_capital;
  assert v_caja = 5000000, 'caja = aporte, es ' || v_caja;
  pasos := array_append(pasos, 'eliminar con pagos'::text);

  -- El código siguiente sigue la numeración
  v_cr := public.crear_credito(jsonb_build_object('cliente_id', v_cl1, 'monto', 1000, 'valor_cuota', 1000, 'num_cuotas', 1, 'frecuencia', 'mensual'));
  assert v_cr ->> 'codigo' = 'MG-0001', 'código tras eliminar: ' || (v_cr ->> 'codigo');
  v_id2 := (v_cr ->> 'id')::bigint;

  -- Otro usuario no puede tocarlo
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_ok := false;
  begin perform public.eliminar_credito(v_id2); exception when others then v_ok := sqlerrm like 'Crédito no encontrado%'; end;
  assert v_ok, 'otro usuario no elimina';
  v_ok := false;
  begin perform public.editar_credito(v_id2, '{"fecha_inicio":"2020-01-01"}'); exception when others then v_ok := sqlerrm like 'Crédito no encontrado%'; end;
  assert v_ok, 'otro usuario no corrige';
  pasos := array_append(pasos, 'RLS'::text);

  execute 'reset role';
  raise exception 'PRUEBAS OK (% pasos): %', array_length(pasos, 1), array_to_string(pasos, ' · ');
end $prueba$;
