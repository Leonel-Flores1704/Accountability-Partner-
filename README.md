# AppMobile · Hábitos

Aplicación Ionic, Angular y TypeScript para planificar hábitos, registrar avances y consultar estadísticas. Admite hábitos de tipo lista de verificación y cronómetro, con frecuencia diaria, semanal por días seleccionados o de una sola vez.

## Arquitectura

- Ionic y Capacitor. La aplicación muestra el flujo de hábitos, el perfil con foto y el panel de administración de usuarios. Configura la conexión mediante Capacitor Preferences.
- PHP y MySQL/MariaDB. La API REST administra usuarios, hábitos, avances, estadísticas, avatares y dispositivos Bluetooth. El archivo de entrada es `backend/api.php`.
- Node.js y GraphQL. El servicio en `graphql-server/` consulta los registros de hábitos del usuario autenticado y permite descargarlos a SQLite desde la pantalla **Registros de Hábitos**.
- Almacenamiento del dispositivo. SQLite guarda usuarios previamente autenticados y registros descargados. La caché de **Hoy** y la cola de avances se guardan en el almacenamiento local, separados por cuenta y servidor.

## Preparar MySQL desde cero

Requisitos para la instalación local

- Node.js 24.15 o posterior de la rama 24, con npm.
- PHP 8.1 o posterior con PDO MySQL y un servidor como Apache de XAMPP.
- MySQL 8 o MariaDB 10.4 o posterior. Para Android, JDK 21, Android SDK 36 y un teléfono o emulador.

Desde la raíz del repositorio, crea la base e importa las seis tablas. En XAMPP para Windows, cambia `mysql` por `C:\xampp\mysql\bin\mysql.exe` si el ejecutable está fuera del PATH. Si tu instalación local de XAMPP tiene la contraseña predeterminada vacía, pulsa Enter cuando la solicite.

    mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS appmovil CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    mysql -u root -p appmovil -e "source backend/schema.sql"

[El esquema](backend/schema.sql) crea `roles`, `users`, `api_tokens`, `habits`, `habit_logs` y `ble_device_logs`. Incluye los roles `admin` (1) y `user` (2). Crea la primera cuenta desde **Registro** y luego inicia sesión. Si vas a administrar usuarios, asigna el rol 1 a la cuenta autorizada por medio de MySQL y vuelve a iniciar sesión con ella.

## Iniciar los servidores

1. Copia `backend/api.php` a `C:\xampp\htdocs\appmovil-backend\api.php` y arranca Apache y MySQL. Desde el navegador, abre `http://localhost/appmovil-backend/api.php?resource=habits`. La API debe devolver un JSON que solicita `user_id`.
2. El PHP acepta `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` y `DB_PASSWORD` en el entorno de Apache. Los valores predeterminados corresponden a XAMPP local con la base `appmovil`.
3. Para habilitar **Registros de Hábitos** en línea, abre otra terminal y ejecuta los comandos siguientes. GraphQL escucha en `http://localhost:4000/graphql`. Si el servidor de base de datos usa otros valores, agrega las mismas variables `DB_*` a `graphql-server/.env`. Puedes cambiar el puerto con `PORT`.

   ```powershell
   cd graphql-server
   npm ci
   npm start
   ```

## Ejecutar la aplicación

En la raíz del repositorio, ejecuta `npm ci` y luego `npm start` para abrir la versión web en `http://localhost:4200`.

Para Android, desde la misma raíz

    npm run build
    npx cap sync android
    npx cap run android

En la pantalla de inicio de sesión, configura la **IP del servidor**. Usa `localhost` si la web y la API corren en la misma computadora. En un teléfono, usa la IP de la computadora en la red local y conecta ambos dispositivos a esa red. Usa **Fuentes de datos** para cambiar el protocolo, el puerto de PHP o el puerto de GraphQL. La prueba de SQLite, cámara y Bluetooth se realiza en la aplicación nativa.

## Operaciones principales

| Acción | API |
| --- | --- |
| Registrar cuenta e iniciar sesión | REST `POST ?action=register` y `POST ?action=login`. |
| Consultar, crear, editar y archivar hábitos | REST `GET`, `POST`, `PATCH` y `DELETE` con `?resource=habits`. Archivar mantiene los registros históricos. |
| Completar, deshacer o guardar avance del cronómetro | REST `POST ?action=sync_habit_log`, con token Bearer y los campos `operation`, `habit_id`, `date` y `progress_time` cuando corresponda. |
| Ver estadísticas | REST `GET ?action=stats&user_id=…`. |
| Consultar o descargar registros | GraphQL `POST /graphql`, consulta paginada `habitLogs` con token Bearer. |
| Cambiar foto de perfil | REST `POST ?action=upload_avatar` con token Bearer. |

## Probar el flujo offline

1. Inicia sesión con conexión, crea un hábito diario de lista y otro con cronómetro, y abre **Hoy** para guardar el catálogo. En **Registros de Hábitos**, usa **Sincronizar a SQLite** si también quieres consultar el historial descargado offline.
2. Desactiva las conexiones. En **Hoy**, completa un hábito, prueba deshacerlo y guarda el progreso parcial de un cronómetro. El estado se actualiza localmente y aparece el número de cambios por sincronizar. Cierra y abre la app para comprobar que los cambios persisten.
3. Restablece la conexión. **Hoy** envía la cola en orden y recarga los datos. Comprueba que el contador baja a cero y que el avance aparece en los registros en línea. Si PHP estaba caído, vuelve a iniciarlo y desliza hacia abajo para reintentar.
4. Si la sesión era solo local o el token expiró, vuelve a iniciar sesión con la misma cuenta para enviar los cambios guardados.

La cola conserva la fecha original según la zona horaria de la cuenta. Tras cambiar de día, **Hoy** calcula los hábitos previstos con el catálogo guardado. Crear, editar o archivar hábitos, consultar estadísticas actualizadas y subir la foto requieren conexión al servidor. Los registros históricos descargados a SQLite se actualizan con el botón de sincronización de **Registros de Hábitos**.

## Comprobaciones

Instala Chrome o define `CHROME_BIN` con la ruta de su ejecutable si Karma no lo encuentra.

    npm run build
    npm test -- --watch=false --browsers=ChromeHeadless
    php -l backend/api.php
