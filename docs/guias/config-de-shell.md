# Aliases y configuración de shell

Código: `src-tauri/src/aliases.rs`, `shell_config.rs`, `frontend/aliases.js`, `shell-config.js`.

## Aliases

- **Fuente de verdad**: `app_data_dir/aliases.json` (lista `{name, command}`). NUNCA toca el `.zshrc` del usuario.
- **Generación por shell** (`regenerate_files`): de la JSON se generan 3 archivos en app_data_dir:
  - `aliases.sh` (zsh + bash): `alias name='cmd'` — escape `'` → `'\''`.
  - `aliases.fish`: `alias name 'cmd'` — escape fish (`\` y `'`).
  - `aliases.ps1`: `function name { cmd @args }` — PowerShell `Set-Alias` NO acepta argumentos, por eso funciones.
- **Carga**: `pty.rs` inyecta `OCOTE_ALIASES` apuntando al archivo del shell que arranca; las 4 configs bundleadas (`.zshrc`/`bash-hook.bash`/`prompt.fish`/`prompt.ps1`) lo sourcean DESPUÉS de la config del usuario (así los aliases de Ocote ganan en conflictos).
- **Aplican en pestañas NUEVAS** (las configs sourcean al arrancar el shell). No hay re-inyección en shells abiertos — es el modelo natural de config de shell, y el hint en la UI lo aclara.
- **Regeneración en startup**: `aliases::regenerate_from_disk()` en el `.setup()` de main.rs, para que los aliases existentes apliquen tras un reinicio.
- **Validación**: nombre `^[A-Za-z_][A-Za-z0-9_-]*$` (front y back). UI: Settings → tab Aliases. `window.loadAliases()` se llama desde `switchTab`.

## Configuración de shell

- **Fuente de verdad**: `app_data_dir/shell-config.json` (`{env_vars, path_dirs, prefs, init}`). NUNCA toca el `.zshrc`/`config.fish` del usuario. Mismo patrón que aliases.
- **Generación por shell** (`regenerate_files`): `ocote-rc.sh` (zsh+bash), `ocote-rc.fish`, `ocote-rc.ps1`. `pty.rs` inyecta `OCOTE_RC` apuntando al archivo de la familia del shell; las 4 configs bundleadas lo sourcean DESPUÉS de la config del usuario y justo ANTES de `OCOTE_ALIASES`. `regenerate_from_disk()` en el `.setup()` de main.rs.
- **Selector de shell**: `create_shell` ahora acepta `shell: Option<String>` (ruta absoluta que pasa el frontend; `None`/vacío = `$SHELL`). `resolve_shell_path` mapea nombre→ruta y verifica que exista. `detect_shells` detecta instalados probando **rutas absolutas conocidas PRIMERO** (el `.app` de Finder corre con PATH mínimo → `which` puede fallar) y marca `is_login_shell` (= `$SHELL` comparado por basename). El frontend guarda la elección en `localStorage('ocote_default_shell')` (`{id, path}`) y `tab-manager.js` la pasa a `create_shell`. **Aplica solo en pestañas NUEVAS** (igual que aliases).
- **Traducción cross-shell (CRÍTICO)**: zsh y bash sourcean el MISMO `ocote-rc.sh`, así que las opciones específicas van en ramas runtime `if [ -n "$ZSH_VERSION" ]; … elif [ -n "$BASH_VERSION" ]` (un `setopt` suelto rompería bash con "command not found"). fish maneja historial/dedup nativo y no tiene autocd → esas prefs NO se emiten. PowerShell usa PSReadLine (guardado con `if (Get-Module -ListAvailable PSReadLine)`).
- **Preferencias curadas**: `history_size`, `no_duplicate_history`, `autocd`, `share_history`, `timestamps_history`. Mapeo: compartir → zsh `SHARE_HISTORY` / bash `histappend`+`PROMPT_COMMAND` / pwsh `SaveIncrementally`; timestamps → zsh `EXTENDED_HISTORY` / bash `HISTTIMEFORMAT` (pwsh/fish N/A). **Modo Vi y todo lo de keybindings NO es toggle curado** (choca con el orden de carga de plugins/autosuggestions) — va en el **modo avanzado** (`init.{sh,fish,ps1}`, raw por familia, sourceado en el mismo punto seguro).
- **Escape**: `sh_escape` (`'`→`'\''`), `fish_escape` (`\`,`'`), `ps_escape` (`'`→`''`). Nombres de env var validados `^[A-Za-z_][A-Za-z0-9_]*$` (sin `-`, a diferencia de aliases). `clean()` hace trim, filtra y clampa `history_size` a `MAX_HISTORY` (1M).
- **`preview_shell_config(config)`**: genera el `ocote-rc` SIN escribir a disco → la UI muestra "el código que se generará" (transparencia/educativo, alma de Ocote).
- **Pickers** (EDITOR/LANG/PAGER en `shell-config.js`): atajos que upsertean variables de entorno (`.sc-pick` con `data-var`). **Export** copia el JSON al portapapeles; **import** parsea JSON (lo sanea el backend al guardar); **reset** con `window.ocoteConfirm`.
- **Sinergia con Estadísticas**: `timestamps_history` activa `EXTENDED_HISTORY`/`HISTTIMEFORMAT` → da timestamps al dashboard. `stats.rs::activity()` las combina con el log propio sin contar dos veces el mismo comando.
- **6 tests** en `shell_config.rs` (`cargo test shell_config`).
