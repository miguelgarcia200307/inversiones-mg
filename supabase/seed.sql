-- Inversiones MG — Plantillas por defecto de WhatsApp
-- Se copian a cada usuario con public.asegurar_datos_iniciales() y sirven para "Restaurar original".
-- Ejecutable varias veces sin duplicar.

insert into public.plantillas_sistema (clave, nombre, emoji, orden, cuerpo) values
('plan_pagos', 'Plan de pagos', '💼', 1, $t$💼 *{{negocio}}*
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

¡Gracias por tu confianza! 🤝$t$),

('bienvenida_credito', 'Bienvenida al crédito', '🤝', 2, $t$🤝 *¡Bienvenido, {{primer_nombre}}!*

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
_{{negocio}}_$t$),

('recordatorio_previo', 'Recordatorio previo', '🔔', 3, $t$🔔 *Recordatorio de pago*

Hola, *{{primer_nombre}}*. Te recordamos que en *{{dias_para_vencer}} días* vence la cuota *{{num_cuota}} de {{total_cuotas}}* de tu {{credito}}.

📅 *Fecha:* {{fecha_cuota}}
💵 *Valor:* {{valor_cuota}}

Gracias por mantenerte al día ✨
_{{negocio}}_$t$),

('vence_hoy', 'Vence hoy', '📌', 4, $t$📌 *Hoy vence tu cuota*

Hola, *{{primer_nombre}}*. Hoy, _{{fecha_cuota}}_, vence la cuota *{{num_cuota}}/{{total_cuotas}}* de tu {{credito}} por *{{valor_cuota}}*.

Cuando realices el pago, avísanos por este medio 🙌
_{{negocio}}_$t$),

('cuota_vencida', 'Cuota vencida', '⚠️', 5, $t$⚠️ *Cuota pendiente*

Hola, *{{primer_nombre}}*. La cuota *{{num_cuota}}* de tu {{credito}} venció el _{{fecha_cuota}}_ y lleva *{{dias_mora}} días* de atraso.

💵 Cuota: {{valor_cuota}}
➕ Recargo por mora: {{valor_mora}}
🧾 *Total a pagar hoy: {{total_a_pagar_hoy}}*

Ponte al día lo antes posible para evitar más recargos. Cualquier cosa, escríbenos 🤝
_{{negocio}}_$t$),

('pago_recibido', 'Pago recibido', '✅', 6, $t$✅ *¡Pago recibido!*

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

_{{negocio}}_$t$),

('credito_finalizado', 'Crédito finalizado', '🏆', 7, $t$🎉🏆 *¡FELICITACIONES, {{primer_nombre}}!* 🏆🎉
━━━━━━━━━━━━━━━
Tu *{{credito}}* ha sido *pagado en su totalidad* ✅

{{plan_pagos}}

Fueron *{{total_cuotas}} cuotas* cumplidas. Gracias por tu compromiso y puntualidad 🙏✨

Tu crédito queda oficialmente *cerrado y a paz y salvo* 📄🔒

Fue un gusto trabajar contigo. Aquí estaremos cuando nos necesites 🤝
💼 _{{negocio}}_$t$)

on conflict (clave) do update set nombre = excluded.nombre, emoji = excluded.emoji, orden = excluded.orden, cuerpo = excluded.cuerpo;
