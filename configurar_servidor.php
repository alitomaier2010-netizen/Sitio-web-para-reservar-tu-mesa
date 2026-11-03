<?php
// Configuración inicial del servidor (ejecutar UNA vez por consola).
//
//   php configurar_servidor.php
//
// Pide los datos de MySQL, crea Frontend/api/config.local.php (que está en
// .gitignore y NO se sube al repositorio) y, si hace falta, importa
// "base de datos/non_stop.sql".
//
// No se puede abrir desde el navegador: si alguien entra por HTTP, responde 404.

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$base = __DIR__;
$configPath = $base . '/Frontend/api/config.local.php';
$sqlPath = $base . '/base de datos/non_stop.sql';

function preguntar(string $texto, string $default = ''): string {
    $sufijo = $default !== '' ? " [$default]" : '';
    fwrite(STDOUT, $texto . $sufijo . ': ');
    $linea = trim((string)fgets(STDIN));
    return $linea !== '' ? $linea : $default;
}

function preguntar_clave(string $texto): string {
    // En Linux intenta ocultar lo que se escribe.
    if (DIRECTORY_SEPARATOR === '/' && function_exists('shell_exec')) {
        @shell_exec('stty -echo');
        fwrite(STDOUT, $texto . ': ');
        $clave = trim((string)fgets(STDIN));
        @shell_exec('stty echo');
        fwrite(STDOUT, PHP_EOL);
        return $clave;
    }

    fwrite(STDOUT, $texto . ': ');
    return trim((string)fgets(STDIN));
}

function conectar(string $host, string $user, string $pass, bool $multi = false): PDO {
    $opciones = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ];
    if ($multi && defined('PDO::MYSQL_ATTR_MULTI_STATEMENTS')) {
        $opciones[PDO::MYSQL_ATTR_MULTI_STATEMENTS] = true;
    }
    return new PDO("mysql:host=$host;charset=utf8mb4", $user, $pass, $opciones);
}

fwrite(STDOUT, "=== Configuración de Non Stop ===\n\n");

if (is_file($configPath)) {
    fwrite(STDOUT, "Ya existe Frontend/api/config.local.php.\n");
    fwrite(STDOUT, "Si querés cambiarlo, borralo o editá ese archivo a mano.\n");
    exit(0);
}

$host = preguntar('Host de MySQL', '127.0.0.1');
$user = preguntar('Usuario de MySQL', 'nonstop');
$pass = preguntar_clave('Contraseña de MySQL');
$adminKey = preguntar('Clave del panel admin (vacío = generar una)', '');

if ($adminKey === '') {
    $adminKey = bin2hex(random_bytes(24));
}

try {
    $pdo = conectar($host, $user, $pass);

    // Si la base ya existe y el usuario tiene permiso, no hace falta CREATE
    // DATABASE (muchos usuarios de hosting no tienen ese privilegio global).
    try {
        $pdo->exec('USE non_stop');
    } catch (PDOException $e) {
        $pdo->exec('CREATE DATABASE IF NOT EXISTS non_stop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
        $pdo->exec('USE non_stop');
    }

    $hayTablas = (bool)$pdo->query("SHOW TABLES LIKE 'usuarios'")->fetchColumn();

    if (!$hayTablas) {
        fwrite(STDOUT, "\nLa base non_stop está vacía.\n");
        $respuesta = strtolower(preguntar('¿Importar "base de datos/non_stop.sql" ahora? (S/n)', 's'));

        if ($respuesta !== 'n') {
            if (!is_file($sqlPath)) {
                throw new RuntimeException('No se encontró "base de datos/non_stop.sql".');
            }

            $sql = file_get_contents($sqlPath);
            if ($sql === false) {
                throw new RuntimeException('No se pudo leer el archivo SQL.');
            }

            // La base ya está creada/seleccionada arriba. Sacamos el
            // CREATE DATABASE / USE del .sql para que también funcione con un
            // usuario de MySQL que no tenga permiso global de creación.
            $sql = preg_replace('/^\s*CREATE DATABASE[^;]*;\s*/i', '', $sql, 1);
            $sql = preg_replace('/^\s*USE\s+`?non_stop`?\s*;\s*/i', '', (string)$sql, 1);

            // PDO necesita habilitar multi-statements para ejecutar el .sql completo.
            $pdo = conectar($host, $user, $pass, true);
            $pdo->exec((string)$sql);
            $pdo->exec('USE non_stop');

            $hayTablas = (bool)$pdo->query("SHOW TABLES LIKE 'usuarios'")->fetchColumn();
            if ($hayTablas) {
                fwrite(STDOUT, "Base importada correctamente.\n");
            } else {
                fwrite(STDERR, "No se pudieron crear las tablas automáticamente. Importá el .sql desde phpMyAdmin.\n");
            }
        }
    } else {
        fwrite(STDOUT, "La base non_stop ya tiene tablas; no se toca.\n");
    }
} catch (Throwable $e) {
    fwrite(STDERR, "\nERROR: " . $e->getMessage() . "\n");
    fwrite(STDERR, "Revisá el usuario y la contraseña de MySQL. En Ubuntu, 'root' suele usar auth_socket y no sirve para PHP: creá un usuario aparte y dale permisos sobre non_stop.\n");
    fwrite(STDERR, "Si la base non_stop todavía no existe, creala primero desde phpMyAdmin.\n");
    exit(1);
}

$contenido = "<?php\n";
$contenido .= "// Generado por configurar_servidor.php. NO se sube al repositorio.\n\n";
$contenido .= "define('DB_HOST', " . var_export($host, true) . ");\n";
$contenido .= "define('DB_NAME', 'non_stop');\n";
$contenido .= "define('DB_USER', " . var_export($user, true) . ");\n";
$contenido .= "define('DB_PASS', " . var_export($pass, true) . ");\n";
$contenido .= "define('DB_CHARSET', 'utf8mb4');\n\n";
$contenido .= "define('ADMIN_KEY', " . var_export($adminKey, true) . ");\n";
$contenido .= "define('PUBLIC_NOMBRE', 'Aramis');\n";
$contenido .= "define('PUBLIC_INSTAGRAM', 'ara.nonstop');\n";

if (file_put_contents($configPath, $contenido, LOCK_EX) === false) {
    fwrite(STDERR, "\nERROR: no se pudo escribir $configPath\n");
    fwrite(STDERR, "Revisá los permisos de la carpeta Frontend/api.\n");
    exit(1);
}

@chmod($configPath, 0644);

fwrite(STDOUT, "\nListo. Se creó Frontend/api/config.local.php\n");
fwrite(STDOUT, "Clave del panel admin: $adminKey\n\n");
fwrite(STDOUT, "Probá en el navegador:\n");
fwrite(STDOUT, "  http://server-prog/Maier/Frontend/api/estado.php\n");
fwrite(STDOUT, "Tiene que devolver {\"ok\":true,\"db\":true,...}\n");
