# Shells y hooks

Código: `src-tauri/src/pty.rs`, `src-tauri/resources/shell/`. Las 4 shells deben seguir funcionando igual.

**Variables de entorno que pty.rs inyecta al shell:**
- `OCOTE_PROMPT_PRESET` — preset elegido (`pill`|`block`|`minimal`|`ribbon`|`rail`|`passthrough`)
- `OCOTE_ACCENT` — hex del accent del tema SIN `#` (e.g. `E8843A`)
- `OCOTE_PROMPT_HOOK` — ruta absoluta a `resources/shell/prompt.zsh`
- `OCOTE_ZSH_HL` — ruta absoluta a `zsh-syntax-highlighting.zsh`
- `OCOTE_ZSH_AUTOSUGGEST` — ruta a `zsh-autosuggestions.zsh`
- `OCOTE_FZF_BIN` — ruta al binario de fzf de la plataforma (también en Windows → PATH)
- `OCOTE_ALIASES` — ruta al archivo de aliases generado del shell (`aliases.sh`/`.fish`/`.ps1` en app_data_dir); las configs lo sourcean
- `OCOTE_RC` — ruta al archivo de config de shell generado (`ocote-rc.sh`/`.fish`/`.ps1` en app_data_dir); las configs lo sourcean junto a los aliases (ver shell_config.rs)
- `_OCOTE_ZDOTDIR` — ZDOTDIR real del usuario (o `$HOME`) para que el bootstrap sourcee su config

**Bootstrap ZDOTDIR (crítico):**
El `.zshenv` en `resources/shell/` NO reasigna permanentemente ZDOTDIR. Sourcea el `.zshenv` del usuario con su ZDOTDIR temporal y restaura el nuestro para que zsh lea nuestro `.zshrc`. Si se cambia este orden, zsh leería el `.zshrc` del usuario y nunca el bootstrap de Ocote → terminal vacía.

**Orden de carga de plugins de shell (CRÍTICO — `.zshrc`):**
```
1. .zshrc del usuario       2. prompt.zsh (PS1 + fzf widgets)
3. zsh-syntax-highlighting   4. zsh-autosuggestions  ← DEBE ir AL FINAL
```
Si autosuggestions cargara antes que syntax-highlighting, al aceptar una sugerencia con `→` el texto se queda gris (no se recolorea). El widget `_ocote_accept_or_forward` (en `.zshrc`) hace `region_highlight=()` + `zle redisplay` tras aceptar.

**OSC en PROMPT de zsh — gotcha clásico:**
Todo escape no-imprimible en `PROMPT` (como OSC 133 A) DEBE ir envuelto en `%{ %}` (bash: `\[ \]`). Si no, zsh cuenta sus bytes como columnas visibles → cursor desfasado → texto fantasma, duplicados al pegar, artefactos en historial.

**Bash hook (`bash-hook.bash`) — paridad con zsh:**
Cargado vía `bash --rcfile` cuando `$SHELL` es bash. Emite OSC 6731 + 133 D en `_ocote_precmd` (PROMPT_COMMAND) y OSC 133 A al FINAL de PS1 (NO en precmd — el cursor debe estar en la fila del ❯ para el overlay). Gotcha bash: `\[ \]` solo funciona en la cadena PS1 directa, NO dentro de `$(...)`. Las funciones dinámicas (`_ocote_git`, `_ocote_arrow`) envuelven sus escapes en `\001`/`\002` (bytes SOH/STX = `\[`/`\]`). Bash NO tiene autosuggestions (plugin solo-zsh); sí tiene fzf. Probar bash en Ocote: lanzar con `SHELL=/bin/bash pnpm tauri dev`.

**PowerShell hook (`prompt.ps1`):**
Cargado vía `pwsh -NoExit -Command ". '<hook>'"` (corre tras los `$PROFILE`). `function prompt` emite OSC 6731/133 D al inicio (Write-Host, side-effect) y OSC 133 A al final del string retornado. Exit code: capturar `$?`/`$LASTEXITCODE` en la PRIMERA línea de prompt. PSReadLine aporta autosuggestions (`PredictionSource History`) + highlighting nativos. fzf: handlers manuales de PSReadLine (no hay `fzf --powershell`). En Windows, `pty.rs` prefiere `pwsh.exe`, fallback `powershell.exe`. Probar en macOS: `SHELL=$(which pwsh) pnpm tauri dev`.

**Fish hook (`prompt.fish`):**
Cargado vía `fish -C "source <hook>"` (corre DESPUÉS de `config.fish` → nuestro `fish_prompt` gana). fish trae syntax highlighting y autosuggestions NATIVOS — no se bundlean plugins. `fish_prompt` emite OSC 6731/133 D al inicio y OSC 133 A al final (cursor en ❯). fish calcula el ancho del prompt interpretando los escapes él mismo → NO necesita marcadores `%{ %}`/`\[ \]`. Probar: `SHELL=$(which fish) pnpm tauri dev`.

**CRÍTICO — HISTFILE (se rompe code signing):**
Zsh setea `HISTFILE=$ZDOTDIR/.zsh_history` durante su inicialización (antes de cualquier config). Con ZDOTDIR apuntando a `resources/shell/` dentro del `.app`, el historial se escribe dentro del bundle firmado. macOS Gatekeeper detecta el archivo nuevo → sello roto → "app dañada". El auto-updater falla porque la app no puede reemplazarse.
- **Fix en `.zshrc` (paso 7)**: si `HISTFILE` empieza con `$_ocote_self_zdotdir` (el bundle), redirigir a `$HOME/.zsh_history`.
- **NO usar** `: "${HISTFILE:=$HOME/.zsh_history}"` — zsh ya setea HISTFILE antes, el `:=` nunca se dispara. Usar `if [[ "$HISTFILE" == "$_ocote_self_zdotdir"* ]]; then HISTFILE=...`

**fzf — binarios por plataforma en PATH (NO wrapper):**
Los binarios viven en `resources/bin/<plataforma>/fzf` (darwin-arm64, darwin-x64, linux-x64, linux-arm64, win-x64). `pty.rs` añade el dir al PATH → `fzf` es comando real en las 3 shells. Cada hook re-añade el dir al PATH (por si el config del usuario lo resetea). Razón del rename desde `fzf-<plat>`: la integración de fish valida `command -q fzf`, que solo busca ejecutables en PATH (no funciones), así que la función wrapper anterior no servía en fish.
`Ctrl+T` de fzf se desactiva (`bindkey -r "^T"`) porque Ocote lo usa para una pestaña nueva. `macOptionIsMeta: true` en xterm.js es necesario para Option+C en macOS.

**zoxide + bat (bundleados, en `bin/<plataforma>/`):**
zoxide (`z`) se inicializa en cada hook (`zoxide init <shell>`); envuelve la función prompt para registrar dirs visitados. bat queda como comando `bat` SIN aliasear `cat` (preserva la enseñanza del CKB). Ambos en PATH vía el mismo dir que fzf. eza NO se bundlea: no publica binarios de macOS.

**Dev: resources se sirven desde `target/debug/resources/`**, no desde la fuente. Tras editar `resources/shell/*`, hay que copiar a `target/debug/resources/shell/` o recompilar para que el cambio tome efecto en `pnpm tauri dev`.

`create_shell` recibe `rows`, `cols`, `prompt` (preset), `accent` (hex sin `#`) y `shell` (ruta absoluta; vacío = `$SHELL`).
