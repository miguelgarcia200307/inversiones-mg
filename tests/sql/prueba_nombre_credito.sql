-- Inversiones MG — Prueba del nombre (título) opcional del crédito.
-- TODO se revierte al final: el bloque termina con una excepción "PRUEBAS OK" a propósito.
-- Ejecutar con un rol administrador (SQL Editor del dashboard o la API de administración).

do $prueba$
declare
  u1 uuid := gen_random_uuid();
  v_hoy date := public.hoy_bogota();
  v_cl bigint; v_token text; v_cr jsonb; v_id bigint; v_id2 bigint; v_ren bigint;
  v_ok boolean; v_r jsonb; v_txt text; cr public.creditos;
  pasos text[] := '{}';
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
  values (u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prueba-nom-' || u1 || '@test.invalid', '', now(), now(), now(), '{}', '{}');
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.asegurar_datos_iniciales();
  update public.ajustes set notif_vence_hoy = true, notif_por_finalizar = false;

  insert into public.movimientos_capital (fecha, tipo, valor, descripcion) values (v_hoy - 100, 'aporte', 5000000, 'Capital');
  insert into public.clientes (nombre, telefono, documento, direccion) values ('Ana', '+573001234567', '1020304050', 'Calle 1 # 2-3')
    returning id, portal_token into v_cl, v_token;

  -- 1) Crear con nombre (con espacios de sobra: se recortan). La cuota 1 vence hoy.
  v_cr := public.crear_credito(jsonb_build_object('cliente_id', v_cl, 'monto', 600000, 'valor_cuota', 150000, 'num_cuotas', 8,
    'frecuencia', 'mensual', 'fecha_inicio', v_hoy - 30, 'titulo', '  Financiación de zapatos y reloj  '));
  v_id := (v_cr ->> 'id')::bigint;
  select * into cr from public.creditos where id = v_id;
  assert cr.titulo = 'Financiación de zapatos y reloj', 'crear con nombre: ' || coalesce(cr.titulo, '(null)');
  pasos := array_append(pasos, 'crear con nombre'::text);

  -- 2) Crear sin nombre: queda vacío (la app muestra "Crédito 2")
  v_cr := public.crear_credito(jsonb_build_object('cliente_id', v_cl, 'monto', 100000, 'valor_cuota', 50000, 'num_cuotas', 3,
    'frecuencia', 'mensual', 'fecha_inicio', v_hoy + 5, 'titulo', '   '));
  v_id2 := (v_cr ->> 'id')::bigint;
  select * into cr from public.creditos where id = v_id2;
  assert cr.titulo is null and cr.consecutivo_cliente = 2, 'crear sin nombre';
  assert app_private.nombre_credito(cr.titulo, cr.consecutivo_cliente) = 'Crédito 2', 'nombre por defecto';
  pasos := array_append(pasos, 'crear sin nombre'::text);

  -- 3) Corregir: sin "titulo" se conserva; con "titulo" cambia; vacío lo quita
  perform public.editar_credito(v_id2, jsonb_build_object('num_cuotas', 4));
  assert (select titulo from public.creditos where id = v_id2) is null, 'corregir sin título conserva';
  perform public.editar_credito(v_id2, jsonb_build_object('titulo', 'Crédito en efectivo'));
  assert (select titulo from public.creditos where id = v_id2) = 'Crédito en efectivo', 'corregir con título';
  perform public.editar_credito(v_id2, jsonb_build_object('num_cuotas', 3));
  assert (select titulo from public.creditos where id = v_id2) = 'Crédito en efectivo', 'corregir de nuevo conserva el título';
  perform public.editar_credito(v_id2, jsonb_build_object('titulo', ''));
  assert (select titulo from public.creditos where id = v_id2) is null, 'título vacío lo quita';
  pasos := array_append(pasos, 'corregir'::text);

  -- 4) Con pagos: el nombre se cambia directo (como lo hace la app), fuera de una RPC
  perform public.registrar_pago(v_id, 150000, v_hoy, 'efectivo');
  perform set_config('app.rpc', '', true);
  update public.creditos set titulo = 'Financiación de zapatos' where id = v_id;
  assert (select titulo from public.creditos where id = v_id) = 'Financiación de zapatos', 'renombrar con pagos';
  -- Las condiciones siguen protegidas
  v_ok := false;
  begin update public.creditos set monto = 1 where id = v_id; exception when others then v_ok := true; end;
  assert v_ok, 'las condiciones siguen bloqueadas';
  -- Más de 80 caracteres o solo espacios: rechazado
  v_ok := false;
  begin update public.creditos set titulo = repeat('x', 81) where id = v_id; exception when others then v_ok := sqlstate = '23514'; end;
  assert v_ok, 'título de más de 80 caracteres rechazado';
  v_ok := false;
  begin update public.creditos set titulo = '   ' where id = v_id; exception when others then v_ok := sqlstate = '23514'; end;
  assert v_ok, 'título de solo espacios rechazado';
  pasos := array_append(pasos, 'renombrar con pagos'::text);

  -- 5) Portal del cliente: muestra el nombre (y "Crédito N" si no tiene)
  v_r := public.portal_cliente(v_token);
  assert exists (select 1 from jsonb_array_elements(v_r -> 'creditos') x where x ->> 'nombre' = 'Financiación de zapatos'), 'portal con nombre';
  assert exists (select 1 from jsonb_array_elements(v_r -> 'creditos') x where x ->> 'nombre' = 'Crédito 2'), 'portal sin nombre';
  pasos := array_append(pasos, 'portal'::text);

  -- 6) Renovar con el nombre (la app lo trae precargado del original)
  v_cr := public.renovar_credito(v_id, 0, false, jsonb_build_object('valor_cuota', 200000, 'num_cuotas', 6, 'frecuencia', 'mensual',
    'fecha_inicio', v_hoy, 'titulo', 'Financiación de zapatos'));
  v_ren := (v_cr ->> 'id')::bigint;
  assert (select titulo from public.creditos where id = v_ren) = 'Financiación de zapatos', 'renovación con nombre';
  pasos := array_append(pasos, 'renovar'::text);

  -- 7) Notificaciones: el aviso "Hoy vence" usa el nombre
  perform public.crear_credito(jsonb_build_object('cliente_id', v_cl, 'monto', 300000, 'valor_cuota', 100000, 'num_cuotas', 4,
    'frecuencia', 'mensual', 'fecha_inicio', v_hoy - 30, 'titulo', 'Financiación de la moto'));
  execute 'reset role';
  v_r := public.notif_preparar(u1, 'manana');
  select x ->> 'cuerpo' into v_txt from jsonb_array_elements(v_r -> 'nuevos') x
  where x ->> 'tipo' = 'vence_hoy' and x ->> 'cuerpo' like '%moto%';
  assert v_txt like '📌 Hoy vence: Ana · Financiación de la moto · %', 'aviso con nombre: ' || coalesce(v_txt, '(sin aviso)');
  pasos := array_append(pasos, ('notificación «' || v_txt || '»')::text);

  raise exception 'PRUEBAS OK (% pasos): %', array_length(pasos, 1), array_to_string(pasos, ' · ');
end $prueba$;
