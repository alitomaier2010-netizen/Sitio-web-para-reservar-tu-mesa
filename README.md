# Non Stop · Reservá tu mesa

Sitio web para reservar mesas en Non Stop. Mapa interactivo del salón con info por
mesa (sector, capacidad, precio y consumo mínimo según el día) y reserva guardada
en MySQL + mensaje para Instagram.

**Entrada: `portada.html`** con tres botones: reservar mesa, precios de barra
(carta) y "Salir - Consumo" (elegir zona y sacar consumo). Para **reservar mesa y
sacar consumo hace falta una cuenta**; sin cuenta solo se puede mirar el mapa, la
carta y las zonas.

## Estructura

```
portada.html             portada (suelta en la raíz): login / registro + los 3 botones
index.html               respaldo: redirige a portada.html si el .htaccess no se aplica
.htaccess                portada como página de inicio + headers de seguridad
configurar_servidor.php  asistente para crear config.local.php e importar MySQL (CLI)

Frontend/               resto del sitio + backend
  portada.js             login / registro / solo mirar + saludo
  estado.js              badge de la base (MySQL conectado / desconectado)
  carta.html              carta de barra (formato de 2 columnas)
  carta.js                render de la carta desde la API
  consumo.html            "Salir - Consumo": zona + personas + monto
  consumo.js              render, resumen en vivo y POST
  index.html              mapa + botón ⚙ + link Admin
  admin.html              panel admin (pendiente/confirmada/cancelada)
  style.css               estilos (mapa, panel, form, admin, portada, carta, badge)
  script.js               lógica: hotspots, fechas reales, form, POST reserva, modo edición
  data.js                 fallback si MySQL/PHP no responden
  .htaccess               sin listado de carpetas + headers de seguridad
  carta.jpeg             carta original (referencia; la web usa MySQL)
  Mapas-limpio.jpg / Mapas de mesas de frente.jpeg
  Nuevo boceto y pantalla de carga/   bocetos a mano (referencia de diseño)
  api/
    config.php            carga config.local.php y define valores por defecto
    config.example.php    plantilla de configuración local
    config.local.php      claves reales (NO se sube a GitHub)
    db.php                PDO + fechas + helpers JSON + auth del admin
    session.php           sesiones, rate limit y helpers de cuenta
    auth/registro.php     POST crea cuenta e inicia sesión
    auth/login.php        POST valida contraseña e inicia sesión
    auth/logout.php       POST cierra sesión
    auth/sesion.php       GET devuelve la cuenta logueada (o null)
    estado.php            GET chequeo liviano para el badge de la base
    fechas.php            GET -> { hoy, viernes, sabado }
    mesas.php             GET ?dia&fecha -> 112 mesas con disponible/estado/precio PARA ESA FECHA
    reservar.php          POST { mesa_id, dia | fecha_evento, cliente_nombre, cliente_contacto }
    admin.php             GET lista / POST cambia estado / POST guarda posiciones del mapa
    carta.php             GET -> categorías + productos + promo vigente + formas de pago
    consumo.php           GET zonas / POST registra el consumo

base de datos/
  non_stop.sql            esquema completo + datos (para una base vacía)
  actualizar_servidor.sql actualiza una base ya cargada sin borrar datos
                          (cuenta admin y posiciones de las mesas)
```

## Servidor del colegio (Linux + git)

El sitio y los datos viven en el servidor del colegio. El servidor tiene un
clone del repositorio en la carpeta que se abre como `https://server-prog/Maier`
y la base se administra en `https://server-prog/phpmyadmin`.

1. En el servidor: `git pull` para traer los archivos actualizados.
2. Una sola vez: `php configurar_servidor.php`. Pide host, usuario y contraseña
   de MySQL; crea `Frontend/api/config.local.php` (ignorado por git) y, si la
   base está vacía, importa `base de datos/non_stop.sql`.
3. Verificar: `http://server-prog/Maier/Frontend/api/estado.php` tiene que
   devolver `{"ok":true,"db":true,...}`.
4. Si `/Maier` muestra el listado de archivos, el `index.html` de la raíz
   redirige a `portada.html`. Para que Apache aplique los `.htaccess` (headers,
   bloqueo de `.git`/`.sql`, `Options -Indexes`) el admin tiene que habilitar
   `AllowOverride`.

`config.local.php` está en `.gitignore`: no se sube a GitHub y un `git pull` no
lo pisa. Si se cambia la contraseña de MySQL, se edita ese archivo en el
servidor o se borra y se vuelve a correr el asistente.

### Actualizar una base que ya está cargada

`non_stop.sql` usa `CREATE TABLE` sin `IF NOT EXISTS`: sirve para una base vacía.
Volver a importarlo sobre una base cargada tira `Table already exists`, y si se
borra la base para importarlo de cero se pierden las reservas, las cuentas y las
posiciones que guardó el admin.

Para una base que ya existe se usa `base de datos/actualizar_servidor.sql`: en
phpMyAdmin elegí la base `non_stop` > pestaña **SQL** > pegá el archivo >
**Continuar**. No borra nada y se puede correr varias veces. Asegura la cuenta
admin y pone las mesas en las posiciones del archivo (pisa las del servidor).

### Las posiciones de las mesas

Las mueve la cuenta admin desde el mapa (⚙ Editar mapa > Guardar posiciones) y
se guardan en la tabla `mesas` de la base **en la que estás**. Todas las cuentas
(y quien mira sin cuenta) leen esa misma tabla, así que el cambio se ve enseguida al
recargar. Lo que se mueve en otra base (otra PC) no llega solo al servidor.

## Cuentas de usuario

- **Registro**: nombre completo + correo + contraseña (mínimo 8 caracteres).
- **Login**: correo + contraseña. La contraseña se guarda con `password_hash()`
  (bcrypt) y se valida con `password_verify()`; nunca en texto plano.
- **Solo mirar (sin cuenta)**: no crea usuario y muestra el mensaje patrocinador
  de Non Stop. Se puede ver el mapa, la carta y las zonas, pero **no reservar ni
  sacar consumo**: el mapa y la página de consumo muestran un botón para iniciar
  sesión (`portada.html?entrar=1`) y la API responde 401 sin sesión.
- La sesión dura **30 días** (cookie `NS_SESION`, HttpOnly, SameSite=Lax) y se
  regenera el ID al entrar.
- Si hay sesión, la portada saluda con el nombre de la cuenta y los formularios de
  reserva/consumo precargan el nombre.
- Límite de intentos: login 8 fallos / 15 min, registro 5 / hora, reservas
  12 / 10 min y consumos 6 / 10 min por IP o correo.
- **Tope de reservas activas** (pendientes o confirmadas, de hoy en adelante):
  **10 por cuenta**. La cuenta admin no tiene tope. Se cambia en `config.php`
  (`RESERVAS_MAX_CUENTA`).

## Las tres secciones

**1. Reservar mesa** (`index.html`) — el mapa de siempre.

- **Disponibilidad por fecha**: viernes y sábado independientes. Una mesa reservada
  un sábado sigue libre el viernes. Lo define `reservas` (`pendiente`/`confirmada`
  bloquean), con `UNIQUE(mesa_id, fecha_evento)` + transacción `SELECT ... FOR UPDATE`
  anti doble-click. `mesas.estado` queda solo para fuera de servicio.
- **Fechas reales**: `api/fechas.php` calcula el próximo viernes/sábado (si hoy es
  sábado, devuelve hoy). El frontend muestra "Sábado 3 oct" y guarda `fecha_evento`.
- **Reserva**: form nombre + contacto → `POST api/reservar.php` → guarda con foto de
  `precio/consumo_acordado` → copia el mensaje del servidor → abre Instagram.
  Acepta mandar `dia` **o** solo `fecha_evento` (lo deriva del día de la semana).
- **Validaciones**: solo viernes/sábado, desde hoy y hasta un año, sin `<>` en nombre
  o contacto, límite de intentos por IP/cuenta y tope de reservas activas.
- **Horario de llegada**: el form y el mensaje de Instagram avisan que si no están
  en puerta antes de las 2:30 AM se pierde la seña y la mesa (`AVISO_RESERVA` en
  `config.php`).
- **Anti desync**: la fuente es MySQL (`api/mesas.php`). `data.js` es solo fallback.
- **Modo edición ⚙** (solo cuenta admin): arrastrás las mesas o las movés con las
  flechas y "Guardar posiciones" hace `UPDATE mesas SET pos_x/pos_y`.
- **Admin**: `admin.html` entra con la sesión de la cuenta admin (o con la clave
  `X-Admin-Key`). Filtra por estado y confirma/cancela; al cancelar se libera la
  fecha. Muestra también la cuenta asociada, si la hay.

**2. Precios barra** (`carta.html`) — la carta con el formato del boceto: dos
columnas, cada producto con **P.L** (precio lista, tachado) y **Desc. Efect.**
(efectivo). La promo vigente se destaca arriba y las formas de pago abajo.
Todo sale de MySQL: `carta_categorias` (con `columna` izq/der y `nota` del tipo
"INCLUYE 2 VASOS"), `carta_productos` y `promos`.

**3. Salir - Consumo** (`consumo.html`) — **no es una reserva de mesa**: elegís una
**zona** y sacás un consumo para pasar la noche.

- Elegís zona (las de `zonas_consumo` con `activo = TRUE`), cuántas personas van
  (máximo 6) y el monto del consumo (sin mínimo, lo elige la persona).
- El **adicional de zona se cobra una sola vez**, no por persona:
  Escenario 40.000 · Backstage 30.000 · Palco Tincho y Palco Canepa 20.000 ·
  VIP, Ultra VIP, Platea y VIP Suite sin adicional. Gradas está desactivada.
- El adicional **se calcula siempre en el servidor** leyendo la tabla; el cliente no
  puede mandarlo. `total = consumo + adicional`.
- No hay pago online: guarda en `consumos`, copia el mensaje y abre Instagram para
  coordinar y pagar el precinto presencialmente.

## Badge de la base de datos

Todas las páginas muestran abajo a la derecha un pequeño cuadrado con un ícono de
base de datos y una marca de estado:

- **✓ verde**: PHP y MySQL responden (`api/estado.php`).
- **✕ roja**: no se pudo conectar.

Reemplaza los viejos textos de "Conectando..." / "Modo offline". Se actualiza solo
cada 30 segundos y al volver a la pestaña.

## Configurar

- **Secretos**: `Frontend/api/config.local.php` (ignorado por git) con `DB_PASS` y
  `ADMIN_KEY`. `config.php` solo tiene valores por defecto y carga el local.
- **Admin**: entrar a `admin.html` y pegar la clave de `config.local.php`. La clave
  viaja en el header `X-Admin-Key`, no en la URL, así no queda en los logs.
- Precios/capacidades: se editan en MySQL (`precios`, `sectores`); el frontend los
  lee de la API. `data.js` queda como espejo offline (actualizalo si cambiás precios).
- Carta: `carta_categorias`, `carta_productos`, `promos`, `formas_pago`.
- Consumo: `zonas_consumo` (nombre + `consumo_adicional` + `activo`) y `consumos`.
  Para cambiar el adicional: `UPDATE zonas_consumo SET consumo_adicional = ...`.
- Para abrir/cerrar una zona: `UPDATE zonas_consumo SET activo = TRUE/FALSE`.

## Seguridad aplicada

- Contraseña de MySQL y clave admin fuera del repositorio (`config.local.php`).
- Consultas con prepared statements; whitelists para día/estado/zona.
- Salida del admin escapada en HTML (se corrigió un XSS almacenado).
- Validación de fechas (pasado y +365 días) y rechazo de `<>` en datos de contacto.
- Rate limiting en login, registro, reservas y consumos.
- Sesiones con cookie HttpOnly/SameSite, ID regenerado al entrar.
- `.htaccess`: sin listado de carpetas, bloqueo de `config.local.php`, `.sql`,
  `.log`, `.env` y headers `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy` y CSP.
- Errores de PHP al log, nunca en la respuesta HTTP.
