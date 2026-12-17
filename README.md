# Inversiones MG

App para el iPhone que lleva el control de tus préstamos: clientes, créditos, cuotas, cobros, mora, capital y rendimiento. Envía planes y recordatorios por WhatsApp, genera el plan de pagos en PDF, avisa con notificaciones push y le da a cada cliente un enlace para consultar su plan.

Funciona como una app instalada desde Safari (PWA). Los datos viven en **Supabase** y la app se publica gratis en **GitHub Pages**.

> **Tu proyecto ya está configurado.** La base de datos, el usuario `miguel123`, la función de notificaciones, el cron y las claves ya están listos en el proyecto de Supabase `ulvmvyysykizsmtpqudd`. Lo que falta está en [Lo que queda pendiente](#lo-que-queda-pendiente). El resto de esta guía explica cómo montar todo desde cero, por si algún día necesitas repetirlo.

---

## Contenido

1. [Lo que necesitas](#1-lo-que-necesitas)
2. [Crear el proyecto de Supabase y la base de datos](#2-crear-el-proyecto-de-supabase-y-la-base-de-datos)
3. [Crear tu usuario y cerrar los registros](#3-crear-tu-usuario-y-cerrar-los-registros)
4. [Sesión sin vencimiento y direcciones de la app](#4-sesión-sin-vencimiento-y-direcciones-de-la-app)
5. [Claves para las notificaciones (VAPID)](#5-claves-para-las-notificaciones-vapid)
6. [Publicar la función de notificaciones y activar el cron](#6-publicar-la-función-de-notificaciones-y-activar-el-cron)
7. [Completar `config.js`](#7-completar-configjs)
8. [Publicar en GitHub Pages](#8-publicar-en-github-pages)
9. [Instalar la app en el iPhone y activar las notificaciones](#9-instalar-la-app-en-el-iphone-y-activar-las-notificaciones)
10. [Pruebas](#10-pruebas)
11. [Cómo publicar una versión nueva](#11-cómo-publicar-una-versión-nueva)
12. [Problemas frecuentes](#12-problemas-frecuentes)

---

## Lo que queda pendiente

1. ~~Publicar la app en GitHub Pages~~ — **Hecho.** La app está en **https://miguelgarcia200307.github.io/inversiones-mg/** (repositorio `miguelgarcia200307/inversiones-mg`). La *Site URL* y las *Redirect URLs* de Supabase ya apuntan ahí.
2. **Cambiar el remitente de las notificaciones** (`VAPID_SUBJECT`, paso 5.3) por un correo tuyo real. Hoy dice `mailto:notificaciones@inversionesmg.local`.
3. En el iPhone: **instalar la app**, **activar las notificaciones** y **agregar tu correo de recuperación** (paso 9).
4. **Revocar el token de acceso** que se usó para configurar Supabase desde la terminal: [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) → busca el token → *Revoke*. La app no lo necesita.

---

## 1. Lo que necesitas

- Una cuenta gratuita en [supabase.com](https://supabase.com).
- Una cuenta gratuita en [github.com](https://github.com).
- Un iPhone con **iOS 16.4 o superior** (las notificaciones push en apps web llegaron con esa versión).
- Un computador para la configuración inicial. Para el paso 6 necesitas la **CLI de Supabase** ([guía de instalación](https://supabase.com/docs/guides/local-development/cli/getting-started)). Para generar las claves del paso 5 y correr las pruebas, **Node.js 20 o superior** ([nodejs.org](https://nodejs.org)).

La app no tiene paso de compilación: los archivos de esta carpeta se publican tal cual.

## 2. Crear el proyecto de Supabase y la base de datos

1. En [supabase.com/dashboard](https://supabase.com/dashboard) toca **New project**. Ponle un nombre (por ejemplo `inversionesmg`), elige una contraseña para la base de datos (guárdala) y la región más cercana (por ejemplo *East US*).
2. Cuando el proyecto esté listo, abre **SQL Editor** en el menú de la izquierda.
3. Ejecuta los archivos de `supabase/migrations/` **en orden**, uno por uno. Para cada uno: abre el archivo en el computador, copia todo, pégalo en el editor y toca **Run**.
   1. `20261217000001_esquema.sql` — tablas, reglas y seguridad (RLS).
   2. `20261217000002_funciones.sql` — funciones para crear créditos, registrar pagos, renovar, deshacer, etc.
   3. `20261217000003_portal_notificaciones.sql` — portal del cliente y cálculo de avisos.
   4. `20261217000004_cron.sql` — programación de las notificaciones (activa `pg_cron` y `pg_net`).
   5. `20261217000005_editar_eliminar_credito.sql` — corregir un crédito sin pagos y eliminar créditos.
   6. `20261217000006_mensajes_whatsapp.sql` — mensajes de WhatsApp nuevos (plan, bienvenida con plan y pago recibido).
   7. `20261217000007_nombre_credito.sql` — nombre opcional del crédito ("Financiación de zapatos y reloj").
4. Ejecuta también `supabase/seed.sql`, que contiene las plantillas de WhatsApp por defecto.

Si un archivo muestra un error, no sigas con el siguiente. Revisa que hayas copiado el archivo completo.

## 3. Crear tu usuario y cerrar los registros

La app es para una sola persona, así que nadie más debe poder registrarse.

1. Ve a **Authentication → Users → Add user → Create new user**.
2. Escribe el correo y la contraseña (mínimo 8 caracteres) y marca **Auto Confirm User**.
   - Si prefieres entrar con un **usuario** en vez de un correo, usa `tuusuario@inversionesmg.local`. En la app escribirás solo `tuusuario`. (El dominio está en `LOGIN_DOMAIN`, dentro de `config.js`.)
   - Con un correo real, "Olvidé mi contraseña" funciona desde el primer día. Con un usuario, agrega luego un correo real en la app (paso 9.4).
3. Ve a **Authentication → Sign In / Providers** y **desactiva "Allow new users to sign up"**. Guarda.

La primera vez que entres, la app crea tus ajustes y tus plantillas.

## 4. Sesión sin vencimiento y direcciones de la app

### 4.1 Sesión que nunca se cierra sola

En **Authentication → Sessions**, deja **sin límite** "Time-box user sessions" y "Inactivity timeout" (vacíos o en 0), y **desactiva** "Single session per user". Así la app queda abierta en el iPhone hasta que toques "Cerrar sesión".

### 4.2 Dirección del sitio

En **Authentication → URL Configuration**:

- **Site URL**: `https://TU-USUARIO.github.io/inversionesmg/`
- **Redirect URLs** → *Add URL*: `https://TU-USUARIO.github.io/inversionesmg/**`

Cambia `TU-USUARIO` por tu usuario de GitHub y `inversionesmg` por el nombre del repositorio si usas otro.

### 4.3 Contraseña mínima

En **Authentication → Sign In / Providers → Email**, pon **Minimum password length = 8** (la app ya exige 8).

### 4.4 Cambio de correo

En **Authentication → Sign In / Providers → Email**, **desactiva "Secure email change"**. Si entras con un usuario (`…@inversionesmg.local`), ese correo no existe, y con la opción activa Supabase pediría confirmar también desde él.

## 5. Claves para las notificaciones (VAPID)

Las notificaciones push necesitan un par de claves: la **pública** va en la app; la **privada** solo en Supabase.

1. En una terminal, ejecuta:

   ```bash
   npx web-push@3.6.7 generate-vapid-keys
   ```

   Verás una *Public Key* y una *Private Key*. Guárdalas.

2. Inventa un secreto largo para proteger la función. Por ejemplo, con Node:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

3. Carga los secretos de la función (cambia los valores; `TU_REF` es el código del proyecto, el que aparece en la URL del dashboard):

   ```bash
   supabase login
   supabase link --project-ref TU_REF
   supabase secrets set VAPID_PUBLIC_KEY="la_clave_publica" VAPID_PRIVATE_KEY="la_clave_privada" VAPID_SUBJECT="mailto:tu-correo@ejemplo.com" NOTIFY_SECRET="el_secreto_que_inventaste"
   ```

   `VAPID_SUBJECT` es un correo de contacto que Apple y Google pueden usar si algo falla con tus envíos.

> **Nunca** pongas la clave privada VAPID ni la clave secreta de Supabase (`sb_secret_…`) en `config.js` ni en GitHub.

## 6. Publicar la función de notificaciones y activar el cron

1. Desde la carpeta del proyecto:

   ```bash
   supabase functions deploy notify --no-verify-jwt
   ```

   (`--no-verify-jwt` es necesario porque el cron llama sin sesión; la función se protege con `NOTIFY_SECRET`.)

2. En **SQL Editor**, guarda en Vault la dirección de la función y el mismo secreto del paso 5.2:

   ```sql
   select vault.create_secret('https://TU_REF.supabase.co/functions/v1/notify', 'notify_url');
   select vault.create_secret('el_secreto_que_inventaste', 'notify_secret');
   ```

3. Comprueba que el cron quedó activo:

   ```sql
   select jobname, schedule, active from cron.job;
   ```

   Debe aparecer `inversionesmg-notify` con `0 * * * *`. Corre cada hora en punto. La función manda el **resumen** a la hora que elijas en Ajustes (por defecto 7:00 a. m.) y el **cierre del día** a las 6:00 p. m., hora de Bogotá.

## 7. Completar `config.js`

Abre `config.js` y llena:

```js
export const SUPABASE_URL = 'https://TU_REF.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_…';   // Project Settings → API Keys → Publishable key
export const VAPID_PUBLIC_KEY = 'la_clave_publica';      // la del paso 5.1
export const LOGIN_DOMAIN = 'inversionesmg.local';
```

La clave **publicable** es pública por diseño: la seguridad la dan las reglas RLS de la base de datos. Sin sesión no se puede leer ninguna tabla.

## 8. Publicar en GitHub Pages

1. En GitHub toca **New repository**, ponle de nombre `inversionesmg` y elige **Public** (GitHub Pages gratis requiere repositorio público; tus datos no están ahí, están en Supabase).
2. Sube **todos** los archivos de esta carpeta:
   - Desde la web: *Add file → Upload files*, arrastra todo y toca *Commit changes*.
   - O con Git:

     ```bash
     git init
     git add .
     git commit -m "Inversiones MG"
     git branch -M main
     git remote add origin https://github.com/TU-USUARIO/inversionesmg.git
     git push -u origin main
     ```

   Incluye el archivo `.nojekyll` (está oculto en algunas carpetas): sin él, GitHub Pages ignora los archivos que empiezan con `_` y la app no carga.
3. En el repositorio: **Settings → Pages → Build and deployment → Source: Deploy from a branch**, rama **main**, carpeta **/ (root)**. Guarda.
4. En uno o dos minutos la app queda en `https://TU-USUARIO.github.io/inversionesmg/`.
5. Vuelve al paso 4.2 y pon esa dirección en Supabase.

Las rutas de la app usan `#` (por ejemplo `…/#/clientes/12`), así que recargar en cualquier pantalla nunca da error 404. Si alguien abre una dirección que no existe, `404.html` lo devuelve a la app.

## 9. Instalar la app en el iPhone y activar las notificaciones

### 9.1 Instalar

1. Abre la dirección de la app en **Safari** (no en Chrome).
2. Toca **Compartir** (el cuadrado con la flecha hacia arriba).
3. Toca **Agregar a inicio** y luego **Agregar**.
4. Abre la app desde el ícono nuevo e inicia sesión. La sesión queda abierta.

### 9.2 Notificaciones

1. Abre la app **desde el ícono** (las notificaciones no funcionan desde Safari).
2. Ve a **Ajustes → Notificaciones → Activar notificaciones** y acepta el permiso.
3. Toca **Enviar notificación de prueba**. Debe llegarte en segundos.
4. En esa misma sección eliges qué avisos quieres (resumen, previo, vence hoy, atraso, por finalizar), la hora del resumen, cuántos días antes avisar y en qué días de atraso repetir.

Si negaste el permiso por error: **Configuración del iPhone → Notificaciones → Inversiones MG → Permitir notificaciones**.

### 9.3 El enlace del cliente

En la ficha de cada cliente está su **portal**: un enlace de solo lectura con su plan, las cuotas pagadas y lo que debe. Nunca muestra tasas ni ganancias. Puedes desactivarlo o generar un enlace nuevo (el anterior deja de funcionar).

### 9.4 Correo de recuperación

Si entras con un usuario (sin correo real), ve a **Ajustes → Cuenta → Correo de recuperación**, escribe tu correo y abre el enlace que te llega. Desde ese momento entras con ese correo y la misma contraseña, y "Olvidé mi contraseña" te enviará el enlace para crear una nueva.

## 10. Pruebas

Con Node instalado, desde la carpeta del proyecto:

```bash
npm test
```

Corre 61 pruebas: cálculos financieros (incluido el ejemplo de $600.000 en 8 cuotas de $150.000: ganancia 100 %, 12,5 % plana, 18,62 % efectiva mensual, equilibrio en la cuota 4), fechas, mora, distribución de pagos, plantillas, formato y la lista de archivos para uso sin conexión.

`tests/sql/prueba_editar_eliminar.sql` prueba igual (y también se revierte) corregir y eliminar créditos, y `tests/sql/prueba_nombre_credito.sql` el nombre del crédito (crear, corregir, renombrar con pagos, renovar, portal y notificaciones).

Para probar la base de datos completa, pega `tests/sql/prueba_integral.sql` en el **SQL Editor** y ejecútalo. Crea dos usuarios temporales y recorre crédito, pagos parciales y múltiples, sobrepago, mora, condonación, deshacer, renovación, castigo, finalización, RLS y portal. Al final **revierte todo** y muestra `PRUEBAS OK (17 pasos)`. Ese "error" es intencional: así no queda ningún dato de prueba.

Para ver la app en el computador antes de publicar:

```bash
npm run serve
```

y abre `http://localhost:5173/inversionesmg/`.

## 11. Cómo publicar una versión nueva

1. Haz los cambios.
2. En `sw.js`, sube el número de `VERSION` (por ejemplo de `'1.0.0-1'` a `'1.0.0-2'`). Si lo olvidas, los iPhone seguirán usando la versión guardada.
3. Si cambiaste `APP_VERSION` en `config.js`, súbelo también.
4. Sube los archivos a GitHub. Al abrir la app aparecerá "Nueva versión disponible · Actualizar".

Si agregas un archivo nuevo de JS o CSS, agrégalo también a la lista `SHELL` de `sw.js`; `npm test` te avisará si falta.

## 12. Problemas frecuentes

- **"Usuario o contraseña incorrectos"**: revisa mayúsculas. Si entras con usuario, escribe solo el usuario, sin `@`.
- **No llegan las notificaciones**: la app debe estar instalada (paso 9.1) y abierta desde el ícono al activarlas. Revisa que el iPhone no esté en modo Concentración. En Supabase, **Edge Functions → notify → Logs** muestra cada envío.
- **El enlace de "Olvidé mi contraseña" abre otra página**: falta el paso 4.2.
- **La app se ve vieja después de publicar**: cierra la app del todo y ábrela otra vez; si sigue igual, revisa que subiste `VERSION` en `sw.js`.
- **Sin internet**: la app muestra los últimos datos guardados con el aviso "Sin conexión". Puedes consultar, pero no registrar pagos ni cambios hasta que vuelva la red.
- **Copia de seguridad**: en **Ajustes → Respaldo** puedes descargar todo en JSON (para restaurar) o en CSV (para Excel). Hazlo con frecuencia.

---

Las decisiones técnicas y las versiones exactas de las librerías están en [DECISIONES.md](DECISIONES.md).
