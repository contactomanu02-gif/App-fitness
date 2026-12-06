# Copias de seguridad: cómo hacerlas, bajarlas y restaurarlas

## Qué se guarda y dónde

- **Todos los días a las 4:17** (hora de Argentina) el workflow «Respaldo diario» copia:
  - la base de datos completa (tablas, reglas de acceso, funciones y datos),
  - los usuarios y sus accesos (Auth: `auth.users` y `auth.identities`, con las contraseñas cifradas),
  - todos los archivos de Storage (fotos de perfil, fotos de ejercicios, informes TPI).
- Todo va en **un solo archivo cifrado** (`respaldo-AAAA-MM-DD.tgz.gpg`) con la frase `BACKUP_PASSPHRASE`.
  Sin esa frase el archivo no se puede abrir: guardala en el gestor de contraseñas.
- Se guarda en GitHub (fuera de Supabase), pestaña **Actions › Respaldo diario › (una ejecución) › Artifacts**:
  - las diarias, 30 días;
  - la de cada **domingo** y la del **día 1** de cada mes, 90 días (el máximo de GitHub).
- **Cada copia se prueba sola:** se restaura en una base de Supabase vacía dentro de GitHub y se
  comparan las filas de cada tabla, los usuarios y los archivos. Si no coincide, el workflow queda
  en rojo y GitHub manda un mail.

## Hacer una copia a mano (cuando quieras)

1. En GitHub, entrá al repositorio › **Actions** › **Respaldo diario**.
2. Botón **Run workflow** › **Run workflow**.
3. En unos 3 minutos aparece con tilde verde. Adentro, abajo de todo, en **Artifacts**, está el archivo.

## Guardar una copia fuera de GitHub (recomendado una vez por mes)

1. Abrí la última ejecución verde de «Respaldo diario» y descargá el archivo de **Artifacts**
   (baja un `.zip` que adentro tiene el `.tgz.gpg`).
2. Subí ese `.zip` a tu Google Drive, a una carpeta «Respaldos app». Ya está cifrado: aunque
   alguien lo vea, sin la frase no sirve.

## Abrir una copia (descifrar)

En una compu con Linux o Mac (o pedíselo a Claude con el archivo y la frase en un entorno seguro):

```bash
unzip respaldo-2026-12-06.zip
gpg --batch --pinentry-mode loopback --passphrase 'LA-FRASE' -d respaldo-2026-12-06.tgz.gpg > respaldo.tgz
mkdir respaldo && tar xzf respaldo.tgz -C respaldo
```

Adentro quedan:

| Archivo | Qué es |
| --- | --- |
| `roles.sql` | Roles de la base |
| `schema.sql` | Estructura: tablas, reglas (RLS), funciones, disparadores |
| `data.sql` | Todos los datos, incluidos los usuarios de Auth |
| `storage/` | Los archivos, con `indice.json` (qué depósito y nombre tiene cada uno) |
| `resumen.json` | Fecha, cantidad de filas por tabla y cantidad de archivos |

## Restaurar en un proyecto de Supabase nuevo

Sirve si se pierde el proyecto o para probar en uno aparte. **Nunca** restaurar encima del proyecto
que usan los alumnos sin hablarlo antes.

1. Crear un proyecto nuevo en Supabase (misma región: São Paulo). Anotar su contraseña de base.
2. En el proyecto nuevo: **Connect › Session pooler** y copiar la dirección `postgresql://...`.
3. Cargar la base (desde la carpeta del repositorio, con `psql` instalado):

   ```bash
   scripts/respaldo/restaurar.sh respaldo "postgresql://postgres.REF:CLAVE@HOST:5432/postgres"
   ```

4. Subir los archivos (la clave `service_role` del proyecto NUEVO está en **Project Settings › API Keys**):

   ```bash
   SUPABASE_URL=https://REF.supabase.co SERVICE_KEY=clave-service-role node scripts/respaldo/storage-subir.mjs respaldo/storage
   ```

5. Comprobar: `psql "postgresql://..." -tA -f scripts/respaldo/contar.sql` tiene que dar las mismas
   cantidades que `resumen.json`.
6. Los alumnos entran con su **misma contraseña** (las contraseñas viajan cifradas dentro de `data.sql`).
7. Para que la app use el proyecto nuevo, seguir el paso «Apuntar la app a la base nueva» de
   [MIGRACION.md](MIGRACION.md).
