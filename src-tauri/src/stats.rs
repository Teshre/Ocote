// stats.rs — Estadísticas de uso (100% offline, sin enviar nada a ningún lado)
//
// Dos fuentes de datos:
//   1. Historial del shell (~/.zsh_history, ~/.bash_history, fish_history):
//      da "top comandos all-time" — lo que el usuario ya ha hecho. Se lee en
//      cada consulta, no se persiste. Si el shell guardó fechas, también
//      alimenta la actividad por hora y los días activos.
//   2. Log propio (SQLite): cada comando ejecutado DENTRO de Ocote se registra
//      con hora, exit code y duración (vía OSC 133 desde el frontend). Permite
//      stats que el historial plano no tiene: hora pico, % de errores, comando
//      más lento, días activos.

use rusqlite::Connection;
use serde::Serialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

// Estado manejado por Tauri: la conexión SQLite del log de comandos.
pub struct StatsState(pub Mutex<Connection>);

impl StatsState {
    pub fn new(conn: Connection) -> Self {
        Self(Mutex::new(conn))
    }
}

/// Abre (o crea) la base de datos del log de comandos y asegura el esquema.
pub fn open_db(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS command_log (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            command       TEXT    NOT NULL,
            program       TEXT    NOT NULL,
            exit_code     INTEGER NOT NULL,
            duration_secs INTEGER NOT NULL,
            ts            INTEGER NOT NULL,
            cwd           TEXT
         );
         CREATE INDEX IF NOT EXISTS idx_log_ts      ON command_log(ts);
         CREATE INDEX IF NOT EXISTS idx_log_program ON command_log(program);",
    )?;
    // `timed` = 1: la duración se midió desde que el comando empezó. Hasta la
    // v1.0.2 se medía desde que aparecía el prompt, así que incluía el tiempo que
    // la terminal pasó sin usarse (un `ls` podía "durar" días). Esas filas quedan
    // en 0: su hora de fin sirve, su duración no.
    let has_timed: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM pragma_table_info('command_log') WHERE name = 'timed')",
        [],
        |r| r.get(0),
    )?;
    if !has_timed {
        conn.execute_batch("ALTER TABLE command_log ADD COLUMN timed INTEGER NOT NULL DEFAULT 0;")?;
    }
    Ok(conn)
}

// ── Estructuras de respuesta ──────────────────────────────────────────────────

#[derive(Serialize)]
pub struct CountItem {
    pub name: String,
    pub count: usize,
}

#[derive(Serialize)]
pub struct SlowItem {
    pub command: String,
    pub duration_secs: i64,
}

#[derive(Serialize)]
pub struct Stats {
    // ── Desde el historial del shell ──
    pub history_total: usize,
    pub history_unique: usize,
    pub top_programs: Vec<CountItem>,
    pub top_commands: Vec<CountItem>,
    pub shell: String,
    pub history_dated: usize,          // comandos del historial con fecha confiable
    pub history_since: Option<String>, // fecha local del más antiguo (AAAA-MM-DD)
    // ── Desde el log propio de Ocote ──
    pub log_total: i64,
    pub log_success: i64,
    pub log_error: i64,
    pub slowest: Option<SlowItem>,
    // ── Desde ambas fuentes, sin contar dos veces el mismo comando ──
    pub by_hour: Vec<i64>, // 24 buckets (hora local)
    pub active_days: i64,
}

// ── Comando Tauri: registrar un comando ejecutado ──────────────────────────────

/// Registra un comando que terminó. Llamado desde terminal.js en OSC 133 D.
/// Silencioso ante errores (no queremos romper el flujo del terminal por stats).
#[tauri::command]
pub fn log_command(
    state: tauri::State<StatsState>,
    command: String,
    exit_code: i64,
    duration_secs: i64,
    cwd: Option<String>,
) -> Result<(), String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    // El "programa" es la primera palabra (git, cd, npm, cargo...).
    let program = trimmed.split_whitespace().next().unwrap_or("").to_string();
    if program.is_empty() {
        return Ok(());
    }

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let conn = state.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO command_log (command, program, exit_code, duration_secs, ts, cwd, timed)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1)",
        rusqlite::params![trimmed, program, exit_code, duration_secs, ts, cwd],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

// ── Comando Tauri: obtener todas las estadísticas ──────────────────────────────

#[tauri::command]
pub fn get_stats(state: tauri::State<StatsState>) -> Result<Stats, String> {
    // ── 1. Historial del shell ──
    let (shell, entries) = read_shell_history();
    let history_total = entries.len();

    let mut program_counts: HashMap<String, usize> = HashMap::new();
    let mut command_counts: HashMap<String, usize> = HashMap::new();
    for HistoryEntry { command: cmd, .. } in &entries {
        let prog = cmd.split_whitespace().next().unwrap_or("").to_string();
        if !prog.is_empty() {
            *program_counts.entry(prog).or_insert(0) += 1;
        }
        *command_counts.entry(cmd.clone()).or_insert(0) += 1;
    }
    let history_unique = command_counts.len();
    let top_programs = top_n(&program_counts, 12);
    let top_commands = top_n(&command_counts, 10);

    // ── 2. Log propio (SQLite) ──
    let conn = state.0.lock().map_err(|e| e.to_string())?;

    let log_total: i64 = conn
        .query_row("SELECT COUNT(*) FROM command_log", [], |r| r.get(0))
        .unwrap_or(0);
    let log_error: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM command_log WHERE exit_code != 0",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let log_success = log_total - log_error;

    // Comando más lento registrado
    let slowest = slowest(&conn);

    // Hora y días: historial con fecha + log de Ocote
    let dates = reliable_dates(&entries);
    let activity = activity(&conn, &dates).map_err(|e| e.to_string())?;

    Ok(Stats {
        history_total,
        history_unique,
        top_programs,
        top_commands,
        shell,
        history_dated: dates.len(),
        history_since: activity.history_since,
        log_total,
        log_success,
        log_error,
        slowest,
        by_hour: activity.by_hour,
        active_days: activity.active_days,
    })
}

// ── Helpers ────────────────────────────────────────────────────────────────────

/// Comando más lento, solo entre los que tienen la duración bien medida.
fn slowest(conn: &Connection) -> Option<SlowItem> {
    conn.query_row(
        // Duración 0: comandos triviales, no aportan
        "SELECT command, duration_secs FROM command_log
         WHERE timed = 1 AND duration_secs > 0
         ORDER BY duration_secs DESC LIMIT 1",
        [],
        |r| Ok(SlowItem { command: r.get(0)?, duration_secs: r.get(1)? }),
    )
    .ok()
}

/// Desde cuántos comandos en el mismo segundo la fecha se considera inventada.
const SAME_SECOND_LIMIT: usize = 10;

/// Fechas del historial que indican cuándo se usó cada comando.
///
/// Al activar las fechas en un historial que no las tenía, zsh les pone a TODAS
/// las líneas antiguas la hora en que lo leyó. Cientos de comandos quedan en el
/// mismo segundo y la gráfica muestra una sola barra. Nadie escribe tantos
/// comandos en un segundo, así que esas fechas se descartan.
fn reliable_dates(entries: &[HistoryEntry]) -> Vec<i64> {
    let mut per_second: HashMap<i64, usize> = HashMap::new();
    for ts in entries.iter().filter_map(|e| e.ts) {
        *per_second.entry(ts).or_insert(0) += 1;
    }
    entries
        .iter()
        .filter_map(|e| e.ts)
        .filter(|ts| per_second[ts] < SAME_SECOND_LIMIT)
        .collect()
}

struct Activity {
    by_hour: Vec<i64>,
    active_days: i64,
    history_since: Option<String>,
}

/// Combina las fechas del historial con el log de Ocote.
///
/// Un comando ejecutado en Ocote suele estar en los DOS lados. El historial
/// guarda cuándo EMPEZÓ y el log cuándo TERMINÓ, así que se busca una fecha del
/// historial entre `ts - duration_secs` y `ts`, con 2 segundos de margen por el
/// redondeo. En las filas viejas (`timed` = 0) ese rango empieza cuando apareció
/// el prompt, y el comando empezó en algún punto de él.
fn activity(conn: &Connection, history: &[i64]) -> rusqlite::Result<Activity> {
    // Tablas temporales: viven en esta conexión y no se guardan en stats.db.
    // SQLite ya sabe convertir a hora local, y así no hace falta otra crate.
    conn.execute_batch(
        "DROP TABLE IF EXISTS temp.history_ts;
         DROP TABLE IF EXISTS temp.activity_ts;
         CREATE TEMP TABLE history_ts (ts INTEGER NOT NULL);
         CREATE TEMP TABLE activity_ts (ts INTEGER NOT NULL);",
    )?;
    // Una sola transacción: insertar miles de filas una por una sería lento.
    let tx = conn.unchecked_transaction()?;
    {
        let mut insert = tx.prepare("INSERT INTO temp.history_ts (ts) VALUES (?1)")?;
        for ts in history {
            insert.execute([ts])?;
        }
    }
    tx.execute_batch(
        "CREATE INDEX temp.idx_history_ts ON history_ts(ts);
         INSERT INTO temp.activity_ts SELECT ts FROM temp.history_ts;
         INSERT INTO temp.activity_ts
             SELECT CASE WHEN l.timed = 1 THEN l.ts - l.duration_secs ELSE l.ts END
             FROM command_log l
             WHERE NOT EXISTS (
                 SELECT 1 FROM temp.history_ts h
                 WHERE h.ts BETWEEN l.ts - l.duration_secs - 2 AND l.ts + 2
             );",
    )?;
    tx.commit()?;

    // Distribución por hora local (0-23)
    let mut by_hour = vec![0i64; 24];
    let mut stmt = conn.prepare(
        "SELECT CAST(strftime('%H', ts, 'unixepoch', 'localtime') AS INTEGER) AS h, COUNT(*)
         FROM temp.activity_ts GROUP BY h",
    )?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?;
    for (h, count) in rows.flatten() {
        if (0..24).contains(&h) {
            by_hour[h as usize] = count;
        }
    }

    // Días distintos con actividad
    let active_days = conn.query_row(
        "SELECT COUNT(DISTINCT date(ts, 'unixepoch', 'localtime')) FROM temp.activity_ts",
        [],
        |r| r.get(0),
    )?;
    let history_since = conn.query_row(
        "SELECT date(MIN(ts), 'unixepoch', 'localtime') FROM temp.history_ts",
        [],
        |r| r.get(0), // NULL (historial sin fechas) → None
    )?;

    Ok(Activity { by_hour, active_days, history_since })
}

/// Ordena un mapa de conteos y devuelve el top N (mayor a menor).
fn top_n(counts: &HashMap<String, usize>, n: usize) -> Vec<CountItem> {
    let mut items: Vec<CountItem> = counts
        .iter()
        .map(|(name, &count)| CountItem {
            name: name.clone(),
            count,
        })
        .collect();
    // Orden: por conteo desc, luego nombre asc para estabilidad
    items.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.name.cmp(&b.name)));
    items.truncate(n);
    items
}

/// Un comando del historial. `ts` es la hora Unix en que empezó, si el shell la guardó.
#[derive(Debug, PartialEq)]
struct HistoryEntry {
    command: String,
    ts: Option<i64>,
}

/// Lee el archivo de historial del shell del usuario.
/// Devuelve (nombre_shell, comandos). Best-effort: si no existe, vacío.
fn read_shell_history() -> (String, Vec<HistoryEntry>) {
    // HOME en Unix, USERPROFILE en Windows.
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_default();
    let shell_env = std::env::var("SHELL").unwrap_or_default().to_lowercase();

    // ── Detección de shell + ruta del historial ──
    // Nota: en macOS/Linux $SHELL es el login shell (lo más representativo).
    // El log propio de Ocote (vía OSC 133) sí captura el shell real usado,
    // sin importar cuál sea — esto es solo para el "top comandos all-time".
    let (shell_name, path): (&str, String) = if shell_env.contains("bash") {
        ("bash", format!("{}/.bash_history", home))
    } else if shell_env.contains("fish") {
        ("fish", format!("{}/.local/share/fish/fish_history", home))
    } else if shell_env.contains("pwsh")
        || shell_env.contains("powershell")
        || cfg!(target_os = "windows")
    {
        // PowerShell (PSReadLine)
        #[cfg(target_os = "windows")]
        let p = {
            let appdata = std::env::var("APPDATA").unwrap_or_default();
            format!(
                "{}\\Microsoft\\Windows\\PowerShell\\PSReadLine\\ConsoleHost_history.txt",
                appdata
            )
        };
        #[cfg(not(target_os = "windows"))]
        let p = format!(
            "{}/.local/share/powershell/PSReadLine/ConsoleHost_history.txt",
            home
        );
        ("powershell", p)
    } else {
        ("zsh", format!("{}/.zsh_history", home))
    };

    // Leer como BYTES + from_utf8_lossy (los historiales no son UTF-8 puro;
    // read_to_string fallaría con un solo byte inválido — ver fix sesión 18).
    let bytes = std::fs::read(&path).unwrap_or_default();
    let content = String::from_utf8_lossy(&bytes);
    (shell_name.to_string(), parse_history(shell_name, &content))
}

/// Convierte el texto de una fecha Unix. Descarta 0 y basura.
fn parse_epoch(text: &str) -> Option<i64> {
    text.trim().parse::<i64>().ok().filter(|ts| *ts > 0)
}

/// Separa una línea `: <inicio>:<duración>;<comando>` de EXTENDED_HISTORY (zsh).
/// Devuelve None si no tiene ese formato exacto: `: texto; ls` es un comando válido.
fn split_zsh_extended(line: &str) -> Option<(Option<i64>, &str)> {
    let (meta, command) = line.strip_prefix(": ")?.split_once(';')?;
    let (start, elapsed) = meta.split_once(':')?;
    let is_number = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    // zsh puede rellenar con espacios a la izquierda
    if !is_number(start.trim()) || !is_number(elapsed.trim()) {
        return None;
    }
    Some((parse_epoch(start), command))
}

/// Parsea el contenido de un historial según el formato de cada shell.
fn parse_history(shell_name: &str, content: &str) -> Vec<HistoryEntry> {
    let mut cmds: Vec<HistoryEntry> = Vec::new();

    if shell_name == "fish" {
        // Formato YAML-ish: "- cmd: <comando>" (ya es 1 línea por comando) y
        // debajo "  when: <epoch>" con su fecha.
        for line in content.lines() {
            if let Some(rest) = line.trim_start().strip_prefix("- cmd: ") {
                let c = rest.trim();
                if !c.is_empty() {
                    cmds.push(HistoryEntry { command: c.to_string(), ts: None });
                }
            } else if let Some(when) = line.strip_prefix("  when: ") {
                if let Some(last) = cmds.last_mut() {
                    last.ts = parse_epoch(when);
                }
            }
        }
    } else if shell_name == "powershell" {
        // PowerShell: 1 comando por línea (multilínea usa backtick, raro). Simple.
        for line in content.lines() {
            let c = line.trim();
            if !c.is_empty() {
                cmds.push(HistoryEntry { command: c.to_string(), ts: None });
            }
        }
    } else {
        // zsh / bash: unir comandos multilínea (continuación con `\` al final).
        // Sin esto, código pegado (heredocs, scripts) se parte en líneas sueltas
        // y contamina las stats con `\`, `import json\`, `def main():\`, etc.
        let mut buffer = String::new();
        let mut ts: Option<i64> = None; // fecha del comando que se está armando
        for raw in content.lines() {
            let mut seg = raw.to_string();

            // Solo al inicio de un comando (buffer vacío):
            if buffer.is_empty() {
                // bash: "#<epoch>" es la fecha del comando que sigue, no un comando
                if shell_name == "bash" && seg.trim_start().starts_with('#') {
                    ts = parse_epoch(&seg.trim_start()[1..]).or(ts);
                    continue;
                }
                if shell_name == "zsh" {
                    if let Some((start, command)) = split_zsh_extended(raw) {
                        ts = start;
                        seg = command.to_string();
                    }
                }
            }

            // ¿Continúa en la siguiente línea? (termina en un solo `\`)
            if seg.ends_with('\\') && !seg.ends_with("\\\\") {
                buffer.push_str(&seg[..seg.len() - 1]);
                buffer.push('\n');
                continue;
            }

            buffer.push_str(&seg);
            let cmd = buffer.trim().to_string();
            buffer.clear();
            // take(): la fecha es solo de este comando, no del siguiente
            let ts = ts.take();
            if !cmd.is_empty() {
                cmds.push(HistoryEntry { command: cmd, ts });
            }
        }
        // Resto pendiente (por si el archivo termina en continuación)
        let tail = buffer.trim().to_string();
        if !tail.is_empty() {
            cmds.push(HistoryEntry { command: tail, ts });
        }
    }

    cmds
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(command: &str, ts: Option<i64>) -> HistoryEntry {
        HistoryEntry { command: command.to_string(), ts }
    }

    fn log(conn: &Connection, end: i64, duration: i64) {
        conn.execute(
            "INSERT INTO command_log (command, program, exit_code, duration_secs, ts, timed)
             VALUES ('x', 'x', 0, ?1, ?2, 1)",
            [duration, end],
        )
        .unwrap();
    }

    #[test]
    fn zsh_lee_fechas_y_une_varias_lineas() {
        let text = ": 1700000000:0;git status\n: 1700000060:12;for i in 1 2; do\\\necho $i\\\ndone\nls\n";
        assert_eq!(
            parse_history("zsh", text),
            vec![
                entry("git status", Some(1700000000)),
                entry("for i in 1 2; do\necho $i\ndone", Some(1700000060)),
                entry("ls", None), // sin fecha: no hereda la anterior
            ]
        );
    }

    #[test]
    fn zsh_no_confunde_el_comando_dos_puntos_con_una_fecha() {
        for line in [": nota; ls", ": 12:x;ls", ": ${A:=1}; echo $A"] {
            assert_eq!(parse_history("zsh", line), vec![entry(line, None)]);
        }
    }

    #[test]
    fn bash_y_fish_leen_su_formato_de_fecha() {
        assert_eq!(
            parse_history("bash", "#1700000000\ngit status\nls\n"),
            vec![entry("git status", Some(1700000000)), entry("ls", None)]
        );
        assert_eq!(
            parse_history("fish", "- cmd: ls\n  when: 1700000000\n  paths:\n    - a\n- cmd: pwd\n"),
            vec![entry("ls", Some(1700000000)), entry("pwd", None)]
        );
    }

    #[test]
    fn un_comando_en_ambas_fuentes_cuenta_una_vez() {
        let conn = open_db(Path::new(":memory:")).unwrap();
        let start = 1700000000;
        log(&conn, start + 90, 90); // el mismo comando: empezó en `start`
        log(&conn, start + 3 * 86400, 0); // solo en el log, otro día
        // Dos veces: abrir Estadísticas de nuevo no debe acumular.
        for _ in 0..2 {
            let a = activity(&conn, &[start, start + 600]).unwrap();
            assert_eq!(a.by_hour.iter().sum::<i64>(), 3);
            assert_eq!(a.active_days, 2);
            assert!(a.history_since.unwrap().starts_with("2023-11-1"));
        }
    }

    #[test]
    fn sin_fechas_en_el_historial_queda_solo_el_log() {
        let conn = open_db(Path::new(":memory:")).unwrap();
        log(&conn, 1700000000, 0);
        let a = activity(&conn, &[]).unwrap();
        assert_eq!((a.by_hour.iter().sum::<i64>(), a.active_days), (1, 1));
        assert_eq!(a.history_since, None);
    }

    #[test]
    fn descarta_la_fecha_que_zsh_repite_en_las_lineas_antiguas() {
        // Lo que escribe zsh 5.9 al guardar con EXTENDED_HISTORY un historial sin fechas.
        let mut text: String = (0..1200).map(|i| format!(": 1700000000:0;viejo {i}\n")).collect();
        // Fechas reales, con dos comandos en el mismo segundo.
        text.push_str(": 1700090000:0;ls\n: 1700090000:0;pwd\n: 1700180000:4;make\n");
        let entries = parse_history("zsh", &text);
        assert_eq!(entries.len(), 1203); // siguen contando en los totales
        assert_eq!(reliable_dates(&entries), vec![1700090000, 1700090000, 1700180000]);
    }

    #[test]
    fn una_base_anterior_conserva_sus_filas_pero_no_sus_duraciones() {
        let dir = std::env::temp_dir().join(format!("ocote-stats-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("stats.db");
        let _ = std::fs::remove_file(&path);
        let end = 1700000000;
        {
            // Esquema de la v1.0.2, con un `ls` tras 9 días de prompt abierto.
            let old = Connection::open(&path).unwrap();
            old.execute_batch(
                "CREATE TABLE command_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, command TEXT NOT NULL,
                    program TEXT NOT NULL, exit_code INTEGER NOT NULL,
                    duration_secs INTEGER NOT NULL, ts INTEGER NOT NULL, cwd TEXT);
                 INSERT INTO command_log (command, program, exit_code, duration_secs, ts)
                 VALUES ('ls', 'ls', 0, 824964, 1700000000);",
            )
            .unwrap();
        }
        let conn = open_db(&path).unwrap();
        assert!(slowest(&conn).is_none());
        // Está en el historial con su hora real: cuenta una sola vez.
        let a = activity(&conn, &[end]).unwrap();
        assert_eq!(a.by_hour.iter().sum::<i64>(), 1);
        // Sin historial se ubica cuando terminó, no 9 días antes.
        let hour_of = |a: Activity| a.by_hour.iter().position(|n| *n == 1);
        assert_eq!(hour_of(activity(&conn, &[]).unwrap()), hour_of(a));

        log(&conn, end + 500, 90);
        assert_eq!(slowest(&conn).unwrap().duration_secs, 90);
        drop(conn);
        assert!(open_db(&path).is_ok()); // abrir de nuevo no repite la migración
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
