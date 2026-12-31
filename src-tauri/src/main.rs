// main.rs — Punto de entrada de la aplicación Tauri
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Manager expone manage(), path_resolver() y get_window() en App/AppHandle.
// Necesario en todas las plataformas para el setup de stats (manage + path).
use tauri::Manager;

mod pty;
mod vt_parser;
mod ckb;
mod fs_explorer;
mod context;
mod stats;
mod aliases;
mod shell_config;
mod spreadsheet;
mod text_decode;
mod workspaces;

/// Escapa un string para usarlo DENTRO de un literal AppleScript entre comillas.
/// Escapa `\` y `"` (mínimo histórico) Y todos los caracteres de control ASCII
/// (`\n`, `\r`, `\t`, y cualquier control < 0x20). Sin esto, un body con `\n`
/// podría romper el script e inyectar AppleScript arbitrario que se ejecuta
/// con los permisos del usuario.
#[allow(dead_code)] // solo se usa en builds dev (#[cfg(dev)])
fn osascript_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"'  => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            // Otros controles ASCII: descartar (no son válidos en notificaciones).
            // `let _ = c;` consume el binding para que el compilador no proteste.
            c if (c as u32) < 0x20 => { let _ = c; }
            c => out.push(c),
        }
    }
    out
}

/// Envía una notificación al sistema operativo.
///
/// macOS dev mode:
///   osascript — no necesita registro ni permisos. El ícono muestra "Script Editor"
///   porque el binario de dev no está registrado como .app en el sistema.
///
/// macOS producción (.app bundleado):
///   API de Tauri (UNUserNotificationCenter) — muestra el ícono real de Ocote.
///   La primera vez pide permiso al usuario; después funciona automáticamente.
///
/// Linux:
///   notify-send (libnotify), disponible en la mayoría de distros.
///
/// Windows:
///   API de Tauri — funciona correctamente con el bundle NSIS/MSI.
#[tauri::command]
fn send_notification(app: tauri::AppHandle, title: String, body: String) {

    #[cfg(target_os = "macos")]
    {
        // ── Dev mode: osascript (no requiere registro de .app) ──────────────
        #[cfg(dev)]
        {
            let safe_title = osascript_escape(&title);
            let safe_body  = osascript_escape(&body);
            let script = format!(
                r#"display notification "{}" with title "{}""#,
                safe_body, safe_title
            );
            let _ = std::process::Command::new("osascript")
                .args(["-e", &script])
                .spawn();
            return;
        }

        // ── Producción: API de Tauri (muestra el ícono real de Ocote) ───────
        // La primera vez que se llama, macOS muestra el diálogo de permisos.
        // El usuario acepta una sola vez y la app queda registrada.
        #[cfg(not(dev))]
        {
            let _ = tauri::api::notification::Notification::new(
                &app.config().tauri.bundle.identifier
            )
            .title(&title)
            .body(&body)
            .show();
            return;
        }
    }

    // ── Linux: notify-send ───────────────────────────────────────────────────
    #[cfg(target_os = "linux")]
    {
        let _ = std::process::Command::new("notify-send")
            .args([&title, &body])
            .spawn();
        return;
    }

    // ── Windows: API de Tauri ────────────────────────────────────────────────
    #[cfg(target_os = "windows")]
    {
        let _ = tauri::api::notification::Notification::new(
            &app.config().tauri.bundle.identifier
        )
        .title(&title)
        .body(&body)
        .show();
    }

    let _ = &app; // silenciar warning en plataformas donde app no se usa
}

/// Cambia el ícono del dock/app en runtime. `variant` = "light" | "dark".
/// Los PNG están en resources/icons/ y se bundlean con la app.
///
/// macOS: `window.set_icon()` de Tauri NO afecta el dock (en macOS no hay
/// íconos por-ventana). Hay que llamar `NSApplication.setApplicationIconImage:`
/// vía objc. Windows/Linux: `set_icon` sí funciona.
#[tauri::command]
fn set_app_icon(app: tauri::AppHandle, variant: String) -> Result<(), String> {
    let icon_file = match variant.as_str() {
        "light" => "icon-light.png",
        "dark"  => "icon-dark.png",
        other   => return Err(format!("Variante de ícono inválida: {}", other)),
    };

    let path = app
        .path_resolver()
        .resolve_resource(format!("resources/icons/{}", icon_file))
        .ok_or_else(|| format!("Ícono '{}' no encontrado en recursos", icon_file))?;

    #[cfg(target_os = "macos")]
    {
        set_macos_dock_icon(&path)
    }

    #[cfg(not(target_os = "macos"))]
    {
        let bytes = std::fs::read(&path)
            .map_err(|e| format!("Error al leer ícono '{}': {}", icon_file, e))?;
        app.get_window("main")
            .ok_or_else(|| "Ventana principal no encontrada".to_string())?
            .set_icon(tauri::Icon::Raw(bytes))
            .map_err(|e| format!("Error al aplicar ícono: {}", e))
    }
}

/// macOS: setea el ícono del dock vía NSApplication.setApplicationIconImage:.
/// Dura solo la sesión (al reiniciar vuelve al .icns del bundle); el frontend
/// re-aplica la preferencia guardada al arrancar.
#[cfg(target_os = "macos")]
fn set_macos_dock_icon(path: &std::path::Path) -> Result<(), String> {
    use cocoa::base::{id, nil};
    use cocoa::foundation::NSString;
    use objc::{class, msg_send, sel, sel_impl};

    let path_str = path.to_string_lossy();
    unsafe {
        // NSImage *img = [[NSImage alloc] initWithContentsOfFile:path];
        let ns_path: id = NSString::alloc(nil).init_str(&path_str);
        let image: id = msg_send![class!(NSImage), alloc];
        let image: id = msg_send![image, initWithContentsOfFile: ns_path];
        if image == nil {
            return Err(format!("No se pudo cargar la imagen: {}", path_str));
        }
        // [[NSApplication sharedApplication] setApplicationIconImage:img];
        let ns_app: id = msg_send![class!(NSApplication), sharedApplication];
        let _: () = msg_send![ns_app, setApplicationIconImage: image];
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(pty::PtyState::new())
        .manage(ckb::CkbState::new().expect("error al inicializar CKB"))
        // ── Setup: inicializar la base de datos de estadísticas ──────────────
        // Se abre en el directorio de datos de la app (app_data_dir), p. ej.
        // ~/Library/Application Support/mx.ocote.terminal/stats.db en macOS.
        .setup(|app| {
            // Directorio de datos (con fallback a temp si no se resuelve).
            let dir = app
                .path_resolver()
                .app_data_dir()
                .unwrap_or_else(|| std::env::temp_dir().join("ocote"));
            std::fs::create_dir_all(&dir).ok();
            let db_path = dir.join("stats.db");
            // Si la DB falla, lo registramos pero NO tumbamos la app: las stats
            // simplemente no estarán disponibles (el frontend maneja el error).
            match stats::open_db(&db_path) {
                Ok(conn) => { app.manage(stats::StatsState::new(conn)); }
                Err(e) => { eprintln!("[stats] no se pudo abrir {:?}: {}", db_path, e); }
            }
            // Regenerar los archivos de aliases desde el JSON para que apliquen
            // al primer shell tras un reinicio.
            aliases::regenerate_from_disk(&app.handle());
            // Lo mismo para la config de shell (variables de entorno, PATH,
            // preferencias) — para que aplique al primer shell tras reiniciar.
            shell_config::regenerate_from_disk(&app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // PTY — múltiples shells
            pty::create_shell,
            pty::write_to_shell,
            pty::cd_shell,
            pty::resize_pty,
            pty::get_shell_cwd,
            pty::set_shell_cwd,
            pty::set_explorer_dir,
            pty::close_shell,
            pty::list_shells,
            // Backward compat
            pty::spawn_shell,
            // Fase 2 — activos
            fs_explorer::list_directory,
            fs_explorer::get_home_directory,
            fs_explorer::git_status,
            fs_explorer::read_text_file,
            fs_explorer::read_file_base64,
            spreadsheet::read_spreadsheet,
            fs_explorer::create_file,
            fs_explorer::create_directory,
            fs_explorer::rename_item,
            fs_explorer::delete_item,
            fs_explorer::count_dir_entries,
            fs_explorer::delete_item_recursive,
            fs_explorer::search_files,
            ckb::get_suggestions,
            ckb::get_command_info,
            // Fase 3 — activos
            context::detect_context,
            // Settings
            set_app_icon,
            send_notification,
            // Estadísticas
            stats::log_command,
            stats::get_stats,
            // Aliases
            aliases::get_aliases,
            aliases::save_aliases,
            // Config de shell (variables de entorno, PATH, preferencias)
            shell_config::get_shell_config,
            shell_config::save_shell_config,
            shell_config::detect_shells,
            shell_config::preview_shell_config,
            // Workspaces
            workspaces::get_workspaces,
            workspaces::save_workspaces,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar Ocote");
}
