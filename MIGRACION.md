# Manual de migración: mover la app a otra base de datos

## Resumen en simple

La app usa de Supabase **cuatro cosas**, no solo la base de datos:

| Pieza de Supabase | Para qué la usa la app | ¿Existe fuera de Supabase? |
| --- | --- | --- |
| PostgreSQL | Todos los datos, reglas de acceso (RLS) y funciones | Sí, en cualquier proveedor |
| Auth (GoTrue) | Cuentas, contraseñas, sesiones, enlaces de nueva contraseña | No: hay que reemplazarlo |
| API de datos (PostgREST) | La app lee y escribe la base con `supabase-js` | Se puede instalar aparte |
| Storage | Fotos de perfil, fotos de ejercicios, informes TPI | Cualquier almacenamiento compatible con S3 |

Además la base usa dos extensiones: **pg_cron** (avisos de las 8 y recordatorio de la tarde) y
**pg_net** (para que esos avisos llamen a la app).

Por eso hay dos caminos:

- **Camino A, recomendado: otro Supabase.** Otro proyecto en Supabase (otra cuenta, otra región o plan
  pago) o Supabase instalado en un servidor propio (es código abierto). Se mueve todo sin tocar la
  app: lleva 1 a 2 horas. Es lo mismo que hace todos los días la prueba del respaldo.
- **Camino B: PostgreSQL de otro proveedor** (Neon, AWS RDS, DigitalOcean, etc.). Los datos se mueven
  igual, pero hay que reemplazar Auth, la API de datos y Storage en el código. Es un proyecto de
  desarrollo de varias semanas, no una mudanza.

## Camino A: mudanza a otro Supabase (paso a paso)

### Antes de empezar

- Avisar a los alumnos de una ventana de 1 hora sin cargar entrenamientos (por WhatsApp).
- Tener a mano: la frase `BACKUP_PASSPHRASE`, acceso a GitHub, Cloudflare y la cuenta de Supabase nueva.

### 1. Exportar (en este orden)

1. Correr **Actions › Respaldo diario › Run workflow** justo antes de mudar, y esperar el tilde verde
   (así la copia tiene lo último y ya está probada).
2. Descargar el archivo de **Artifacts** y descifrarlo como dice [RESPALDO.md](RESPALDO.md). Contiene,
   en el orden en que se cargan: `roles.sql` → `schema.sql` → `data.sql` (incluye los usuarios de Auth) →
   `storage/` (archivos).

### 2. Crear el proyecto nuevo

1. Supabase › New project (región São Paulo, contraseña de base nueva guardada en el gestor).
2. Anotar su **Project ref** (el código de la dirección `https://REF.supabase.co`).

### 3. Importar

Seguir «Restaurar en un proyecto de Supabase nuevo» de [RESPALDO.md](RESPALDO.md): carga la base
con `scripts/respaldo/restaurar.sh` y los archivos con `scripts/respaldo/storage-subir.mjs`, y
comprueba que las cantidades coincidan.

**Usuarios:** viajan dentro de `data.sql` (`auth.users` y `auth.identities`) con la contraseña
cifrada, así que cada alumno entra con su misma contraseña. Las sesiones abiertas se cierran: cada
uno vuelve a iniciar sesión una vez.

**Notificaciones push:** las suscripciones están en la tabla `push_subscriptions` y siguen funcionando,
porque las claves VAPID viajan en `app_secrets`.

### 4. Apuntar la app a la base nueva

Todas las direcciones salen del Project ref. Cambiar `jixprysxcuyzpvreohgi` por el ref nuevo en
`SUPABASE_PROJECT_ID` de estos workflows: `publicar.yml`, `respaldo.yml`, `latido.yml`,
`control-semanal.yml`, `seguridad.yml`, `probar-registro.yml`, `leer-planificaciones.yml`,
`cargar-planificaciones.yml`.

En GitHub › Settings › Secrets and variables › Actions, actualizar:

| Secreto | Valor nuevo |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Token de la cuenta de Supabase nueva (Account › Access Tokens), si cambió la cuenta |
| `SUPABASE_DB_PASSWORD` | Contraseña de base del proyecto nuevo |

Variables de la app (las arma sola `publicar.yml` a partir del ref, no hay que cargarlas a mano):

| Variable | Dónde se usa | Qué es |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Celular y servidor | `https://REF.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Celular y servidor | Clave pública del proyecto nuevo |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo servidor (secreto de Cloudflare) | Clave secreta del proyecto nuevo |
| `NEXT_PUBLIC_SITE_URL` | Enlaces de invitación y contraseña | No cambia si la app sigue en la misma dirección |

Después: hacer el cambio en una rama, abrir el PR y publicarlo (o correr **Actions › Publicar** a mano).
`publicar.yml` además aplica las migraciones pendientes (`supabase db push`), configura las
direcciones permitidas de Auth y la dirección de los avisos diarios en `app_secrets`.

### 5. Comprobar

- Iniciar sesión como entrenador y como un alumno de prueba.
- Abrir una ficha con foto y un informe TPI.
- Correr **Actions › Control de seguridad** y **Actions › Respaldo diario**: los dos en verde.
- Al día siguiente, revisar que llegó el aviso de las 8.

### 6. Apagar el proyecto viejo

Esperar una semana con todo funcionando y recién ahí pausar o borrar el proyecto viejo en Supabase.

## Camino B: PostgreSQL de otro proveedor

1. **Base:** crear la base en el proveedor nuevo con las extensiones `pgcrypto`, `pg_cron` y `pg_net`
   (si el proveedor no tiene pg_net/pg_cron, los avisos se disparan con un cron externo que llame a
   `/api/avisos/diario` y `/api/avisos/pendientes` con el `daily_token` de `app_secrets`).
2. **Esquema:** las migraciones de `supabase/migrations/` (en orden de fecha) recrean todo desde cero,
   pero usan los esquemas `auth` y `storage` de Supabase: primero hay que crear un esquema `auth` con
   la tabla `users` y la función `auth.uid()` (que lea el usuario del token), o reemplazarlos.
3. **Datos:** `data.sql` del respaldo, con `SET session_replication_role = replica` (lo hace `restaurar.sh`).
4. **Usuarios:** exportar `auth.users` (email, `encrypted_password` en bcrypt, fechas). Cualquier
   sistema de cuentas que acepte contraseñas bcrypt importadas (Auth.js, Clerk, Keycloak, Lucia, etc.)
   mantiene las mismas contraseñas; los `id` de usuario tienen que conservarse porque las tablas
   `profiles`, `memberships` y `athletes.user_id` los usan.
5. **Código a cambiar:** `src/lib/supabase/` (clientes), los inicios de sesión de `src/app/(auth)/`,
   y todas las consultas `supabase.from(...)` / `.rpc(...)`: o se instala PostgREST apuntando a la base
   nueva (cambian menos cosas), o se reemplazan por consultas directas desde el servidor.
6. **Archivos:** copiar `storage/` a un almacenamiento S3 (Cloudflare R2 tiene 10 GB gratis) y cambiar
   `src/lib/athlete-photo.ts` y las subidas de fotos y TPI.

Recomendación: si algún día Supabase deja de servir, empezar por el Camino A (otra cuenta o Supabase
propio) y dejar el Camino B solo si hay un motivo fuerte.
