# Decisiones de Inversiones MG

Este documento recoge lo que la especificación no definía y cómo se resolvió, además de las versiones exactas de todo lo que la app carga.

## Versiones exactas

| Pieza | Versión | Dónde se usa |
|---|---|---|
| `@supabase/supabase-js` | **2.120.1** | App (`js/supabase.js`) y Edge Function `notify` |
| `jspdf` | **4.2.1** | PDF del plan de pagos (se carga solo al generar un PDF) |
| `jspdf-autotable` | **5.0.9** | Tabla de cuotas del PDF |
| `web-push` | **3.6.7** (`npm:` en Deno) | Envío de Web Push con VAPID desde la Edge Function |
| Postgres (Supabase) | 17 | Base de datos |
| Extensiones | `pg_cron`, `pg_net`, `supabase_vault`, `pgcrypto` | Cron de avisos, llamada HTTP a la función, secretos |

Todas las librerías del navegador salen de `cdn.jsdelivr.net` con la versión fija en la URL (`…@2.120.1/+esm`); ninguna usa `@latest`. Una prueba (`tests/sw.test.js`) falla si alguna URL del CDN queda sin versión exacta.

Herramientas que **solo** se usan en el computador para desarrollar y no se publican: Node 25 (`node --test`), `sharp` (para generar los PNG de íconos y splash a partir del SVG) y `playwright-core`, `lighthouse` y `axe-core` (para las pruebas de extremo a extremo y de accesibilidad en Chrome sin interfaz).

## Acceso y sesión

- **Usuario en vez de correo.** El inversionista entra con un usuario (`miguel123`). Supabase Auth necesita un correo, así que la app completa el usuario con un dominio interno: `miguel123` → `miguel123@inversionesmg.local` (`LOGIN_DOMAIN` en `config.js`). Si se escribe un texto con `@`, se usa tal cual.
- **Recuperar la contraseña.** Un correo `.local` no recibe mensajes. Por eso, en **Ajustes → Cuenta → Correo de recuperación**, el usuario puede cambiar ese correo interno por uno real, con confirmación por enlace. Desde ese momento entra con el correo real y "Olvidé mi contraseña" funciona. Si toca "Olvidé mi contraseña" sin haberlo hecho, la app se lo explica en lugar de fingir que envió un correo.
  - Requisito en Supabase: *Secure email change* desactivado. Si estuviera activo, Supabase también pediría confirmar desde el correo viejo, que no existe.
- **Flujo implícito de Auth** (`flowType: 'implicit'`). El enlace de recuperación vuelve a `index.html` con el token en el hash. Así funciona en GitHub Pages sin servidor y aunque el enlace se abra en otro navegador.
- **Contraseña mínima de 8 caracteres** en la app (al cambiarla o recuperarla).
- **Cerrar sesión** usa `signOut({ scope: 'local' })`: cierra solo este dispositivo y antes da de baja sus notificaciones push.

## Motor financiero

- **Dinero en pesos enteros** (`bigint` en la base, `Number` entero en JS), sin centavos. Todo redondeo es explícito.
- **Porción de capital de cada cuota**: `monto / total` aplicado con redondeo hacia abajo **acumulado**. Cada cuota lleva `floor(acumulado)` menos lo asignado antes, así que la suma de capital es exactamente el monto prestado sin ajustar a mano la última cuota (cumple la sección 5.6).
- **"Capital recuperado" en el encabezado del crédito** usa esa porción proporcional (5.6). La gráfica "Capital en la calle" y el **punto de equilibrio** usan base **de caja**: cada peso cobrado primero devuelve capital. Es la única lectura en la que el ejemplo de la especificación da "equilibrio en la cuota 4". La pantalla lo explica en "¿Qué muestra?".
- **Mora por porcentaje**: se calcula sobre el saldo pendiente **actual** de la cuota, multiplicado por los días cobrables. Es la lectura literal de "% diario sobre el saldo pendiente de esa cuota" y es idéntica en JS (`js/core/mora.js`) y en SQL (`public.mora_devengada`).
- **Mora congelada**: cuando una cuota queda pagada se guarda `fecha_pagada`; la mora deja de crecer desde ese día.
- **Cuota desde tasa (modo B)**: se redondea **hacia arriba** al múltiplo configurado en Ajustes ($100, $500, $1.000, $5.000 o $10.000; por defecto $1.000) y se muestra la tasa plana real resultante.
- **Fechas**: `dias_exactos` suma 30, 15, 7 o 1 días; `mismo_dia_mes` usa el último día del mes si el día no existe. Nunca se mueven por domingos ni festivos.

## Pagos, renovación y deshacer

- **Toda escritura que mueve dinero pasa por funciones RPC** (`registrar_pago`, `crear_credito`, `renovar_credito`, `deshacer_pago`, `castigar_credito`, `reactivar_credito`, `importar_respaldo`). Cada una es una transacción. Los *triggers* bloquean cambios directos a cuotas, pagos y movimientos que no vengan de una RPC (marca `app.rpc`).
- **Movimientos manuales** (aporte, retiro, ajuste) sí se crean, editan y borran directamente desde la app; RLS solo deja tocar esos tipos.
- **Deshacer es solo para el último pago** del crédito y dentro de 30 días (LIFO). Deshacer un pago intermedio dejaría inconsistentes la mora congelada y las cuotas posteriores. El pago interno de renovación no se deshace.
- **Renovación**: el saldo pendiente (con o sin mora, según el usuario) se salda con un pago interno `metodo = 'renovacion'`. La caja registra `renovacion_entrada` y `renovacion_salida` por el mismo valor; solo el efectivo nuevo sale como `desembolso`. El asistente de renovación reutiliza el de nuevo crédito.
- **Códigos de crédito** `MG-0001…` por usuario, y "Crédito N" consecutivo por cliente. Si se elimina el último crédito, su código se vuelve a usar.
- **Corregir un crédito** (`editar_credito`): solo si está activo y **no tiene pagos**. Cambia cliente, valor, cuota o tasa, número de cuotas, frecuencia, regla de fechas y fecha de inicio; el plan se borra y se vuelve a generar, y el desembolso se rehace con el valor y la fecha nuevos. Con pagos, primero hay que deshacerlos (o eliminar el crédito). En una renovación no cambian el cliente ni el saldo trasladado. Fuera de las RPC, el *trigger* sigue bloqueando cualquier cambio de condiciones.
- **Eliminar un crédito** (`eliminar_credito`): borra el crédito con sus cuotas, pagos y movimientos de caja. Si tiene pagos, la app pide escribir `ELIMINAR`. Si es una renovación, se revierte el pago interno y el crédito original vuelve a quedar activo con su saldo. Un crédito ya renovado no se elimina hasta eliminar su renovación.
- **Mensajes de WhatsApp con opciones.** Cada opción de "qué ve el cliente" está atada a variables concretas (`OPCIONES_VIS` en `js/core/templates.js`): plan de cuotas, estado de cada cuota, valor prestado, total a pagar (`{{total_credito}}`), cuotas pagadas, saldo pendiente, próxima cuota, datos del cliente (solo PDF) y enlace al portal. La hoja de envío solo muestra las opciones que cambian algo en la plantilla elegida; en modo PDF, las que aplican al PDF. Lo que se elige se guarda en el crédito (`creditos.visibilidad`); los valores por defecto están en Ajustes.
- **Bloques en las plantillas**: `{{#var}}…{{/var}}` aparece solo si la variable tiene valor y `{{^var}}…{{/var}}` solo si está vacía. Así un título ("📊 Así va tu plan") desaparece junto con su contenido. `{{credito_pagado}}` tiene valor cuando el crédito quedó pagado.
- La migración de plantillas actualiza la copia de cada usuario **solo si seguía igual a la original**; las que el usuario editó se respetan.
- **Nombre del crédito** (`creditos.titulo`, opcional, hasta 80 caracteres). Si está vacío, el crédito se sigue llamando "Crédito N". El nombre sale en la app, en `{{credito}}` de los mensajes, en el PDF, en el portal y en las notificaciones (`app_private.nombre_credito` en SQL, `nombreCredito` en JS). Se pone al crear, corregir o renovar (la renovación trae el del original) y se cambia en cualquier momento desde el crédito, aunque tenga pagos: no es una condición financiera, así que el *trigger* de protección no lo bloquea. Sugerencias rápidas: "Crédito en efectivo" (dinero) y "Financiación de…" (algo que el cliente pidió).
- **Mis créditos** (`#/creditos`): lista de todos los créditos, del más reciente al más antiguo, con búsqueda por cliente o código y filtro por estado. Se abre desde Inicio y desde la barra lateral.

## Portal del cliente

- **No usa supabase-js.** `portal.html` llama a la RPC `portal_cliente` con `fetch`, sin sesión y sin guardar nada. Es más liviano y no deja tokens de Auth en el teléfono del cliente.
- El token va en el **hash** (`#t=…`), nunca en la ruta ni en la consulta, así que no llega a los registros del servidor. La página lleva `noindex` y `referrer: no-referrer`.
- Muestra créditos **activos, finalizados y renovados**. Los **castigados no** aparecen: el portal es para consultar pagos, no para cobranza de cartera perdida.
- El **estado de las cuotas** (pagada, vencida, pendiente) se muestra siempre en el portal: sin él la página no sirve de nada. Las demás opciones de visibilidad (monto, total, saldo) se respetan igual que en el PDF y en WhatsApp.
- Nunca muestra tasas, ganancias ni rendimiento; la RPC ni siquiera devuelve esos campos.
- **Diseño del portal** (`css/portal.css`): encabezado esmeralda con luces que flotan y filetes tipo billete (SVG generado, sin imágenes), saludo según la hora de Bogotá y tarjeta de vidrio con el pago más urgente y su cuenta regresiva (rojo si hay vencidas, dorado si vence hoy). Cada crédito es una tarjeta tipo bancaria con anillo de avance; con varios créditos activos hay pestañas. Las cuotas van en línea de tiempo (pagada, parcial, próxima, vence hoy, vencida); los planes largos se despliegan. Pagos recibidos, créditos anteriores (con confeti si ya no debe nada), barra de contacto (WhatsApp y llamar) y actualización manual o al volver a la pestaña. Todo respeta "reducir movimiento" y pasa axe-core sin problemas.
- Las animaciones de conteo solo cambian el número visible (`aria-hidden`); el lector de pantalla lee el valor final.

## Notificaciones push

- **El cron corre cada hora en punto**, no a horas fijas. La Edge Function decide, para cada usuario, si es su hora de resumen (`ajustes.hora_resumen`, de 05:00 a 14:00) o las 18:00 (cierre del día). Así, cambiar la hora del resumen en Ajustes no exige tocar el cron.
- Tipos adicionales a los de la especificación: **`cierre`** (aviso de las 18:00 con lo que quedó sin cobrar) y **`prueba`** (botón "Enviar notificación de prueba").
- **Sin duplicados**: `notificaciones_log` tiene una restricción única `(user_id, cuota_id, tipo, fecha)` con `NULLS NOT DISTINCT`. Se incluyó `user_id` para que los avisos generales (sin cuota) también sean únicos por usuario y día.
- La función se protege con el encabezado `x-cron-secret` (secreto `NOTIFY_SECRET`, guardado también en Vault para el cron). La notificación de prueba usa el JWT del usuario.
- Las suscripciones que responden 404 o 410 se borran.
- Si hay muchos avisos, se agrupan en uno solo; `tag` reemplaza los avisos del mismo cliente.

## PWA y sin conexión

- **Navegación "primero caché"**: el Service Worker responde `index.html` y `portal.html` desde la caché y en segundo plano revisa si hay versión nueva. Abre al instante y funciona sin red.
- **No hay `skipWaiting` automático.** Una versión nueva espera a que el usuario toque "Actualizar". La página solo se recarga al cambiar de una versión a otra, no en la primera visita (si recargara ahí, borraría lo que el usuario estuviera escribiendo en el login).
- Las respuestas de Supabase **nunca** pasan por la caché del Service Worker. Los datos para leer sin conexión se guardan en IndexedDB.
- Las imágenes de *splash* de iOS no se precachean: iOS las usa solo al abrir la app instalada.
- `tests/sw.test.js` comprueba que la lista de precache coincide con los archivos reales.

## Diseño y accesibilidad

- **Lenguaje visual** (`css/tokens.css`, `css/components.css`): superficies blancas planas con filete de 0,5 px en lugar de sombras difusas; un solo acento (verde de marca) y tinta casi negra para lo seleccionado (chips); cifras tabulares con el signo `$` reducido en los montos protagonistas (`monto()` en `js/ui/components.js`). La tarjeta de patrimonio es verde bosque casi negro con filetes concéntricos tipo billete, igual que el portal.
- **Controles nativos de iOS 26**: barra de pestañas flotante en cápsula de vidrio con el botón "+" aparte; la pestaña activa usa la variante rellena del ícono. Los botones de la barra superior (atrás, notificaciones, ajustes) son círculos de vidrio; las alertas usan botones en cápsula; los avisos (toasts) son una cápsula oscura que baja desde arriba.
- **Íconos propios** (`js/ui/icons.js`): trazo de 1,7 px. El engranaje de Ajustes se genera con geometría exacta (8 dientes) para que no se confunda con un sol.
- **Filas con una sola línea de estado** a la derecha (monto + "Vence hoy", "3 días de atraso", "Al día"…) en Inicio, Cobros y Clientes, en vez de píldoras apiladas. Las píldoras de estado llevan un punto de color y el texto; ninguna depende solo del color.
- **Ajustes como filas agrupadas** (`filaCampo()`): etiqueta a la izquierda y el control a la derecha, como en la app Ajustes del iPhone.

- Solo modo claro (`color-scheme: light`), aunque el iPhone esté en modo oscuro.
- **Paleta de gráficas**: verde de marca (capital), dorado (ganancia) y gris neutro (referencias). Ningún texto usa el color de una serie; los valores van en tinta normal. Todas las gráficas tienen leyenda, tooltip y "Ver datos de la gráfica" (tabla accesible).
- **Una gráfica, una escala.** "Capital y ganancia por cuota" (barras) y "Capital en la calle" (línea) son dos gráficas separadas; no se mezclan dos escalas en el mismo eje.
- **Contraste**: el botón de WhatsApp usa `#15803D` en lugar del verde de WhatsApp `#1FA855`, porque texto blanco sobre `#1FA855` no llega a 4,5:1. Los textos destructivos usan `--danger-ink`.
- Los campos toman su nombre accesible de la etiqueta visible. Ningún `aria-label` contradice el texto que se ve.
- Verificado con axe-core (WCAG 2.1 AA + buenas prácticas) en 22 pantallas y hojas, con y sin datos: **0 problemas**. Tras el rediseño de diciembre de 2026 se volvió a verificar en 12 pantallas y hojas principales: **0 problemas**. Lighthouse en el login y en el portal: accesibilidad 98 y 100.

## Datos y respaldo

- **Respaldo JSON** con versión de formato, sin `user_id`. La importación valida estructura y referencias, pide doble confirmación (escribir `REEMPLAZAR`) y reemplaza todo en una sola transacción (`importar_respaldo`).
- **CSV**: un archivo por tabla, con BOM para que Excel respete las tildes y protección contra fórmulas (un `=`, `+`, `-` o `@` al inicio se antepone con comilla, salvo que sea un número).
- Claves de plantillas propias: `p_<nombre>_<aleatorio>`; las de sistema se pueden editar y restaurar a su texto original, pero no borrar.

## Seguridad

- En `config.js` solo va la clave **publicable**. La clave secreta y la clave privada VAPID viven únicamente en los secretos de Supabase y en Vault.
- RLS en todas las tablas privadas con `user_id = auth.uid()`. Comprobado: la clave publicable sin sesión recibe `401` en las 10 tablas, y la única función que puede llamar es `portal_cliente`. La prueba SQL integral verifica que un segundo usuario no ve nada del primero.
