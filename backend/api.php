<?php
declare(strict_types=1);

const DB_HOST = 'localhost';
const DB_NAME = 'appmovil';
const DB_USER = 'root';
const DB_PASSWORD = '';
const ALLOWED_ORIGIN = '*';

const USER_COLUMNS = 'id, name, email, role_id, avatar_url, timezone, gender, created_at';
const DEFAULT_TIMEZONE = 'America/Mexico_City';
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const HABIT_TYPES = ['CHECK', 'TIMER'];
const FREQUENCIES = ['DAILY', 'SPECIFIC_DAYS', 'ONCE'];
const TIMES_OF_DAY = ['MORNING', 'AFTERNOON', 'EVENING', 'ANY'];
const HABIT_FIELDS = [
    'title', 'description', 'color', 'icon', 'priority', 'type', 'timer_duration',
    'frequency_type', 'specific_days', 'time_of_day', 'target_date', 'start_date', 'reminder_time',
];

header('Access-Control-Allow-Origin: ' . ALLOWED_ORIGIN);
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204); // solicitud procesada con exito
    exit;
}

/* =========================================================
 * HELPERS GENERALES
 * ========================================================= */

function respond(int $status, mixed $data = null, ?string $message = null): never
{
    http_response_code($status);
    $body = ['status' => $status];
    if ($message !== null) $body['message'] = $message;
    if ($data !== null) $body['data'] = $data;
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

function requestBody(): array
{
    $body = json_decode(file_get_contents('php://input'), true);
    if (!is_array($body)) respond(400, null, 'A valid JSON object is required.');
    return $body;
}

function str(mixed $value): string
{
    return is_scalar($value) ? trim((string) $value) : '';
}

/* =========================================================
 * USUARIOS
 * ========================================================= */

function userOutput(array $user): array
{
    // Ocultamos la contraseña antes de enviar los datos al Frontend (Angular)
    unset($user['password']);
    $user['id'] = (int) $user['id'];
    if (isset($user['role_id'])) $user['role_id'] = (int) $user['role_id'];
    return $user;
}

function validateUser(array $input, bool $isCreate, bool $isReplace = false): array
{
    $allowed = ['name', 'email', 'password', 'role_id', 'avatar_url', 'timezone', 'gender'];
    $data = array_intersect_key($input, array_flip($allowed));

    foreach (['name', 'email'] as $field) {
        if (($isCreate || $isReplace) && empty($data[$field])) respond(422, null, "$field is required.");
    }
    if (isset($data['email']) && !filter_var($data['email'], FILTER_VALIDATE_EMAIL)) respond(422, null, 'Email is invalid.');
    if (($isCreate || $isReplace) && empty($data['password'])) respond(422, null, 'Password is required.');
    if (isset($data['password']) && strlen((string) $data['password']) < 8) respond(422, null, 'Password must have at least 8 characters.');

    // Validación para asegurarse de que el role_id es un número (1 o 2)
    if (isset($data['role_id'])) {
        $data['role_id'] = (int) $data['role_id'];
        if (!in_array($data['role_id'], [1, 2], true)) {
            respond(422, null, 'Role ID is invalid. Must be 1 or 2.');
        }
    }

    // Zona horaria: debe ser un identificador IANA válido (ej. America/Mexico_City)
    if (array_key_exists('timezone', $data) && ($data['timezone'] === null || $data['timezone'] === '')) {
        unset($data['timezone']);
    }
    if (isset($data['timezone']) && !in_array($data['timezone'], timezone_identifiers_list(), true)) {
        respond(422, null, 'Timezone is invalid.');
    }

    // Avatar: URL o base64 (null o string vacío para quitarla)
    if (array_key_exists('avatar_url', $data) && ($data['avatar_url'] === null || $data['avatar_url'] === '')) {
        $data['avatar_url'] = null;
    } elseif (isset($data['avatar_url']) && !is_string($data['avatar_url'])) {
        respond(422, null, 'avatar_url is invalid.');
    }

    // Género: Masculino o Femenino (o null)
    if (array_key_exists('gender', $data) && ($data['gender'] === null || $data['gender'] === '')) {
        $data['gender'] = null;
    }
    if (isset($data['gender']) && !in_array($data['gender'], ['Masculino', 'Femenino'], true)) {
        respond(422, null, 'Gender must be Masculino or Femenino.');
    }

    return $data;
}

function createUser(PDO $db, array $data): array
{
    $query = $db->prepare('INSERT INTO users (name, email, password, role_id, timezone, gender, avatar_url) VALUES (?, ?, ?, ?, ?, ?, ?)');
    try {
        $query->execute([
            $data['name'],
            strtolower($data['email']),
            password_hash($data['password'], PASSWORD_DEFAULT),
            $data['role_id'] ?? 2, // Asigna el rol 2 por defecto si no se envía
            $data['timezone'] ?? DEFAULT_TIMEZONE,
            $data['gender'] ?? null,
            $data['avatar_url'] ?? null,
        ]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') respond(409, null, 'This email already exists.');
        throw $e;
    }
    $select = $db->prepare('SELECT ' . USER_COLUMNS . ' FROM users WHERE id = ?');
    $select->execute([(int) $db->lastInsertId()]);
    return userOutput($select->fetch(PDO::FETCH_ASSOC));
}

/* =========================================================
 * HÁBITOS: fechas y frecuencia
 * ========================================================= */

function getUserTimezone(PDO $db, int $userId): string
{
    $query = $db->prepare('SELECT timezone FROM users WHERE id = ?');
    $query->execute([$userId]);
    $tz = $query->fetchColumn();
    if ($tz === false) respond(404, null, 'User not found.');
    return in_array($tz, timezone_identifiers_list(), true) ? $tz : DEFAULT_TIMEZONE;
}

// "Hoy" según la zona horaria del usuario (no la del servidor)
function todayString(string $tz): string
{
    return (new DateTimeImmutable('now', new DateTimeZone($tz)))->format('Y-m-d');
}

function dayOfWeek(string $date): int
{
    return (int) (new DateTimeImmutable($date))->format('w'); // 0 = domingo ... 6 = sábado
}

function validDate(mixed $value): ?string
{
    if (!is_string($value)) return null;
    $d = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    return ($d && $d->format('Y-m-d') === $value) ? $value : null;
}

function validTime(mixed $value): ?string
{
    if (!is_string($value)) return null;
    if (!preg_match('/^([01]\d|2[0-3]):([0-5]\d)(:([0-5]\d))?$/', $value, $m)) return null;
    return sprintf('%s:%s:%s', $m[1], $m[2], $m[4] ?? '00');
}

// ¿Le toca a este hábito en la fecha dada?
function isScheduled(array $habit, string $date): bool
{
    switch ($habit['frequency_type']) {
        case 'ONCE':
            return $date === $habit['target_date'];
        case 'DAILY':
            return $date >= $habit['start_date'];
        case 'SPECIFIC_DAYS':
            return $date >= $habit['start_date']
                && in_array(dayOfWeek($date), $habit['specific_days'] ?? [], true);
    }
    return false;
}

function habitOutput(array $habit): array
{
    $habit['id'] = (int) $habit['id'];
    $habit['user_id'] = (int) $habit['user_id'];
    $habit['timer_duration'] = $habit['timer_duration'] !== null ? (int) $habit['timer_duration'] : null;
    $habit['specific_days'] = $habit['specific_days'] !== null
        ? (json_decode((string) $habit['specific_days'], true) ?: [])
        : null;
    $habit['is_active'] = (bool) $habit['is_active'];
    return $habit;
}

function findHabit(PDO $db, int $id): array
{
    $query = $db->prepare('SELECT * FROM habits WHERE id = ?');
    $query->execute([$id]);
    $habit = $query->fetch(PDO::FETCH_ASSOC);
    if (!$habit) respond(404, null, 'Habit not found.');
    return habitOutput($habit);
}

// Valida y normaliza TODOS los campos configurables de un hábito
function validateHabit(array $in, string $today): array
{
    $title = str($in['title'] ?? '');
    if ($title === '') respond(422, null, 'title is required.');
    if (mb_strlen($title) > 120) respond(422, null, 'title must have at most 120 characters.');

    $description = str($in['description'] ?? '');

    $color = str($in['color'] ?? '#3880FF');
    if (!preg_match('/^#[0-9A-Fa-f]{6}$/', $color)) respond(422, null, 'color must be hexadecimal like #FF5733.');

    $icon = str($in['icon'] ?? 'checkmark-circle');
    if ($icon === '' || strlen($icon) > 50) respond(422, null, 'icon is invalid.');

    $priority = $in['priority'] ?? 'MEDIUM';
    if (!in_array($priority, PRIORITIES, true)) respond(422, null, 'priority is invalid.');

    $type = $in['type'] ?? 'CHECK';
    if (!in_array($type, HABIT_TYPES, true)) respond(422, null, 'type is invalid.');

    $timer = null;
    if ($type === 'TIMER') {
        $timer = filter_var($in['timer_duration'] ?? null, FILTER_VALIDATE_INT);
        if ($timer === false || $timer <= 0 || $timer > 86400) {
            respond(422, null, 'timer_duration (seconds, 1-86400) is required for TIMER habits.');
        }
    }

    $frequency = $in['frequency_type'] ?? 'DAILY';
    if (!in_array($frequency, FREQUENCIES, true)) respond(422, null, 'frequency_type is invalid.');

    $days = null;
    if ($frequency === 'SPECIFIC_DAYS') {
        $raw = $in['specific_days'] ?? null;
        if (!is_array($raw) || !$raw) respond(422, null, 'specific_days is required (e.g. [1,3,5], 0=Sunday).');
        $days = [];
        foreach ($raw as $day) {
            $day = filter_var($day, FILTER_VALIDATE_INT);
            if ($day === false || $day < 0 || $day > 6) respond(422, null, 'specific_days must contain numbers 0-6.');
            $days[] = $day;
        }
        $days = array_values(array_unique($days));
        sort($days);
    }

    $target = null;
    if ($frequency === 'ONCE') {
        $target = validDate($in['target_date'] ?? null);
        if ($target === null) respond(422, null, 'target_date (YYYY-MM-DD) is required for ONCE habits.');
    }

    $timeOfDay = $in['time_of_day'] ?? 'ANY';
    if (!in_array($timeOfDay, TIMES_OF_DAY, true)) respond(422, null, 'time_of_day is invalid.');

    $start = $today;
    if (!empty($in['start_date'])) {
        $start = validDate($in['start_date']);
        if ($start === null) respond(422, null, 'start_date must be YYYY-MM-DD.');
    }

    $reminder = null;
    if (!empty($in['reminder_time'])) {
        $reminder = validTime($in['reminder_time']);
        if ($reminder === null) respond(422, null, 'reminder_time must be HH:MM or HH:MM:SS.');
    }

    return [
        'title' => $title,
        'description' => $description !== '' ? $description : null,
        'color' => strtoupper($color),
        'icon' => $icon,
        'priority' => $priority,
        'type' => $type,
        'timer_duration' => $timer,
        'frequency_type' => $frequency,
        'specific_days' => $days !== null ? json_encode($days) : null,
        'time_of_day' => $timeOfDay,
        'target_date' => $target,
        'start_date' => $start,
        'reminder_time' => $reminder,
    ];
}

function sortHabits(array &$habits): void
{
    $priorityRank = array_flip(['URGENT', 'HIGH', 'MEDIUM', 'LOW']);
    $timeRank = array_flip(['MORNING', 'AFTERNOON', 'EVENING', 'ANY']);
    usort($habits, fn($a, $b) => [$priorityRank[$a['priority']], $timeRank[$a['time_of_day']], $a['title']]
        <=> [$priorityRank[$b['priority']], $timeRank[$b['time_of_day']], $b['title']]);
}

/* =========================================================
 * ESTADÍSTICAS: rachas y porcentaje
 * ========================================================= */

// $done = ['2026-10-01' => true, ...] (fechas completadas de ese hábito)
function habitStats(array $habit, array $done, string $today): array
{
    $stats = ['current_streak' => 0, 'best_streak' => 0, 'scheduled' => 0, 'completed' => 0];
    $start = $habit['frequency_type'] === 'ONCE' ? $habit['target_date'] : $habit['start_date'];
    if ($start === null || $start > $today) return $stats;

    $run = 0;
    $end = new DateTimeImmutable($today);
    for ($d = new DateTimeImmutable($start); $d <= $end; $d = $d->modify('+1 day')) {
        $date = $d->format('Y-m-d');
        if (!isScheduled($habit, $date)) continue;
        $isDone = isset($done[$date]);
        if ($date === $today && !$isDone) continue; // hoy aún puede completarse: no rompe la racha

        $stats['scheduled']++;
        if ($isDone) {
            $stats['completed']++;
            $run++;
            $stats['best_streak'] = max($stats['best_streak'], $run);
        } else {
            $run = 0;
        }
    }
    $stats['current_streak'] = $run;
    return $stats;
}

function percent(int $completed, int $scheduled): float
{
    return $scheduled > 0 ? round($completed * 100 / $scheduled, 1) : 0.0;
}

/* =========================================================
 * CONEXIÓN
 * ========================================================= */

try {
    $host = getenv('DB_HOST') ?: DB_HOST;
    $port = getenv('DB_PORT') ?: '3306';
    $database = getenv('DB_NAME') ?: DB_NAME;
    $user = getenv('DB_USER') ?: DB_USER;
    $password = getenv('DB_PASSWORD');
    $db = new PDO(
        "mysql:host=$host;port=$port;dbname=$database;charset=utf8mb4",
        $user,
        $password === false ? DB_PASSWORD : $password,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
} catch (PDOException) {
    respond(500, null, 'Database connection failed.');
}

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$resource = $_GET['resource'] ?? '';
$id = filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT);

/* =========================================================
 * AUTH CON TOKEN (api_tokens)
 * ========================================================= */

function getBearerToken(): ?string
{
    $headers = function_exists('getallheaders') ? getallheaders() : [];
    $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/Bearer\s+(\S+)/i', $authHeader, $matches)) {
        return $matches[1];
    }
    return null;
}

function authenticateUser(PDO $db): array
{
    $token = getBearerToken();
    if (!$token) {
        respond(401, null, 'Authorization token is required (Bearer token).');
    }

    $tokenHash = hash('sha256', $token);
    $query = $db->prepare(
        'SELECT u.id, u.name, u.email, u.role_id, u.timezone, t.expires_at 
         FROM api_tokens t
         JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = ? AND t.expires_at > NOW()
         LIMIT 1'
    );
    $query->execute([$tokenHash]);
    $user = $query->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        respond(401, null, 'Invalid or expired token.');
    }

    return $user;
}

/* =========================================================
 * AUTH: login y registro
 * ========================================================= */

// --- ENDPOINT DE LOGIN ---
if ($action === 'login' && $method === 'POST') {
    $input = requestBody();
    if (empty($input['email']) || empty($input['password'])) respond(422, null, 'Email and password are required.');

    $query = $db->prepare('SELECT id, name, email, password, role_id, avatar_url, timezone, created_at FROM users WHERE email = ? LIMIT 1');
    $query->execute([strtolower(trim((string) $input['email']))]);
    $user = $query->fetch(PDO::FETCH_ASSOC);

    if (!$user || !password_verify((string) $input['password'], $user['password'])) {
        respond(401, null, 'Invalid email or password.');
    }

    // Generación de token en texto plano y guardado de su hash SHA-256 en api_tokens
    $token = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $token);
    $expiresAt = (new DateTimeImmutable('+30 days'))->format('Y-m-d H:i:s');
    
    $tokenStmt = $db->prepare('INSERT INTO api_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
    $tokenStmt->execute([$tokenHash, (int)$user['id'], $expiresAt]);

    respond(200, ['user' => userOutput($user), 'token' => $token], 'Login successful.');
}

// --- ENDPOINT DE REGISTRO (público): siempre crea rol 2 (user) ---
if ($action === 'register' && $method === 'POST') {
    $input = requestBody();
    $input['role_id'] = 2; // se ignora cualquier role_id enviado por el cliente
    $data = validateUser($input, true);
    respond(201, createUser($db, $data), 'User registered.');
}

/* =========================================================
 * UPLOAD AVATAR (?action=upload_avatar)
 * Recibe { user_id, image } donde image es un DataUrl base64.
 * Valida tipo (jpg/png), tamaño máximo (2 MB de datos),
 * guarda en uploads/avatars/ y actualiza users.avatar_url.
 * Requiere token Bearer.
 * ========================================================= */

if ($action === 'upload_avatar' && $method === 'POST') {
    $authenticatedUser = authenticateUser($db);

    $input = requestBody();
    $userId = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$userId) respond(422, null, 'user_id is required.');

    // Seguridad: el usuario solo puede subir su propio avatar
    if ((int) $authenticatedUser['id'] !== $userId) {
        respond(403, null, 'You can only upload your own avatar.');
    }

    $imageData = $input['image'] ?? '';
    if (empty($imageData) || !is_string($imageData)) {
        respond(422, null, 'image (base64 DataUrl) is required.');
    }

    // Parsear el DataUrl: data:image/jpeg;base64,/9j/4AAQ...
    if (!preg_match('#^data:image/(jpeg|jpg|png);base64,(.+)$#i', $imageData, $matches)) {
        respond(422, null, 'Invalid image format. Only JPEG and PNG are accepted.');
    }

    $imageType = strtolower($matches[1]) === 'jpg' ? 'jpeg' : strtolower($matches[1]);
    $base64Content = $matches[2];
    $decoded = base64_decode($base64Content, true);

    if ($decoded === false) {
        respond(422, null, 'Invalid base64 data.');
    }

    // Validar tamaño: máximo 2 MB de datos binarios
    $maxBytes = 2 * 1024 * 1024;
    if (strlen($decoded) > $maxBytes) {
        respond(422, null, 'Image is too large. Maximum size is 2 MB.');
    }

    // Crear carpeta de uploads si no existe
    $uploadDir = __DIR__ . '/uploads/avatars';
    if (!is_dir($uploadDir)) {
        mkdir($uploadDir, 0755, true);
    }

    // Generar nombre único para el archivo
    $extension = $imageType === 'jpeg' ? 'jpg' : 'png';
    $filename = 'avatar_' . $userId . '_' . time() . '.' . $extension;
    $filePath = $uploadDir . '/' . $filename;

    // Eliminar avatar anterior si existe en la carpeta
    $oldFiles = glob($uploadDir . '/avatar_' . $userId . '_*');
    if ($oldFiles) {
        foreach ($oldFiles as $oldFile) {
            if (is_file($oldFile)) {
                unlink($oldFile);
            }
        }
    }

    // Guardar archivo
    if (file_put_contents($filePath, $decoded) === false) {
        respond(500, null, 'Failed to save image file.');
    }

    // URL relativa que se guardará en la BD
    $avatarRelativeUrl = 'uploads/avatars/' . $filename;

    // Actualizar la columna avatar_url en la BD
    $query = $db->prepare('UPDATE users SET avatar_url = ? WHERE id = ?');
    $query->execute([$avatarRelativeUrl, $userId]);

    // Devolver el usuario actualizado
    $select = $db->prepare('SELECT ' . USER_COLUMNS . ' FROM users WHERE id = ?');
    $select->execute([$userId]);
    $user = $select->fetch(PDO::FETCH_ASSOC);

    respond(200, userOutput($user), 'Avatar uploaded successfully.');
}

/* =========================================================
 * HÁBITOS: acciones (completar, deshacer, progreso, estadísticas)
 * ========================================================= */

// Las operaciones diferidas conservan la fecha registrada en el dispositivo.
$syncChange = null;
$syncUser = null;
if ($action === 'sync_habit_log' && $method === 'POST') {
    $syncUser = authenticateUser($db);
    $syncChange = requestBody();
    $action = $syncChange['operation'] ?? null;
    if (!in_array($action, ['complete', 'undo', 'progress'], true)) {
        respond(422, null, 'Invalid habit log operation.');
    }
}

function habitLogDate(PDO $db, array $habit, ?array $syncChange, ?array $syncUser): string
{
    if ($syncUser === null) {
        return todayString(getUserTimezone($db, (int) $habit['user_id']));
    }

    if ((int) $habit['user_id'] !== (int) $syncUser['id']) {
        respond(403, null, 'You can only update your own habits.');
    }

    $today = todayString(getUserTimezone($db, (int) $syncUser['id']));
    $date = validDate($syncChange['date'] ?? null);
    if ($date === null || $date > $today) {
        respond(422, null, 'The habit log date is invalid or in the future.');
    }
    return $date;
}

// --- COMPLETAR hábito ---
if ($action === 'complete' && $method === 'POST') {
    $input = $syncChange ?? requestBody();
    $habitId = filter_var($input['habit_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$habitId) respond(422, null, 'habit_id is required.');

    $habit = findHabit($db, $habitId);
    $date = habitLogDate($db, $habit, $syncChange, $syncUser);

    // CHECK: 0 segundos. TIMER: lo enviado, o la meta completa si no se envía.
    $progress = 0;
    if ($habit['type'] === 'TIMER') {
        $progress = isset($input['progress_time'])
            ? filter_var($input['progress_time'], FILTER_VALIDATE_INT)
            : $habit['timer_duration'];
        if ($progress === false || $progress < 0) respond(422, null, 'progress_time is invalid.');
    }

    $query = $db->prepare(
        "INSERT INTO habit_logs (habit_id, `date`, status, progress_time, completed_at)
         VALUES (?, ?, 'COMPLETED', ?, NOW())
         ON DUPLICATE KEY UPDATE completed_at = IF(status = 'COMPLETED', COALESCE(completed_at, NOW()), NOW()),
             status = 'COMPLETED', progress_time = VALUES(progress_time)"
    );
    $query->execute([$habitId, $date, $progress]);

    respond(200, ['habit_id' => $habitId, 'date' => $date, 'status' => 'COMPLETED', 'progress_time' => $progress], 'Habit completed.');
}

// --- DESHACER (regresa a Pendientes) ---
if ($action === 'undo' && $method === 'POST') {
    $input = $syncChange ?? requestBody();
    $habitId = filter_var($input['habit_id'] ?? null, FILTER_VALIDATE_INT);
    if (!$habitId) respond(422, null, 'habit_id is required.');

    $habit = findHabit($db, $habitId);
    $date = habitLogDate($db, $habit, $syncChange, $syncUser);

    $query = $db->prepare("UPDATE habit_logs SET status = 'PENDING', completed_at = NULL, progress_time = 0 WHERE habit_id = ? AND `date` = ?");
    $query->execute([$habitId, $date]);

    respond(200, ['habit_id' => $habitId, 'date' => $date, 'status' => 'PENDING', 'progress_time' => 0], 'Habit marked as pending.');
}

// --- GUARDAR PROGRESO DEL TIMER (sin completar) ---
if ($action === 'progress' && $method === 'POST') {
    $input = $syncChange ?? requestBody();
    $habitId = filter_var($input['habit_id'] ?? null, FILTER_VALIDATE_INT);
    $seconds = filter_var($input['progress_time'] ?? null, FILTER_VALIDATE_INT);
    if (!$habitId) respond(422, null, 'habit_id is required.');
    if ($seconds === false || $seconds < 0) respond(422, null, 'progress_time is invalid.');

    $habit = findHabit($db, $habitId);
    if ($habit['type'] !== 'TIMER') respond(422, null, 'Only TIMER habits have progress.');
    $date = habitLogDate($db, $habit, $syncChange, $syncUser);

    $query = $db->prepare(
        "INSERT INTO habit_logs (habit_id, `date`, status, progress_time) VALUES (?, ?, 'PENDING', ?)
         ON DUPLICATE KEY UPDATE progress_time = IF(status = 'COMPLETED', progress_time, VALUES(progress_time))"
    );
    $query->execute([$habitId, $date, $seconds]);

    respond(200, ['habit_id' => $habitId, 'date' => $date, 'progress_time' => $seconds], 'Progress saved.');
}

// --- ESTADÍSTICAS: rachas, heatmap y porcentaje de éxito ---
if ($action === 'stats' && $method === 'GET') {
    $userId = filter_input(INPUT_GET, 'user_id', FILTER_VALIDATE_INT);
    if (!$userId) respond(400, null, 'user_id is required.');

    $tz = getUserTimezone($db, $userId);
    $today = todayString($tz);
    $days = max(7, min(366, (int) ($_GET['days'] ?? 120)));

    $query = $db->prepare('SELECT * FROM habits WHERE user_id = ? AND is_active = 1');
    $query->execute([$userId]);
    $habits = array_map('habitOutput', $query->fetchAll(PDO::FETCH_ASSOC));

    $query = $db->prepare(
        "SELECT l.habit_id, l.`date` AS d FROM habit_logs l
         JOIN habits h ON h.id = l.habit_id
         WHERE h.user_id = ? AND h.is_active = 1 AND l.status = 'COMPLETED'"
    );
    $query->execute([$userId]);
    $done = [];
    foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $done[(int) $row['habit_id']][$row['d']] = true;
    }

    $perHabit = [];
    $totalScheduled = 0;
    $totalCompleted = 0;
    foreach ($habits as $habit) {
        $s = habitStats($habit, $done[$habit['id']] ?? [], $today);
        $totalScheduled += $s['scheduled'];
        $totalCompleted += $s['completed'];
        $perHabit[] = [
            'habit_id' => $habit['id'],
            'title' => $habit['title'],
            'color' => $habit['color'],
            'icon' => $habit['icon'],
            'current_streak' => $s['current_streak'],
            'best_streak' => $s['best_streak'],
            'scheduled' => $s['scheduled'],
            'completed' => $s['completed'],
            'success_rate' => percent($s['completed'], $s['scheduled']),
        ];
    }

    // Heatmap: por día, cuántos hábitos tocaban y cuántos se completaron
    $heatmap = [];
    $end = new DateTimeImmutable($today);
    for ($d = $end->modify('-' . ($days - 1) . ' days'); $d <= $end; $d = $d->modify('+1 day')) {
        $date = $d->format('Y-m-d');
        $scheduled = 0;
        $completed = 0;
        foreach ($habits as $habit) {
            $isDone = isset($done[$habit['id']][$date]);
            if ($isDone || isScheduled($habit, $date)) {
                $scheduled++;
                if ($isDone) $completed++;
            }
        }
        $heatmap[] = ['date' => $date, 'scheduled' => $scheduled, 'completed' => $completed];
    }

    respond(200, [
        'date' => $today,
        'timezone' => $tz,
        'success_rate' => percent($totalCompleted, $totalScheduled),
        'scheduled' => $totalScheduled,
        'completed' => $totalCompleted,
        'habits' => $perHabit,
        'heatmap' => $heatmap,
    ]);
}

/* =========================================================
 * HÁBITOS: CRUD  (?resource=habits)
 * ========================================================= */

if ($resource === 'habits') {
    // --- GET: hábito por id, catálogo, o pendientes/completados de hoy ---
    if ($method === 'GET') {
        if ($id) respond(200, findHabit($db, $id));

        $userId = filter_input(INPUT_GET, 'user_id', FILTER_VALIDATE_INT);
        if (!$userId) respond(400, null, 'user_id is required.');
        $tz = getUserTimezone($db, $userId);
        $today = todayString($tz);
        $view = $_GET['view'] ?? '';

        // Sin "view": catálogo completo de hábitos activos (pantalla de gestión)
        if ($view === '') {
            $query = $db->prepare('SELECT * FROM habits WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC');
            $query->execute([$userId]);
            respond(200, array_map('habitOutput', $query->fetchAll(PDO::FETCH_ASSOC)));
        }

        if (!in_array($view, ['pending', 'completed'], true)) respond(422, null, 'view must be pending or completed.');

        $query = $db->prepare(
            'SELECT h.*, l.status AS log_status, l.progress_time AS log_progress, l.completed_at AS log_completed_at
             FROM habits h
             LEFT JOIN habit_logs l ON l.habit_id = h.id AND l.`date` = ?
             WHERE h.user_id = ? AND h.is_active = 1'
        );
        $query->execute([$today, $userId]);

        $list = [];
        foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $isDone = $row['log_status'] === 'COMPLETED';
            $habit = habitOutput($row);
            if (!$isDone && !isScheduled($habit, $today)) continue; // hoy no le toca

            $habit['completed'] = $isDone;
            $habit['progress_time'] = (int) ($row['log_progress'] ?? 0);
            $habit['completed_at'] = $isDone ? $row['log_completed_at'] : null;
            unset($habit['log_status'], $habit['log_progress'], $habit['log_completed_at']);

            if (($view === 'completed') === $isDone) $list[] = $habit;
        }

        if ($view === 'completed') {
            usort($list, fn($a, $b) => strcmp((string) $b['completed_at'], (string) $a['completed_at']));
        } else {
            sortHabits($list); // urgentes primero
        }
        respond(200, ['date' => $today, 'timezone' => $tz, 'habits' => $list]);
    }

    // --- POST: crear hábito ---
    if ($method === 'POST') {
        $input = requestBody();
        $userId = filter_var($input['user_id'] ?? null, FILTER_VALIDATE_INT);
        if (!$userId) respond(422, null, 'user_id is required.');

        $today = todayString(getUserTimezone($db, $userId));
        $data = validateHabit($input, $today);

        $cols = array_keys($data);
        $query = $db->prepare(
            'INSERT INTO habits (user_id, ' . implode(', ', $cols) . ') VALUES (:user_id, :' . implode(', :', $cols) . ')'
        );
        $query->execute([...$data, 'user_id' => $userId]);

        respond(201, findHabit($db, (int) $db->lastInsertId()), 'Habit created.');
    }

    if (!$id) respond(400, null, 'A valid habit id is required.');

    // --- PUT/PATCH: editar hábito (o reactivarlo con is_active) ---
    if (in_array($method, ['PUT', 'PATCH'], true)) {
        $input = requestBody();
        $current = findHabit($db, $id);
        $today = todayString(getUserTimezone($db, $current['user_id']));

        // Se mezcla lo actual con lo enviado y se valida el hábito completo
        $merged = array_merge(
            array_intersect_key($current, array_flip(HABIT_FIELDS)),
            array_intersect_key($input, array_flip(HABIT_FIELDS))
        );
        $data = validateHabit($merged, $today);
        if (array_key_exists('is_active', $input)) $data['is_active'] = $input['is_active'] ? 1 : 0;

        $sets = implode(', ', array_map(fn($field) => "$field = :$field", array_keys($data)));
        $query = $db->prepare("UPDATE habits SET $sets WHERE id = :id");
        $query->execute([...$data, 'id' => $id]);

        respond(200, findHabit($db, $id), 'Habit updated.');
    }

    // --- DELETE: archiva el hábito (conserva el historial de rachas) ---
    if ($method === 'DELETE') {
        findHabit($db, $id);
        $query = $db->prepare('UPDATE habits SET is_active = 0 WHERE id = ?');
        $query->execute([$id]);
        respond(200, null, 'Habit archived.');
    }

    respond(405, null, 'Method not allowed.');
}

/* =========================================================
 * BLUETOOTH LOW ENERGY (BLE): METADATA (?resource=ble_devices)
 * ========================================================= */
if ($resource === 'ble_devices') {
    $authenticatedUser = authenticateUser($db);
    $userId = (int) $authenticatedUser['id'];

    // --- POST: guardar metadata de dispositivo(s) BLE ---
    if ($method === 'POST') {
        $input = requestBody();
        // Acepta lista { devices: [...] } o un objeto individual
        $devices = isset($input['devices']) && is_array($input['devices']) ? $input['devices'] : [$input];

        if (empty($devices)) {
            respond(422, null, 'No BLE device metadata provided.');
        }

        $stmt = $db->prepare(
            'INSERT INTO ble_device_logs (user_id, device_name, device_mac, rssi, scanned_at) 
             VALUES (?, ?, ?, ?, ?)'
        );

        $inserted = [];
        foreach ($devices as $item) {
            $name = str($item['device_name'] ?? 'Dispositivo Desconocido');
            $mac = strtoupper(str($item['device_mac'] ?? ''));
            $rssi = filter_var($item['rssi'] ?? null, FILTER_VALIDATE_INT);
            $scannedAt = !empty($item['scanned_at']) ? str($item['scanned_at']) : date('Y-m-d H:i:s');

            if ($mac === '') {
                continue; // MAC o Device ID es obligatorio
            }
            if ($rssi === false) {
                $rssi = -100;
            }

            $stmt->execute([$userId, $name, $mac, $rssi, $scannedAt]);
            $inserted[] = [
                'id' => (int) $db->lastInsertId(),
                'user_id' => $userId,
                'device_name' => $name,
                'device_mac' => $mac,
                'rssi' => $rssi,
                'scanned_at' => $scannedAt
            ];
        }

        if (empty($inserted)) {
            respond(422, null, 'No valid BLE devices could be saved (device_mac is required).');
        }

        respond(201, $inserted, 'BLE metadata saved successfully.');
    }

    // --- GET: listar últimas lecturas BLE del usuario autenticado ---
    if ($method === 'GET') {
        $stmt = $db->prepare(
            'SELECT id, user_id, device_name, device_mac, rssi, scanned_at, created_at 
             FROM ble_device_logs 
             WHERE user_id = ? 
             ORDER BY id DESC 
             LIMIT 50'
        );
        $stmt->execute([$userId]);
        $logs = $stmt->fetchAll(PDO::FETCH_ASSOC);
        respond(200, $logs);
    }

    respond(405, null, 'Method not allowed.');
}

/* =========================================================
 * USUARIOS: CRUD  (?resource=users)
 * ========================================================= */

// Validación global para el resto de rutas
if ($resource !== 'users') respond(404, null, 'Resource not found.');

// --- ENDPOINT GET (Obtener todos o uno) ---
if ($method === 'GET') {
    if ($id) {
        $query = $db->prepare('SELECT ' . USER_COLUMNS . ' FROM users WHERE id = ?');
        $query->execute([$id]);
        $user = $query->fetch(PDO::FETCH_ASSOC);
        if (!$user) respond(404, null, 'User not found.');
        respond(200, userOutput($user));
    }
    $users = $db->query('SELECT ' . USER_COLUMNS . ' FROM users ORDER BY id DESC')->fetchAll(PDO::FETCH_ASSOC);
    respond(200, array_map('userOutput', $users));
}

if (!$id && $method !== 'POST') respond(400, null, 'A valid user id is required.');

// --- ENDPOINT POST (Crear usuario desde el panel de administración) ---
if ($method === 'POST') {
    $data = validateUser(requestBody(), true);
    respond(201, createUser($db, $data), 'User created.');
}

// --- ENDPOINT PUT/PATCH (Actualizar usuario) ---
if (in_array($method, ['PUT', 'PATCH'], true)) {
    $data = validateUser(requestBody(), false, $method === 'PUT');
    if (!$data) respond(422, null, 'At least one user field is required.');

    // Si se envía una nueva contraseña, la encriptamos antes de actualizar
    if (isset($data['password'])) {
        $data['password'] = password_hash($data['password'], PASSWORD_DEFAULT);
    }
    if (isset($data['email'])) $data['email'] = strtolower($data['email']);

    $sets = implode(', ', array_map(fn($field) => "$field = :$field", array_keys($data)));
    try {
        $query = $db->prepare("UPDATE users SET $sets WHERE id = :id");
        $query->execute([...$data, 'id' => $id]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') respond(409, null, 'This email already exists.');
        throw $e;
    }

    if (!$query->rowCount()) {
        $exists = $db->prepare('SELECT id FROM users WHERE id = ?');
        $exists->execute([$id]);
        if (!$exists->fetch()) respond(404, null, 'User not found or no changes made.');
    }

    $user = $db->prepare('SELECT ' . USER_COLUMNS . ' FROM users WHERE id = ?');
    $user->execute([$id]);
    respond(200, userOutput($user->fetch(PDO::FETCH_ASSOC)), 'User updated.');
}

// --- ENDPOINT DELETE (Eliminar usuario) ---
if ($method === 'DELETE') {
    $query = $db->prepare('DELETE FROM users WHERE id = ?');
    $query->execute([$id]);
    if (!$query->rowCount()) respond(404, null, 'User not found.');
    respond(204);
}

respond(405, null, 'Method not allowed.');
