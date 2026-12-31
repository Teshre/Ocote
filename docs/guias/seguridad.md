# Seguridad

**Defense-in-depth contra XSS + path traversal.** Cualquier string que viene del shell (vía OSC 6731: `cwd`, `branch`, `time`) o del filesystem (nombres de archivo) se trata como no-confiable.

- **Rutas hacia el shell**: siempre con `OCOTE_SHELL.cd()` o `quote()` (`shell-quote.js`), que ajustan las comillas a cada shell. Nunca armar `cd "${ruta}"` a mano: `$(...)` se ejecuta.
- **Escapado en frontend**: `prompt.js` usa `esc()` para renderizar metadata del prompt. `explorer.js` usa `escapeHtml()`, `aliases.js` usa `esc()`, `searcher.js` usa `escHtml()`. Cualquier nuevo renderer que pinte strings del shell DEBE escapar.
- **Validación de path en backend**: las funciones de `fs_explorer.rs` (`list_directory`, `read_text_file`, `read_file_base64`, `create_file`, `create_directory`, `delete_item`, `delete_item_recursive`, `count_dir_entries`, `rename_item`, `search_files`) validan que el `path` recibido sea hijo del `cwd` del shell activo (`ShellState.cwd: Mutex<Option<PathBuf>>` por `shellId` en `pty.rs`) o de la carpeta abierta en el panel (`ShellState.explorer_dir`, que `loadDirectory` registra con `set_explorer_dir` ANTES de listar). El cwd lo reporta solo el shell vía OSC 6731.
- **Backend acepta `shell_id: Option<String>`**: si el frontend aún no pasó el id (caso edge al inicio, antes del primer OSC 6731), el backend hace fallback a `home_dir()`. Es seguro porque el frontend solo lee `window.ocoteActiveShellId`.
- **Race condition evitada**: el handler OSC 6731 en `terminal.js` encadena `invoke('set_shell_cwd').finally(() => onShellCwdChanged)` — el explorador SIEMPRE se sincroniza después de que el backend tiene el nuevo CWD. Si se cambia este orden, vuelve el bug `"Operación fuera del directorio permitido"` al hacer `cd ..`.
- **CSP estricto** (`tauri.conf.json`): `default-src 'self'; img-src 'self' data: asset: https://asset.localhost; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self' data:`. `'unsafe-inline'` se mantiene en styles porque el JS genera estilos dinámicos (preview, highlight.js).
- **Límite 10MB** en `read_text_file`/`read_file_base64` (`MAX_PREVIEW_SIZE`): previene DoS por preview de archivos grandes.
- **Escapado `osascript`**: notificaciones del sistema en macOS dev usan `osascript_escape()` que escapa `\n`/`\r`/`\t` y descarta controles ASCII; sin esto, un title con `"` o `\` ejecuta AppleScript arbitrario.
- **`expand_home()`** en `pty.rs::set_shell_cwd`: el shell emite `~` literal (convención POSIX); convertir a `$HOME` antes de `canonicalize` para no romper la validación.
