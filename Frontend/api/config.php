<?php
// Configuración Non Stop.
//
// Los valores sensibles (contraseña de MySQL y clave del panel admin) viven en
// config.local.php, que NO se sube al repositorio. Si ese archivo no existe, se
// usan estos valores por defecto (los del MySQL del servidor del colegio).
//
// Para poner el sitio en marcha: copiá config.example.php a config.local.php y
// completá DB_PASS y ADMIN_KEY.

$configLocal = __DIR__ . '/config.local.php';
$configLocalExiste = is_file($configLocal);
if ($configLocalExiste) {
    require_once $configLocal;
}

// Sirve para que db.php pueda avisar claramente si falta configurar MySQL.
if (!defined('CONFIG_LOCAL_PRESENTE')) define('CONFIG_LOCAL_PRESENTE', $configLocalExiste);

if (!defined('DB_HOST')) define('DB_HOST', '127.0.0.1');
if (!defined('DB_NAME')) define('DB_NAME', 'non_stop');
if (!defined('DB_USER')) define('DB_USER', 'phpmyadmin');
if (!defined('DB_PASS')) define('DB_PASS', 'RedesInformaticas');
if (!defined('DB_CHARSET')) define('DB_CHARSET', 'utf8mb4');

// Si no hay clave local, el panel admin queda deshabilitado (clave imposible).
if (!defined('ADMIN_KEY')) define('ADMIN_KEY', 'CAMBIAR_EN_config.local.php');

if (!defined('PUBLIC_NOMBRE')) define('PUBLIC_NOMBRE', 'Aramis');
if (!defined('PUBLIC_INSTAGRAM')) define('PUBLIC_INSTAGRAM', 'ara.nonstop');

// Para reservar y sacar consumo hace falta una cuenta. Máximo de reservas
// activas por cuenta (pendientes o confirmadas, de hoy en adelante).
if (!defined('RESERVAS_MAX_CUENTA')) define('RESERVAS_MAX_CUENTA', 10);

// Aviso que se muestra al reservar.
if (!defined('AVISO_RESERVA')) define('AVISO_RESERVA', 'Si no estás en puerta antes de las 2:30 AM, se pierde la seña y la mesa.');

// El boliche y la base trabajan en hora de Argentina. Sin esto, PHP usa la
// zona horaria de php.ini (acá estaba en Europe/Berlin) y las fechas de las
// reservas y las ventanas de los límites de intentos quedaban corridas.
date_default_timezone_set('America/Argentina/Buenos_Aires');
