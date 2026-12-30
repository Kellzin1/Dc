# Dofus Registro Bot

Bot de Discord que permite a cada miembro registrar un personaje de Dofus mediante un botón y un formulario modal. El bot cambia el apodo del miembro y guarda el registro en PostgreSQL.

## Comandos

- `/panel`: publica el panel de registro. Requiere permiso **Gestionar servidor**.
- `/corregir usuario personaje`: cambia el apodo y actualiza el registro existente. Requiere permiso **Gestionar servidor**.

## Requisitos

- Node.js 20 o superior.
- Una aplicación/bot creado en Discord Developer Portal.
- PostgreSQL.

## Variables de entorno

- `DISCORD_TOKEN`: token del bot. Mantener secreto.
- `CLIENT_ID`: Application ID de Discord.
- `GUILD_ID`: ID del servidor donde registrar comandos.
- `DATABASE_URL`: cadena de conexión PostgreSQL.
- `PGSSL`: opcional, `true` solo si el proveedor exige SSL.

## Permisos de Discord

Al invitar el bot, seleccionar los scopes `bot` y `applications.commands`. Permisos requeridos: `View Channels`, `Send Messages`, `Embed Links` y `Manage Nicknames`. El rol del bot debe quedar por encima de los roles de los miembros a los que cambiará el apodo. No puede cambiar el apodo del dueño del servidor y tampoco puede modificar miembros cuyo rol más alto sea igual o superior al suyo.

## Despliegue en Railway

1. Subir estos archivos a un repositorio privado de GitHub.
2. En Railway, crear un proyecto desde ese repositorio.
3. Añadir un servicio PostgreSQL al proyecto.
4. En las variables del servicio del bot, configurar `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID` y `DATABASE_URL` (referenciada desde el servicio PostgreSQL).
5. Desplegar. El comando de inicio es `npm start`.

La tabla se crea automáticamente al iniciar el bot.

## Seguridad

Nunca subir `.env`, tokens ni credenciales a GitHub. Si un token se expone, regenerarlo desde Discord Developer Portal.
