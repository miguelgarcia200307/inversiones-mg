-- Inversiones MG — Mensajes de WhatsApp mejorados
-- Plantillas nuevas de plan de pagos, bienvenida (ahora con el plan) y pago recibido, con bloques {{#var}}…{{/var}}
-- que se ocultan según las opciones de visibilidad. Las copias de cada usuario se actualizan SOLO si siguen
-- iguales al texto original anterior (si el usuario las editó, se respetan).

update public.plantillas set cuerpo = $n$💼 *{{negocio}}*
━━━━━━━━━━━━━━━
Hola, *{{primer_nombre}}* 👋

Este es el plan de pagos de tu *{{credito}}* ({{codigo}}), con inicio el _{{fecha_inicio}}_.

💵 *Valor prestado:* {{monto}}
💰 *Cuota:* {{valor_cuota}} {{frecuencia}} · {{total_cuotas}} cuotas
🧾 *Total a pagar:* {{total_credito}}
✔️ *Cuotas pagadas:* {{cuotas_pagadas}} de {{total_cuotas}}
⏳ *Saldo pendiente:* {{saldo_pendiente}}
📅 *Próxima cuota:* {{proxima_cuota_fecha}} por {{proxima_cuota_valor}}
{{#plan_pagos}}

🗓️ *Tus cuotas:*
{{plan_pagos}}
{{/plan_pagos}}
{{#enlace_portal}}

🔗 Consulta tu plan cuando quieras:
{{enlace_portal}}
{{/enlace_portal}}

¡Gracias por tu confianza! 🤝$n$
where clave = 'plan_pagos' and es_sistema and cuerpo = $v$💼 *{{negocio}}*
━━━━━━━━━━━━━━━
Hola, *{{primer_nombre}}* 👋

Este es el plan de pagos de tu *{{credito}}*, que inicia el _{{fecha_inicio}}_:

{{plan_pagos}}

💵 *Valor prestado:* {{monto}}
💰 *Valor de cada cuota:* {{valor_cuota}}
🗓️ *Número de cuotas:* {{total_cuotas}}

Puedes consultar tu plan en cualquier momento aquí:
🔗 {{enlace_portal}}

¡Gracias por tu confianza! 🤝$v$;

update public.plantillas_sistema set cuerpo = $n$💼 *{{negocio}}*
━━━━━━━━━━━━━━━
Hola, *{{primer_nombre}}* 👋

Este es el plan de pagos de tu *{{credito}}* ({{codigo}}), con inicio el _{{fecha_inicio}}_.

💵 *Valor prestado:* {{monto}}
💰 *Cuota:* {{valor_cuota}} {{frecuencia}} · {{total_cuotas}} cuotas
🧾 *Total a pagar:* {{total_credito}}
✔️ *Cuotas pagadas:* {{cuotas_pagadas}} de {{total_cuotas}}
⏳ *Saldo pendiente:* {{saldo_pendiente}}
📅 *Próxima cuota:* {{proxima_cuota_fecha}} por {{proxima_cuota_valor}}
{{#plan_pagos}}

🗓️ *Tus cuotas:*
{{plan_pagos}}
{{/plan_pagos}}
{{#enlace_portal}}

🔗 Consulta tu plan cuando quieras:
{{enlace_portal}}
{{/enlace_portal}}

¡Gracias por tu confianza! 🤝$n$ where clave = 'plan_pagos';

update public.plantillas set cuerpo = $n$🤝 *¡Bienvenido, {{primer_nombre}}!*

Tu *{{credito}}* ({{codigo}}) quedó registrado con *{{negocio}}*. Estos son los detalles:

💵 *Valor entregado:* {{monto}}
💰 *Cuota:* {{valor_cuota}} {{frecuencia}} · {{total_cuotas}} cuotas
🧾 *Total a pagar:* {{total_credito}}
📅 *Primera cuota:* {{proxima_cuota_fecha}}
{{#plan_pagos}}

🗓️ *Tu plan de pagos:*
{{plan_pagos}}
{{/plan_pagos}}
{{#enlace_portal}}

🔗 Consulta tu plan cuando quieras:
{{enlace_portal}}
{{/enlace_portal}}

Te enviaremos un recordatorio antes de cada fecha. ¡Gracias por tu confianza! ✨
_{{negocio}}_$n$
where clave = 'bienvenida_credito' and es_sistema and cuerpo = $v$🤝 *¡Bienvenido, {{primer_nombre}}!*

Tu *{{credito}}* quedó registrado con *{{negocio}}*.

💵 *Valor entregado:* {{monto}}
💰 *Cuota:* {{valor_cuota}} · {{total_cuotas}} cuotas
📅 *Primera cuota:* {{proxima_cuota_fecha}}

Te enviaremos un recordatorio antes de cada fecha. Tu plan siempre está disponible aquí:
🔗 {{enlace_portal}}

¡Gracias por tu confianza! ✨
_{{negocio}}_$v$;

update public.plantillas_sistema set cuerpo = $n$🤝 *¡Bienvenido, {{primer_nombre}}!*

Tu *{{credito}}* ({{codigo}}) quedó registrado con *{{negocio}}*. Estos son los detalles:

💵 *Valor entregado:* {{monto}}
💰 *Cuota:* {{valor_cuota}} {{frecuencia}} · {{total_cuotas}} cuotas
🧾 *Total a pagar:* {{total_credito}}
📅 *Primera cuota:* {{proxima_cuota_fecha}}
{{#plan_pagos}}

🗓️ *Tu plan de pagos:*
{{plan_pagos}}
{{/plan_pagos}}
{{#enlace_portal}}

🔗 Consulta tu plan cuando quieras:
{{enlace_portal}}
{{/enlace_portal}}

Te enviaremos un recordatorio antes de cada fecha. ¡Gracias por tu confianza! ✨
_{{negocio}}_$n$ where clave = 'bienvenida_credito';

update public.plantillas set cuerpo = $n$✅ *¡Pago recibido!*

Hola, *{{primer_nombre}}* 👋
Confirmamos tu pago de *{{valor_pagado}}* del _{{fecha_pago}}_, abonado a tu *{{credito}}* ({{codigo}}).
{{#credito_pagado}}

🎉 *¡Con este pago completaste tu crédito!* Quedas a paz y salvo.
{{/credito_pagado}}
{{^credito_pagado}}
¡Gracias por tu cumplimiento! 🙌
{{/credito_pagado}}

✔️ Cuotas pagadas: *{{cuotas_pagadas}} de {{total_cuotas}}*
⏳ Saldo pendiente: *{{saldo_pendiente}}*
📅 Próxima cuota: *{{proxima_cuota_fecha}}* por {{proxima_cuota_valor}}
{{#plan_pagos}}

📊 *Así va tu plan:*
{{plan_pagos}}
{{/plan_pagos}}
{{#enlace_portal}}

🔗 Consulta tu plan cuando quieras:
{{enlace_portal}}
{{/enlace_portal}}

_{{negocio}}_$n$
where clave = 'pago_recibido' and es_sistema and cuerpo = $v$✅ *¡Pago recibido!*

Hola, *{{primer_nombre}}*. Hemos recibido tu pago de *{{valor_pagado}}* el _{{fecha_pago}}_, correspondiente a tu {{credito}}.

¡Gracias por ponerte al día! 🙌

📊 *Así va tu plan:*
{{plan_pagos}}

✔️ Cuotas pagadas: *{{cuotas_pagadas}}/{{total_cuotas}}*
⏳ Saldo pendiente: *{{saldo_pendiente}}*
📅 Próxima cuota: *{{proxima_cuota_fecha}}* por {{proxima_cuota_valor}}

_{{negocio}}_$v$;

update public.plantillas_sistema set cuerpo = $n$✅ *¡Pago recibido!*

Hola, *{{primer_nombre}}* 👋
Confirmamos tu pago de *{{valor_pagado}}* del _{{fecha_pago}}_, abonado a tu *{{credito}}* ({{codigo}}).
{{#credito_pagado}}

🎉 *¡Con este pago completaste tu crédito!* Quedas a paz y salvo.
{{/credito_pagado}}
{{^credito_pagado}}
¡Gracias por tu cumplimiento! 🙌
{{/credito_pagado}}

✔️ Cuotas pagadas: *{{cuotas_pagadas}} de {{total_cuotas}}*
⏳ Saldo pendiente: *{{saldo_pendiente}}*
📅 Próxima cuota: *{{proxima_cuota_fecha}}* por {{proxima_cuota_valor}}
{{#plan_pagos}}

📊 *Así va tu plan:*
{{plan_pagos}}
{{/plan_pagos}}
{{#enlace_portal}}

🔗 Consulta tu plan cuando quieras:
{{enlace_portal}}
{{/enlace_portal}}

_{{negocio}}_$n$ where clave = 'pago_recibido';

-- Valores por defecto de visibilidad con las opciones nuevas (plan, cuotas pagadas, próxima cuota)
alter table public.ajustes alter column visibilidad_def set default
  '{"mostrar_plan":true,"mostrar_estado":true,"mostrar_monto":false,"mostrar_total":true,"mostrar_progreso":true,"mostrar_saldo":true,"mostrar_proxima":true,"mostrar_cliente":true,"incluir_enlace":true}'::jsonb;
