# Explorador, archivos y Ctrl+P

Código: `frontend/explorer.js`, `preview.js`, `pdf-preview.js`, `office-preview.js`, `src-tauri/src/spreadsheet.rs`, `resizer.js`, `searcher.js`, `src-tauri/src/fs_explorer.rs`. Lee también [seguridad.md](seguridad.md) si tocas rutas o permisos.

**Abrir carpetas desde el panel sin escribir `cd` (`explorer.js` + `pty.rs::cd_shell` + hooks):**
`browseTo` muestra la carpeta y llama `cd_shell`, que escribe la ruta en `$OCOTE_CD_FILE` y envía una secuencia que ninguna tecla produce (`ESC[6731~`; Shift+F12 en PowerShell). Cada hook la asocia a un widget que entra a la carpeta y redibuja el prompt en su lugar (zsh `reset-prompt`, fish `repaint`, PSReadLine `InvokePrompt`; bash ejecuta `_ocote_cd` y borra su rastro). El widget emite 6731 y 133 A, nunca 133 D: no terminó ningún comando.
- Un clic mientras el prompt se dibuja (unos 80 ms después de cada comando) espera y se envía cuando queda listo.
- Solo se envía con el shell en su prompt (`isAtPrompt`, y en Unix `cd_shell` revisa el proceso en primer plano). Si no, el panel navega solo y aparece el botón `>_` al terminar.
- Una petición a la vez: lo que llega mientras el prompt se dibuja sale como texto.
- `window.ocoteCwd` = cwd del shell activo; `window.ocoteExplorerPath` = carpeta del panel (base de Ctrl+P).
- Passthrough no carga el hook: ahí la terminal no sigue al panel y el botón escribe el `cd`.
- `tests/ui/silent-cd.test.mjs` lo prueba con los 4 shells reales.

**Sync explorador (NO usar fast-path de adivinanza):**
El explorador sincroniza desde `window.onShellCwdChanged(cwd)`, llamado por el handler OSC 6731 con el cwd REAL del shell (expande `~`). NO adivinar la ruta del `cd` tecleado — `currentCommandLine` solo captura teclas crudas y falla con tab-completion/historial.

**Sync explorador con PowerShell (gotcha):**
PowerShell `Set-Location` NO cambia el cwd del proceso a nivel OS (mantiene su ubicación interna). Por eso el polling `get_shell_cwd` (que lee el cwd del proceso) revierte el sync. Solución: `explorer.js` marca shells que emiten OSC 6731 en `_oscShells` y el polling los ignora (el OSC es autoritativo). El polling queda solo para passthrough.

**Operaciones de archivo:**
- **`ocoteConfirm(message)`** en `explorer.js`: reemplaza `window.confirm()` (no funciona en WKWebView). Devuelve `Promise<boolean>`. Foco en Cancelar por defecto. Enter activa el botón enfocado, nunca confirma por su cuenta; Tab se queda dentro del diálogo.
- **Borrado de carpetas**: primero `count_dir_entries()` para mostrar el número en el confirm; luego `delete_item_recursive()` con `remove_dir_all`. Flujo separado para archivos (usa `delete_item` existente).
- **Redimensionamiento**: `resizer.js` escucha `mousedown/move/up` en los handles. Desactiva `transition: none` durante el drag para evitar lag. MutationObserver reactiva/oculta el handle según el estado del panel.
- **Preview** (`preview.js`): `read_text_file()` para código/texto; `read_file_base64()` para imágenes y PDF (`pdf-preview.js`, con pdf.js en `lib/pdfjs`). Highlight.js corre en el frontend, no en Rust.
- **Codificaciones** (`text_decode.rs`): UTF-8, UTF-16 con BOM y, si no es ninguna, Windows-1252. De un RTF se muestra solo el texto.
- **Word** (`office-preview.js`, docx-preview en `lib/docx`): se dibuja en un shadow root para que los estilos del documento no toquen la app. Se quitan los enlaces, que sacarían a la ventana de Ocote.
- **Hojas de cálculo** (`spreadsheet.rs`, crate `calamine`): Rust devuelve una hoja a la vez como texto. Las fórmulas llegan con su último resultado guardado, y los números sin su formato (moneda, porcentaje).
- Un clic en un archivo abre la vista previa. Cada pestaña conserva la suya (`showTabPreview`, `forgetTabPreview`) y se cierra al salir de la carpeta (`closePreviewIfMoved`) o al eliminar el archivo o una carpeta que lo contiene, en todas las pestañas (`closePreviewsOf`).

**Rutas con acentos:**
- **Normalización Unicode de paths (CRÍTICO)**: macOS guarda nombres en NFC (`é`) o NFD (`e`+◌́) según cómo se crearon — incluso mezclado en el mismo directorio. `validate_path_in_root` usa `resolve_existing(path)` que prueba `canonicalize()` en cruda→NFC→NFD y devuelve la primera que resuelva. NUNCA usar `path.exists()`/`canonicalize()` directo sobre paths del usuario: fallan con ENOENT si la forma no byte-coincide con el disco (bug de "Café Divergente" en producción). En APFS estándar, la forma NFC siempre resuelve. Igual para leer archivos de texto/historial: usar `from_utf8_lossy` (ver stats.rs).
- **lsof y locale C (CRÍTICO — la causa raíz del bug de acentos en prod)**: `lsof` escapa los bytes no-ASCII como TEXTO literal `\xNN` cuando corre bajo locale C. Un `.app` lanzado desde Finder NO hereda `LANG` (locale C) → lsof devolvía `Caf\xc3\xa9` (texto) en vez de `Café` → paths corruptos en todo el flujo del explorador. En dev nunca se reproduce (la terminal exporta locale UTF-8). Fix en `get_shell_cwd` (pty.rs): spawn de lsof con `LC_ALL/LANG=en_US.UTF-8` + `decode_lsof_escapes()` como fallback (tests en `lsof_escape_tests`). **REGLA: todo `Command::new` cuya salida contenga paths debe fijar `LC_ALL` explícito** — el entorno de un .app de Finder es mínimo. Si un error muestra `\xNN`, distinguir si son bytes mostrados o texto literal en el string: cambia el diagnóstico por completo.
- Para reproducirlo en desarrollo: `LC_ALL=C pnpm tauri dev`.

**Buscar archivos:**
- **Buscar archivos (Ctrl+P)** (`searcher.js`): comando Rust `search_files(base, query)` → búsqueda recursiva (máx 6 niveles, 50 resultados), salta `node_modules/.git/target/dist/etc`. Orden: exacto → empieza-con → contiene. UI: modal con `window.ocoteExplorerPath` (carpeta del panel) como base. Enter abre preview (archivo) o `cd` (carpeta); Cmd+Enter pega la ruta. Botón lupa en la barra del explorador (junto al `..`).

**Otros:**
- Los nombres largos los recorta el CSS (`.explorer-name`) según el ancho del panel. No los cortes en JS.
- Cache de directorios en `explorer.js`: `dirCache` guarda entradas por 30s.
- `fs_explorer.rs` usa `file_type()` (no `metadata()`) para performance.
- `window._explorerRefresh()`: re-renderiza la vista actual sin ir al backend.
