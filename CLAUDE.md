# Ocote — Contexto del proyecto para Claude

## Qué es Ocote
Terminal de línea de comandos construida con Rust + Tauri. El objetivo es ser la terminal más accesible del mercado, desde principiantes absolutos hasta desarrolladores.

**Posicionamiento:** Anti-IA, determinista, offline-first. Toda la ayuda es local.  
**Mercado objetivo:** América Latina primero (español como lengua primaria).

## Stack técnico
- **Backend:** Rust (crates: `portable-pty`, `vte`, `rusqlite`, `serde`)
- **Frontend/UI:** Tauri + HTML/CSS/JS vanilla (sin frameworks)
- **Base de datos:** SQLite local vía `rusqlite`
- **Plataformas:** macOS, Windows, Linux

## Estructura del proyecto
```
src-tauri/src/
  main.rs            ← entry point Tauri, registra comandos
  pty.rs             ← PTY con portable-pty; create_shell(rows,cols,prompt,accent)
  ckb.rs             ← Command Knowledge Base / SQLite
  fs_explorer.rs     ← árbol de archivos + operaciones + search_files
  context.rs         ← detección de contexto: git, node, rust, etc.
  stats.rs           ← estadísticas: parse historial shell + log SQLite (StatsState)
  aliases.rs         ← editor de aliases: JSON + genera aliases.sh/.fish/.ps1
  shell_config.rs    ← config de shell: JSON + genera ocote-rc.sh/.fish/.ps1; detect_shells; preview_shell_config
  workspaces.rs      ← persistencia de workspaces (JSON opaco en app_data_dir)
src-tauri/resources/
  shell/
    .zshenv          ← ZDOTDIR wrapper: sourcea .zshenv usuario, setea POWERLEVEL9K_INSTANT_PROMPT=off
    .zshrc           ← Bootstrap: (1) config usuario (2) prompt.zsh (3) syntax highlighting
    prompt.zsh       ← Hook de prompt: OSC 6731 + OSC 133 + PS1 por preset
    bash-hook.bash   ← Equivalente bash (cargado via --rcfile)
  zsh-syntax-highlighting/  ← Plugin BSD bundleado
src-tauri/
  Cargo.toml
  tauri.conf.json
frontend/
  index.html         ← layout principal; orden de scripts crítico (ver abajo)
  themes.js          ← 8 temas oficiales generados desde OCOTE_THEME_DATA (base16)
  prompt.js          ← overlay HTML por preset + previewHtml()
  shell-quote.js     ← comillas seguras para enviar rutas al shell
  terminal.js        ← factory xterm.js + OSC handlers (6731, 133) en bindTerminalShell()
  tab-manager.js     ← barra de tabs, múltiples terminales
  explorer.js        ← panel lateral, breadcrumb, menú contextual, operaciones de archivo
  autocomplete.js    ← popup de sugerencias
  tooltip.js         ← card educativa de comandos
  settings.js        ← modal de configuración + prompt/icon pickers con previews en vivo
  ui-i18n.js         ← strings de UI en 5 idiomas (ES/EN/PT/FR/DE)
  icons.js           ← SVG Tabler Icons + 5 temas (Outline/Badge/Ember/Brand/Symbols)
  onboarding.js      ← overlay de bienvenida al primer uso
  preview.js         ← panel de preview de archivos (código con hljs, imágenes, binarios)
  resizer.js         ← drag-to-resize de los 3 paneles; persiste en localStorage
  searcher.js        ← buscador de archivos (Ctrl+P) — modal fuzzy
  terminal-search.js ← buscador de texto en terminal (Ctrl+F) — SearchAddon
  stats.js           ← dashboard de estadísticas (modal, data-driven)
  aliases.js         ← editor de aliases (Settings → tab Aliases)
  shell-config.js    ← config de shell (Settings → tab Shell): selector, env, PATH, prefs, pickers, preview, backup
  shortcuts.js       ← referencia de atajos de teclado (modal, plataforma-aware)
  workspaces.js      ← espacios conmutables + barra + auto-guardado (opt-in)
  theme.css          ← CSS variables + estilos base
  lib/
    highlight.min.js ← highlight.js (colorear código en preview)
    addon-search.js  ← SearchAddon de xterm.js (búsqueda en terminal)
ckb/
  commands.json      ← fuente de datos CKB (153 comandos × 5 idiomas)
```

## Roadmap (4 fases, 12-18 meses)
- **Fase 1 (Meses 1-3):** Fundamentos Rust + PTY + parser VT + primera ventana Tauri
- **Fase 2 (Meses 4-7):** Renderer, explorador de archivos, CKB, autocompletado
- **Fase 3 (Meses 8-12):** Tooltip educativo, sugerencias contextuales, onboarding, distribución
- **Fase 4 (Meses 12-18):** Comunidad, devlog, lanzamiento, credibilidad técnica

## Estado actual — 2026-12-30
**v1.1.0 — Abrir carpetas del panel sin escribir `cd`, vista previa con un clic y por pestaña, Ctrl+F y Estadísticas corregidos, y rutas siempre como texto hacia el shell (detalle en CHANGELOG.md). Sin probar en Windows: la navegación del panel y que el explorador siga al `cd`.**

**v1.0.2 — Shell por pestaña (indicador coloreado + selector `zsh ▾` junto al `+` para abrir pestañas con un shell específico) + i18n de las tabs Shell y Aliases (5 idiomas). v1.0.1 arregló los overlays de prompt (scroll/TUIs/Marker API); v1.0.0 estrenó la config visual de shell.**

**Shell por pestaña (`tab-manager.js`):** `createTab(name, override)` / `createPane(tabId, override)` aceptan un `{id, path}` para abrir con un shell concreto; `resolveNewPaneShell` decide override → default global (`localStorage('ocote_default_shell')`) → login. Cada `paneData` guarda `shell` (id) → `renderTabLabel` pinta `.tab-shell[data-shell=…]` (color por shell en theme.css con `color-mix`). El botón `#tab-new-shell` (`updateNewShellBtn`) muestra el default y abre el menú; `TAB_MANAGER.refreshShellButton` lo sincroniza cuando `shell-config.js` cambia el default.

**i18n (`ui-i18n.js`):** claves `settings.shell.*` y `settings.aliases.*` en los 5 idiomas. HTML con `data-i18n`/`data-i18n-attr`; JS dinámico usa `window.I18N.get(key)` (helper `t()` en shell-config.js/aliases.js), con placeholders `{name}`/`{fam}` vía `.replace()`. `I18N.apply()` corre al inicio (settings.js) y al cambiar idioma.

- zsh/bash/fish/PowerShell conectado al PTY (`pty.rs` con `portable-pty`) ✅
- xterm.js renderizado (migrado desde parser VT custom) ✅
- Input carácter a carácter directo al PTY (`terminal.js`) ✅
- Tab-completion, historial, inline editing, Ctrl+C/D/L vía ZLE ✅
- Explorador de archivos lateral con cache (`explorer.js` + `fs_explorer.rs`) ✅
- Sincronización terminal→explorador vía OSC 6731 (cwd real del shell) + polling ✅
- CKB en SQLite con **153 comandos** en **5 idiomas** (ES/EN/PT/FR/DE) ✅
- Autocompletado visual posicionado debajo del cursor (`autocomplete.js`) ✅
- Tooltip educativo funcional con argumentos (`tooltip.js`) ✅
- **Múltiples terminales** en tabs (`tab-manager.js`): Ctrl+T nuevo tab, Ctrl+W cerrar ✅
- **8 temas oficiales de Ocote** (`themes.js`): Ocote, Brasa, Bosque, Noche, Papel, Tinta, Mezcal, Cacao — paletas originales base16 ✅
- **Panel de configuración** (`settings.js`): modal centrado, tabs General y Apariencia ✅
- **UI traducida** (`ui-i18n.js`): settings, onboarding y breadcrumb en 5 idiomas ✅
- **Breadcrumb navegable** en el explorador: segmentos clicables, dropdown al hover, abreviados si son largos ✅
- **Nerd Fonts** bundleadas: JetBrainsMono NF, FiraCode NF, MesloLGS NF ✅
- **Sistema de prompt nativo** con overlay HTML propio + 5 presets ✅
- **Body overlay Block/Rail**: cubre visualmente toda la salida del comando (no solo header) ✅
- **Zsh-syntax-highlighting** bundleado (BSD) ✅
- **fzf v0.73.1** bundleado (Ctrl+R historial, Option+C/Alt+C cd fuzzy) — 5 plataformas ✅
- **zoxide v0.9.9** (`z` cd inteligente) + **bat v0.26.1** bundleados, en las 4 shells ✅
- **zsh-autosuggestions v0.7.0** bundleado (texto fantasma, → acepta estilo fish) ✅
- **Soporte 4 shells**: zsh (completo), bash (prompt+overlays+fzf), fish y PowerShell (prompt+overlays+fzf, highlighting/suggestions nativos) ✅
- **Ícono light/dark** seleccionable en Settings (`set_app_icon`) ✅
- **Ajustes de terminal**: tamaño de fuente, cursor, scrollback ✅
- **Menú contextual** del explorador con íconos SVG Tabler, hover accent, grupo "Crear" ✅
- **Operaciones de archivo**: crear, renombrar inline, eliminar con confirmación nativa HTML ✅
- **Preview de archivos** (`preview.js`): código con highlight.js, imágenes en base64, doble-click ✅
- **Panel colapsable** (Ctrl+B) y **redimensionamiento de los 3 paneles** (`resizer.js`) ✅
- **5 temas de íconos** en el explorador: Outline, Badge, Ember, Brand, Symbols ✅
- **Preview de íconos en Settings**: cuadrícula en vivo al cambiar tema, sin salir del modal ✅
- **Notificaciones de tab**: dot de color en tabs de fondo (verde éxito / rojo error, auto-limpia al activar) ✅
- **Notificaciones del sistema operativo**: osascript en dev, API Tauri en producción (ícono real de Ocote) ✅
- **Fix AeroSpace/tiling WMs**: `window focus` + polling 300ms recuperan el teclado y detectan foco correctamente ✅
- **Cmd+Option+I**: abre Web Inspector en dev mode (el menú contextual reemplazó el Inspect nativo) ✅
- **Buscador de archivos (Ctrl+P)** (`searcher.js`): fuzzy search recursivo en el CWD; botón lupa en la barra del explorador ✅
- **Buscador de texto en terminal (Ctrl+F)** (`terminal-search.js`): SearchAddon de xterm.js; botón lupa junto al `+` ✅
- **Split panes recursivos** (`tab-manager.js`): árbol binario tipo iTerm; Cmd+D / Cmd+Shift+D, redimensionables, foco con acento ✅
- **Estadísticas de uso** (`stats.rs` + `stats.js`): dashboard offline — historial del shell (top comandos) + log propio vía OSC 133 (hora pico, % errores, comando más lento) ✅
- **Editor de aliases** (`aliases.rs` + `aliases.js`): CRUD visual en Settings; genera archivos por-shell sourceados vía `OCOTE_ALIASES`, sin tocar el `.zshrc` del usuario ✅
- **Config visual de shell** (`shell_config.rs` + `shell-config.js`): tab Settings → Shell. Selector de shell por defecto (`detect_shells` + `create_shell(shell)`, card EN USO resaltada), variables de entorno, carpetas en PATH, preferencias curadas cross-shell (historial: tamaño/no-dup/compartir/timestamps; autocd), modo avanzado (init por familia), pickers EDITOR/LANG/PAGER, "ver código generado" (`preview_shell_config`), export/import/reset. JSON → `ocote-rc.{sh,fish,ps1}` vía `OCOTE_RC`; no toca la config del usuario ✅
- **Referencia de atajos de teclado** (`shortcuts.js`): modal con todos los atajos, plataforma-aware (⌘ mac / Ctrl otros), botón ⌨ en la barra superior ✅
- **Onboarding actualizado**: 6 features (incluye paneles y búsqueda), ícono real con variante, theme-aware, 5 idiomas ✅
- **Workspaces / espacios conmutables** (`workspaces.rs` + `workspaces.js`): opt-in (toggle en Settings); barra entre ruta y tabs; cada workspace es un espacio vivo con sus tabs/splits, auto-guardado ✅
- **Audit de seguridad** (sesión 22): 7 fixes de vulnerabilidades (XSS en `prompt.js`, path traversal en `fs_explorer.rs`, inyección en `osascript`, DoS por archivos grandes, CSP permisivo, `search_files` con validación incorrecta, errores I/O del PTY silenciados) + fix de race condition OSC 6731 ↔ explorador ✅
- **v0.5.5**: Fix normalización Unicode NFC/NFD en `validate_path_in_root` + escapado de paths shell + retry en explorador ✅
- **v0.5.6/v0.5.7**: Fix HISTFILE — zsh escribía `.zsh_history` dentro del bundle rompiendo el code signing seal (auto-updater fallaba). ✅
- **v0.5.8**: Ícono por defecto cambiado a light. `DEFAULTS.appIcon = 'light'`. ✅
- **v0.5.9**: Fix instalador Windows en chino + normalización en `list_directory`. ✅
- **v0.6.0**: **Causa raíz del bug de acentos** — `get_shell_cwd` lanza `lsof` bajo locale C en producción (el `.app` en Finder no hereda UTF-8), escapando bytes no-ASCII como `\xc3\xa9` literal. Fix: `LC_ALL=en_US.UTF-8` + `decode_lsof_escapes()`. ✅

---

## Notas críticas para el próximo agente

### Orden de carga de scripts (CRÍTICO)
```html
<script src="themes.js"></script>   ← 1º: define OCOTE_THEMES + tokens antes que cualquier terminal
<script src="prompt.js"></script>   ← 2º: define OCOTE_PROMPT antes que terminal.js registre OSC handlers
<script src="shell-quote.js"></script> ← comillas para rutas que van al shell
<script src="terminal.js"></script> ← 3º: bindTerminalShell() registra los OSC handlers que llaman OCOTE_PROMPT
<script src="tab-manager.js"></script> ← 4º: crea el primer tab (ya con OCOTE_THEMES y OCOTE_PROMPT listos)
```

### Sistema de prompt (IMPORTANTE — leer antes de tocar)

**Arquitectura: ANSI fallback + Overlay HTML propio (sin Decoration API)**

La Decoration API de xterm.js fue descartada: `registerDecoration` corrompe el canvas renderer. En su lugar, Ocote usa su propio overlay system: divs DOM posicionados sobre el canvas sin pasar por xterm.js.

```
zsh precmd → OSC 6731 JSON {cwd, branch, dirty, time, exit}
           → PROMPT = [línea info ANSI (fallback)]\n[❯ ANSI][OSC 133 A]
                                                              ↓
terminal.js → OSC 133 A handler (cursor en fila ❯)
            → infoAbsRow = cursorAbsRow - 1
            → OCOTE_PROMPT.showPromptOverlay(term, meta, infoAbsRow)
                                              ↓
prompt.js → crea <div class="ocote-ol"> sobre .xterm-screen
          → position:absolute, top: viewportRow * rowPx
          → background: termBg() (cubre texto ANSI debajo)
          → innerHTML = _termRenders[preset](meta, tokens)
```

**Por qué OSC 133 A va al FINAL del PROMPT (después de ❯):**
El cursor queda en la fila del ❯. `infoAbsRow = chevronRow - 1` es siempre la fila info sin importar el scroll o el PROMPT_SP de zsh. Si se pusiera al inicio, tendría que predecir dónde terminará el cursor después de procesar `\n❯`.

**Presets** (guardados en `localStorage('ocote_prompt')`):
| Preset | ANSI fallback | Overlay HTML |
|--------|--------------|-------------|
| `minimal` | `path git · hora \n ❯` | ninguno |
| `pill` | `[path bg] ◖ git ◗ · hora \n ❯` | cápsulas glassmorphism |
| `ribbon` | `path_ git · hora \n ❯` | subrayado gradiente |
| `rail` | `│ path · git · hora \n ❯` | riel vertical 3px |
| `block` | `┌─ path · git · hora \n ❯` | header de card con borde accent |
| `passthrough` | prompt nativo | ninguno |

**Overlay management (`prompt.js`) — anclado a MARKERS de xterm (v1.0.1):**
Los overlays se anclan a `IMarker`s de xterm (`registerMarker`), NO a números de fila absolutos.
El marker sigue a su línea ante trim (recorte de scrollback) y reflow (re-envuelto por ancho) y
xterm lo descarta solo cuando su línea se recorta — así los overlays no se desincronizan.
`terminal.js::_makeMarker(term, offset, fallbackAbsRow)` los crea con fallback a un pseudo-marker.
- `showPromptOverlay(term, meta, infoMarker)` — header; keyea el map por el marker.
- `extendCommandBlock(term, infoMarker, chevMarker, endMarker, exitCode)` — body block/rail.
- `updateOverlayPositions(term)` — reposiciona headers/bodies y limpia los markers descartados.
- `setAltScreen(term, active)` — oculta/muestra los overlays al entrar/salir del buffer alterno.
- `clearOverlays(term)` — limpia headers y bodies (respawn, cerrar tab, clear); dispone markers.
- `refresh()` — re-renderiza headers al cambiar tema; descarta bodies (dispone sus markers).

**Posición = `marker.line - viewportY` (CRÍTICO):** usar `viewportY` (posición viva del scroll,
`= buffer.ydisp`), NO `baseY` (constante estando abajo). `marker.line` y `viewportY` bajan lo
mismo en trim → `vRow` invariante. Reposicionar EN el ciclo de render de xterm: `term.onScroll` +
`term.onRender` (como la DecorationService nativa), NO en un rAF propio — el rAF deja los overlays
un frame por detrás del canvas → arrastre visible ("doble prompt"). Bug histórico: usar `baseY` los
dejaba pegados a la pantalla al scrollear.

**Timing crítico de OSC 133 A y D:**
Los markers DEBEN crearse síncronamente dentro del OSC handler, NO en un requestAnimationFrame: cuando
corre el rAF ya se procesó el resto del write(), que puede traer varios comandos completos, y el cursor
está en el último `❯`. En 133 A: `registerMarker(-1)` = info, `registerMarker(0)` = ❯. En 133 D:
`registerMarker(0)` = fin del output. Solo el dibujo del DOM va en el rAF.

**`_termRenders` (compactos, ajustados a 1 fila ~17px) vs `renders` (tamaño normal para settings picker)**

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

**Ícono del dock en macOS (`set_app_icon` en main.rs):**
`window.set_icon()` de Tauri v1 NO afecta el dock en macOS (no hay íconos por-ventana). Hay rama nativa vía objc: `[[NSApplication sharedApplication] setApplicationIconImage:]` (crates `cocoa`/`objc`, target-specific en Cargo.toml). Dura solo la sesión; el frontend re-aplica la preferencia al arrancar. Win/Linux usan `set_icon` con `Icon::Raw`.

**Encuadre de íconos por OS (README-ICONOS-OS.md en Ocote design):**
macOS espera el arte a 824×824 centrado en 1024 (margen 100px) o el ícono se ve más grande que las apps nativas. Los masters con margen están en `Ocote design/export/icons/macos/ocote-macos-1024{,-dark}.png`. Para regenerar el bundle: `pnpm tauri icon <master-dark>` (dark = default de la app). Los íconos del runtime swap (`resources/icons/icon-{light,dark}.png/.icns`) y el preview (`frontend/icons/`) también usan los masters con margen. Light/dark son gemelos geométricos a propósito (la diferencia de tamaño percibida es irradiación óptica, NO se corrige).

**PowerShell hook (`prompt.ps1`):**
Cargado vía `pwsh -NoExit -Command ". '<hook>'"` (corre tras los `$PROFILE`). `function prompt` emite OSC 6731/133 D al inicio (Write-Host, side-effect) y OSC 133 A al final del string retornado. Exit code: capturar `$?`/`$LASTEXITCODE` en la PRIMERA línea de prompt. PSReadLine aporta autosuggestions (`PredictionSource History`) + highlighting nativos. fzf: handlers manuales de PSReadLine (no hay `fzf --powershell`). En Windows, `pty.rs` prefiere `pwsh.exe`, fallback `powershell.exe`. Probar en macOS: `SHELL=$(which pwsh) pnpm tauri dev`.

**Sync explorador con PowerShell (gotcha):**
PowerShell `Set-Location` NO cambia el cwd del proceso a nivel OS (mantiene su ubicación interna). Por eso el polling `get_shell_cwd` (que lee el cwd del proceso) revierte el sync. Solución: `explorer.js` marca shells que emiten OSC 6731 en `_oscShells` y el polling los ignora (el OSC es autoritativo). El polling queda solo para passthrough.

**Bundling de binarios por plataforma (Tauri v1):**
Los binarios viven en `resources/bin/<plataforma>/`. El bundle NO los lista en `tauri.conf.json` (base); cada build los toma de `tauri.macos.conf.json` / `tauri.linux.conf.json` / `tauri.windows.conf.json`, que Tauri auto-mergea según el OS. GOTCHA: el merge REEMPLAZA arrays (no concatena), así que cada config de plataforma repite la lista COMPLETA de recursos (hooks, plugins, íconos) + solo sus binarios. Si agregas un recurso común nuevo, hay que añadirlo a los 3 configs de plataforma (o el base si no es por-plataforma). macOS incluye darwin-arm64 + darwin-x64 (para builds universales).

**zoxide + bat (bundleados, en `bin/<plataforma>/`):**
zoxide (`z`) se inicializa en cada hook (`zoxide init <shell>`); envuelve la función prompt para registrar dirs visitados. bat queda como comando `bat` SIN aliasear `cat` (preserva la enseñanza del CKB). Ambos en PATH vía el mismo dir que fzf. eza NO se bundlea: no publica binarios de macOS.

**Fish hook (`prompt.fish`):**
Cargado vía `fish -C "source <hook>"` (corre DESPUÉS de `config.fish` → nuestro `fish_prompt` gana). fish trae syntax highlighting y autosuggestions NATIVOS — no se bundlean plugins. `fish_prompt` emite OSC 6731/133 D al inicio y OSC 133 A al final (cursor en ❯). fish calcula el ancho del prompt interpretando los escapes él mismo → NO necesita marcadores `%{ %}`/`\[ \]`. Probar: `SHELL=$(which fish) pnpm tauri dev`.

**fzf — binarios por plataforma en PATH (NO wrapper):**
Los binarios viven en `resources/bin/<plataforma>/fzf` (darwin-arm64, darwin-x64, linux-x64, linux-arm64, win-x64). `pty.rs` añade el dir al PATH → `fzf` es comando real en las 3 shells. Cada hook re-añade el dir al PATH (por si el config del usuario lo resetea). Razón del rename desde `fzf-<plat>`: la integración de fish valida `command -q fzf`, que solo busca ejecutables en PATH (no funciones), así que la función wrapper anterior no servía en fish.

**fzf bundleado:**
El binario se llama `fzf-darwin-arm64` (etc.), NO `fzf`. Una función shell `fzf() { command "$OCOTE_FZF_BIN" "$@"; }` permite que la integración y el usuario lo llamen como `fzf`. `Ctrl+T` se desactiva (`bindkey -r "^T"`) porque Ocote lo usa para nueva pestaña. `macOptionIsMeta:true` en xterm.js es necesario para Option+C en macOS.

**Abrir carpetas desde el panel sin escribir `cd` (`explorer.js` + `pty.rs::cd_shell` + hooks):**
`browseTo` muestra la carpeta y llama `cd_shell`, que escribe la ruta en `$OCOTE_CD_FILE` y envía una secuencia que ninguna tecla produce (`ESC[6731~`; Shift+F12 en PowerShell). Cada hook la asocia a un widget que entra a la carpeta y redibuja el prompt en su lugar (zsh `reset-prompt`, fish `repaint`, PSReadLine `InvokePrompt`; bash ejecuta `_ocote_cd` y borra su rastro). El widget emite 6731 y 133 A, nunca 133 D: no terminó ningún comando.
- Solo se envía con el shell en su prompt (`isAtPrompt`, y en Unix `cd_shell` revisa el proceso en primer plano). Si no, el panel navega solo y aparece el botón `>_` al terminar.
- Una petición a la vez: lo que llega mientras el prompt se dibuja sale como texto.
- `window.ocoteCwd` = cwd del shell activo; `window.ocoteExplorerPath` = carpeta del panel (base de Ctrl+P).
- Passthrough no carga el hook: ahí la terminal no sigue al panel y el botón escribe el `cd`.
- `tests/ui/silent-cd.test.mjs` lo prueba con los 4 shells reales.

**Sync explorador (NO usar fast-path de adivinanza):**
El explorador sincroniza desde `window.onShellCwdChanged(cwd)`, llamado por el handler OSC 6731 con el cwd REAL del shell (expande `~`). NO adivinar la ruta del `cd` tecleado — `currentCommandLine` solo captura teclas crudas y falla con tab-completion/historial.

**CRÍTICO — HISTFILE (se rompe code signing):**
Zsh setea `HISTFILE=$ZDOTDIR/.zsh_history` durante su inicialización (antes de cualquier config). Con ZDOTDIR apuntando a `resources/shell/` dentro del `.app`, el historial se escribe dentro del bundle firmado. macOS Gatekeeper detecta el archivo nuevo → sello roto → "app dañada". El auto-updater falla porque la app no puede reemplazarse.
- **Fix en `.zshrc` (paso 7)**: si `HISTFILE` empieza con `$_ocote_self_zdotdir` (el bundle), redirigir a `$HOME/.zsh_history`.
- **NO usar** `: "${HISTFILE:=$HOME/.zsh_history}"` — zsh ya setea HISTFILE antes, el `:=` nunca se dispara. Usar `if [[ "$HISTFILE" == "$_ocote_self_zdotdir"* ]]; then HISTFILE=...`

**Dev: resources se sirven desde `target/debug/resources/`**, no desde la fuente. Tras editar `resources/shell/*`, hay que copiar a `target/debug/resources/shell/` o recompilar para que el cambio tome efecto en `pnpm tauri dev`.

**CRÍTICO — lsof locale C en producción (no reproducible en dev):**
El `.app` lanzado desde Finder NO hereda `LANG`/`LC_ALL` — corre bajo locale C. `get_shell_cwd` en `pty.rs` usa `lsof -p <pid> -d cwd -Fn`. Bajo locale C, `lsof` escapa bytes no-ASCII como `\xc3\xa9` literal (texto ASCII). En dev heredas UTF-8 de tu terminal → el bug jamás se reproduce en dev.
- **Fix en `pty.rs`**: `lsof` se lanza con `LC_ALL=en_US.UTF-8` antes de parsear.  
- **Red de seguridad**: `decode_lsof_escapes()` decodifica secuencias `\xNN` por si otro escenario produce el mismo escape.
- **Para probar en dev**: `LC_ALL=C pnpm tauri dev` reproduce el entorno del Finder.
- Cualquier comando que invoque herramientas externas (`lsof`, `osascript`, etc.) debe considerar que el locale puede ser C en producción.

`decode_lsof_escapes` — archivo `pty.rs`, función con 3 tests unitarios:
```rust
fn decode_lsof_escapes(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut bytes = s.bytes();
    while let Some(b) = bytes.next() {
        if b == b'\\' {
            if bytes.next() == Some(b'x') {
                let hi = bytes.next().and_then(|c| hex_val(c));
                let lo = bytes.next().and_then(|c| hex_val(c));
                if let (Some(h), Some(l)) = (hi, lo) {
                    out.push((h << 4 | l) as char);
                    continue;
                }
            }
            out.push('\\');
        } else {
            out.push(b as char);
        }
    }
    out
}
```

### Modelo de seguridad (CRÍTICO — leer antes de tocar)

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

**Colores del prompt:**
Los renders NO hardcodean colores. Todos usan `OCOTE_THEMES.getCurrentTokens()` que devuelve `{accent, green, blue, comment, warning, fg}` del tema activo. La FORMA identifica a Ocote; el COLOR hereda del tema.

**API de `window.OCOTE_PROMPT`:**
- `showPromptOverlay(term, meta, infoMarker)` — header (anclado al marker de la fila info)
- `extendCommandBlock(term, infoMarker, chevMarker, endMarker, exitCode)` — body block/rail
- `updateOverlayPositions(term)` — reposiciona todo (scroll/render/resize) y limpia descartados
- `setAltScreen(term, active)` — oculta/muestra overlays en el buffer alterno (vim/htop)
- `clearOverlays(term)` — elimina todos los overlays (tabs, clear, respawn); dispone markers
- `refresh()` — re-renderiza headers con nuevo tema; descarta bodies (se recrean solos)
- `previewHtml(presetId, meta, tokens)` — devuelve HTML para el picker de settings

### Arquitectura de tabs + split panes (IMPORTANTE — leer antes de tocar)
- **`tab-manager.js` maneja DOS estructuras** (reescrito en sesión 17 para split panes):
  - `panes: Map<shellId, paneData>` — registro **PLANO** de TODOS los terminales. `paneData = {shellId, term, fitAddon, searchAddon, el, tabId, name}`.
  - `tabs: Map<tabId, tabData>` — cada tab tiene un **árbol de layout**. `tabData = {tabId, element, container, root, activePaneShellId, name}`.
- **Árbol de layout** (split binario recursivo, estilo iTerm/tmux):
  - hoja: `{ kind:'leaf', shellId }`
  - split: `{ kind:'split', dir:'row'|'col', a:nodo, b:nodo, ratio:0..1 }`
- **Compatibilidad preservada** (CRÍTICO — muchos archivos dependen de esto):
  - `getTab(shellId)` → devuelve `paneData` (tiene `term`, `fitAddon`, `searchAddon`, `name`). NO devuelve datos del tab.
  - `getAllTabs()` → devuelve TODOS los panes `[[shellId, paneData], ...]`. Usado por settings/themes/prompt para aplicar a cada terminal.
  - `window.ocoteActiveShellId` → shellId del **pane enfocado** (el que recibe el teclado).
- **Render**: `renderNode(tree)` construye DOM con flex anidado. Los `pane.el` se **MUEVEN** (appendChild, no clonan) al re-renderizar → el canvas de xterm sobrevive. NUNCA usar `innerHTML` para reconstruir el árbol (destruiría los xterm).
- **`.terminal-pane` y `.pane-split` tienen `flex: 1 1 0` por defecto en CSS** — necesario para que un pane recién creado (antes de `renderTab`) se mida correcto en `createTerminalInstance`.
- **Operaciones**: `splitActivePane(dir)`, `closePane(shellId)` (colapsa árbol; si es el último, cierra tab), `cyclePane(dir)`, `respawnActive()` (respawnea el pane activo in-place).
- `create_shell` en Rust recibe: `rows`, `cols`, `prompt` (preset), `accent` (hex sin #).
- **Atajos**: split usa SOLO `Cmd` (metaKey), nunca `Ctrl` (Ctrl+D = EOF en el shell). Cmd+D (row), Cmd+Shift+D (col), Cmd+Alt+flechas (ciclar), Ctrl/Cmd+W (cerrar pane). Linux/Win usan los botones de la barra de tabs.
- **Bordes de panes** (theme.css): `.pane-split .terminal-pane` → `--border-strong` (caja visible siempre); `.pane-active` → `--accent` 1.5px. Solo aplican dentro de un split (un tab de 1 pane no tiene borde).

### Sistema de temas
- **8 temas oficiales de Ocote** (ids: `ocote`, `brasa`, `bosque`, `noche`, `papel`, `tinta`, `mezcal`, `cacao`). Default = `ocote`. Solo los nuestros — los temas ajenos (Dracula/Nord/etc.) se eliminaron por identidad de marca.
- **Generación programática**: `themes.js` define `OCOTE_THEME_DATA` (espejo de github.com/Teshre/ocote-themes — `bg, fg, cursor, comment, selection, ansi[16]` base16). `buildTheme()` deriva `xterm`, `css` y `tokens` de cada paleta. **Para agregar/quitar un tema: editar SOLO `OCOTE_THEME_DATA`.** No hay que mantener xterm/css/tokens a mano.
- Mapeo base16 → tokens: `accent=cursor`, `green=ansi[2]`, `blue=ansi[4]`, `warning=ansi[3]`, `comment`, `fg`. La regla `tokens.accent === --accent` se cumple automáticamente (ambos = `cursor`).
- `getCurrentTokens()` → tokens del tema activo. `getThemeList()` → datos para el picker (incluye `ansi`, `bg`, etc. para el mini-preview). `applyTheme()` llama `OCOTE_PROMPT.refresh()`.
- **Migración** (`settings.js` `migrateThemeId`): IDs viejos guardados en localStorage (`dark`→`ocote`, `light`→`papel`, ajenos→`ocote`) para que usuarios existentes no queden con tema roto.
- **Selector con mini-preview** (`settings.js` `themeCard`): card con mini-terminal coloreado por la paleta ANSI del tema (porteado de `ocote-themes/gallery.js`).
- `themes.js` **debe cargarse PRIMERO** (antes de `prompt.js`, `terminal.js`, `tab-manager.js`).
- **Repo de temas**: `../ocote-themes` (git, github.com/Teshre/ocote-themes) tiene los temas standalone base16 + exports para 6 terminales. Si se actualizan paletas ahí, hay que reflejar `OCOTE_THEME_DATA` en `themes.js`.

### Pendiente (roadmap): import de temas custom
Permitir que usuarios importen temas externos (Dracula, etc.) vía base16/JSON, guardados en localStorage como `custom`. Decidido como feature futura — por ahora solo los 8 oficiales para mantener identidad de marca.

### Pendiente (roadmap): transparencia de terminal opt-in
Slider de opacidad del fondo (Settings → Apariencia), default 100% opaco → cero cambio para quien no lo quiera. **Insight clave:** la identidad de los temas Ocote vive en el FOREGROUND (accent, prompt, texto); la transparencia solo toca el fondo, así que se preserva el look del tema. **Enfoque:** `transparent: true` + `macOSPrivateApi: true` en tauri.conf.json; `allowTransparency: true` en xterm + `theme.background = rgba(bg, α)`; body/webview con fondo alpha. **Gotcha:** los overlays de prompt (`prompt.js`) tapan el ANSI de respaldo con fondo OPACO (`termBg()`) — con transparencia hay que (a) darles alpha alto (línea de prompt algo menos transparente, se ve intencional) o (b) apagar el ANSI de respaldo (más limpio, toca los hooks de shell). **Cross-platform:** macOS-first (WebKitGTK/WebView2 son irregulares → degradar a opaco). Decisión pendiente: transparencia de toda la ventana (incluye explorador) vs solo el área de terminal. Esfuerzo estimado: medio.

### Notas generales
- `vt_parser.js` fue eliminado en v0.3.0. xterm.js maneja todo el renderizado.
- Backspace usa `\x08` (no `\x7f`). No cambiar sin probar con p10k.
- Cache de directorios en `explorer.js`: `dirCache` guarda entradas por 30s.
- `fs_explorer.rs` usa `file_type()` (no `metadata()`) para performance.
- Tooltip funciona con argumentos gracias a `currentCommandLine` separado de `currentInput`.
- Popup de autocompletado se posiciona debajo del cursor usando `cursorY` y `lineHeight`.
- `get_command_info(name, lang)` → `Option<CommandResponse>` — `null` si no está en CKB.
- `get_suggestions(prefix, lang)` → `Vec<CommandResponse>` — description resuelta en el idioma pedido.
- `lang_column(lang)` en `ckb.rs` es whitelist explícita: nunca interpola user input en SQL.
- `window._explorerRefresh()`: re-renderiza la vista actual sin ir al backend.
- `window.I18N.apply()`: re-aplica los strings de UI al idioma activo.

### Sistema de íconos del explorador
- `frontend/icons.js`: SVGs Tabler Icons (MIT) + lógica para 5 temas.
- **5 temas**: `outline`(seti), `badge`, `ember`, `brand`, `symbols`.
- `window.ICON_SET` expone: `getIconForFile`, `getIconForFolder` (flujo seti), `getThemedIconHtml`, `getThemedFolderHtml` (brand/ember/symbols), `getIconHtmlForTheme`, `getFolderHtmlForTheme` (unificados — usados por settings preview).
- `getEmberColor(ext)` lee `getComputedStyle(documentElement)` en runtime → los colores Ember cambian automáticamente al cambiar el tema de color.
- `getIconTheme()` en `explorer.js` lee `localStorage('ocote_icon_theme')`.
- `applyIconTheme()` en `settings.js` guarda en LS y llama `_explorerRefresh()` + `renderIconPreview()`.
- **REGLA**: variables CSS de Ember usan los nombres reales de `theme.css`: `--syntax-yellow`, `--syntax-blue`, `--syntax-teal`, `--syntax-green`, `--syntax-red`, `--accent`, `--text-secondary`. No usar `--color-*` (no existen).

### Sistema de operaciones de archivo
- **`ocoteConfirm(message)`** en `explorer.js`: reemplaza `window.confirm()` (no funciona en WKWebView). Devuelve `Promise<boolean>`. Foco en Cancelar por defecto.
- **Borrado de carpetas**: primero `count_dir_entries()` para mostrar el número en el confirm; luego `delete_item_recursive()` con `remove_dir_all`. Flujo separado para archivos (usa `delete_item` existente).
- **Redimensionamiento**: `resizer.js` escucha `mousedown/move/up` en los handles. Desactiva `transition: none` durante el drag para evitar lag. MutationObserver reactiva/oculta el handle según el estado del panel.
- **Preview** (`preview.js`): `read_text_file()` para código/texto; `read_file_base64()` para imágenes. Highlight.js corre en el frontend, no en Rust.
- **Normalización Unicode de paths (CRÍTICO)**: macOS guarda nombres en NFC (`é`) o NFD (`e`+◌́) según cómo se crearon — incluso mezclado en el mismo directorio. `validate_path_in_root` usa `resolve_existing(path)` que prueba `canonicalize()` en cruda→NFC→NFD y devuelve la primera que resuelva. NUNCA usar `path.exists()`/`canonicalize()` directo sobre paths del usuario: fallan con ENOENT si la forma no byte-coincide con el disco (bug de "Café Divergente" en producción). En APFS estándar, la forma NFC siempre resuelve. Igual para leer archivos de texto/historial: usar `from_utf8_lossy` (ver stats.rs).
- **lsof y locale C (CRÍTICO — la causa raíz del bug de acentos en prod)**: `lsof` escapa los bytes no-ASCII como TEXTO literal `\xNN` cuando corre bajo locale C. Un `.app` lanzado desde Finder NO hereda `LANG` (locale C) → lsof devolvía `Caf\xc3\xa9` (texto) en vez de `Café` → paths corruptos en todo el flujo del explorador. En dev nunca se reproduce (la terminal exporta locale UTF-8). Fix en `get_shell_cwd` (pty.rs): spawn de lsof con `LC_ALL/LANG=en_US.UTF-8` + `decode_lsof_escapes()` como fallback (tests en `lsof_escape_tests`). **REGLA: todo `Command::new` cuya salida contenga paths debe fijar `LC_ALL` explícito** — el entorno de un .app de Finder es mínimo. Si un error muestra `\xNN`, distinguir si son bytes mostrados o texto literal en el string: cambia el diagnóstico por completo.

### Sistema de notificaciones
- **Dot de tab** (`tab-manager.js → setTabStatus`): aparece en tabs de fondo cuando termina un comando. Verde (éxito) 4s; rojo (error) persiste. Se limpia en `switchTab`. El span `.tab-status` está en cada tab del DOM.
- **Notificación del sistema**: se dispara en `onCommandFinished` de forma **síncrona** (FUERA de rAF — rAF se pausa en background WKWebView). Condición: `!isActiveTab || appIsBackground` Y `durationSecs >= threshold`.
- **Detección de foco** (`windowFocused`): 3 capas — `window blur/focus` (DOM), `tauri://blur/focus` (Tauri), `setInterval 300ms document.hasFocus()`. El polling es necesario para AeroSpace que no dispara `blur` cuando cambia el foco entre ventanas del mismo espacio.
- **Plataformas**: macOS dev → `osascript` (sin registro), macOS prod → `tauri::api::notification` (ícono real), Linux → `notify-send`, Windows → `tauri::api::notification`. La detección de dev/prod usa `#[cfg(dev)]` de Tauri.
- **Settings**: `ocote_system_notifications` (bool) + `ocote_notif_threshold` (int, segundos). Toggle HTML propio (no `<input type="checkbox">` nativo estilizado).
- **`Cmd+Option+I`**: abre Web Inspector en dev. Necesario porque el menú contextual personalizado del explorador reemplazó el "Inspect" nativo del browser.

### Buscadores (dos, NO confundir)
- **Buscar archivos (Ctrl+P)** (`searcher.js`): comando Rust `search_files(base, query)` → búsqueda recursiva (máx 6 niveles, 50 resultados), salta `node_modules/.git/target/dist/etc`. Orden: exacto → empieza-con → contiene. UI: modal con `window.ocoteExplorerPath` (carpeta del panel) como base. Enter abre preview (archivo) o `cd` (carpeta); Cmd+Enter pega la ruta. Botón lupa en la barra del explorador (junto al `..`).
- **Buscar texto en terminal (Ctrl+F)** (`terminal-search.js`): usa `SearchAddon` de xterm.js (`frontend/lib/addon-search.js`, bundleado igual que addon-fit). Se carga por instancia en `createTerminalInstance` → expuesto en `{term, fitAddon, searchAddon}`. Barra flotante arriba-derecha. Enter/Shift+Enter navega. Botón lupa junto al `+`.
- Ambos atajos se capturan en `capture:true` para interceptar antes que xterm.js. Ambos tienen botón visible (UX principiantes) + tooltip con el atajo (enseña al experto).

### Sistema de estadísticas (`stats.rs` + `stats.js`)
- **Dos fuentes, 100% offline:**
  1. **Historial del shell** (`read_shell_history` → `parse_history`): lee `~/.zsh_history` / `.bash_history` / fish / PSReadLine según `$SHELL`. Da top programas, top comandos, total, únicos. Disponible desde el primer uso.
  2. **Log propio** (SQLite en `app_data_dir/stats.db`): cada comando ejecutado en Ocote se registra vía `log_command` (llamado desde el handler OSC 133 D de terminal.js). Da hora pico, % éxito/error, comando más lento, días activos. Crece con el uso.
- **CRÍTICO — leer historial con `from_utf8_lossy`, NO `read_to_string`**: los `.zsh_history` tienen bytes no-UTF8 (metafication 0x83, acentos); `read_to_string` falla entero con un byte inválido → 0 comandos. Leer bytes + lossy lo resuelve.
- **CRÍTICO — unir comandos multilínea**: zsh/bash guardan código pegado (heredocs, scripts) con continuación `\` al final de línea. Sin unirlos, las stats se contaminan con `\`, `import json\`, `def main():\`. `parse_history` acumula en buffer hasta una línea que no termine en `\`.
- **Captura del comando** (`terminal.js`): `pendingCommand: Map<shellId, texto>` se setea en `updateCurrentInput` al Enter; se consume en OSC 133 D para emparejar comando + exitCode + duración. El log es shell-agnóstico (funciona con los 4 shells).
- **Duración**: desde OSC 133 B (lo emiten los hooks de zsh, fish y bash 4.4+; en PowerShell y bash 3.2, desde el Enter). NUNCA desde 133 A: el prompt puede llevar días abierto. En `command_log`, `timed = 0` marca filas viejas cuya duración no sirve.
- **Fechas inventadas**: `reliable_dates()` descarta las que zsh repite en todo un historial que no tenía fechas.
- **`StatsState`** se inicializa en el `.setup()` hook de main.rs (necesita `app_data_dir`). Fallback a temp_dir si no se resuelve; no tumba la app si falla.
- Botón gráfico en la barra superior (junto a ⚙️) → `window.openStats()`. Modal data-driven (HTML generado en `stats.js`).

### Sistema de aliases (`aliases.rs` + `aliases.js`)
- **Fuente de verdad**: `app_data_dir/aliases.json` (lista `{name, command}`). NUNCA toca el `.zshrc` del usuario.
- **Generación por shell** (`regenerate_files`): de la JSON se generan 3 archivos en app_data_dir:
  - `aliases.sh` (zsh + bash): `alias name='cmd'` — escape `'` → `'\''`.
  - `aliases.fish`: `alias name 'cmd'` — escape fish (`\` y `'`).
  - `aliases.ps1`: `function name { cmd @args }` — PowerShell `Set-Alias` NO acepta argumentos, por eso funciones.
- **Carga**: `pty.rs` inyecta `OCOTE_ALIASES` apuntando al archivo del shell que arranca; las 4 configs bundleadas (`.zshrc`/`bash-hook.bash`/`prompt.fish`/`prompt.ps1`) lo sourcean DESPUÉS de la config del usuario (así los aliases de Ocote ganan en conflictos).
- **Aplican en pestañas NUEVAS** (las configs sourcean al arrancar el shell). No hay re-inyección en shells abiertos — es el modelo natural de config de shell, y el hint en la UI lo aclara.
- **Regeneración en startup**: `aliases::regenerate_from_disk()` en el `.setup()` de main.rs, para que los aliases existentes apliquen tras un reinicio.
- **Validación**: nombre `^[A-Za-z_][A-Za-z0-9_-]*$` (front y back). UI: Settings → tab Aliases. `window.loadAliases()` se llama desde `switchTab`.

### Sistema de config de shell (`shell_config.rs` + `shell-config.js`)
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

### Referencia de atajos + Onboarding (`shortcuts.js`, `onboarding.js`)
- **`shortcuts.js`**: modal 100% estático (sin Rust) con todos los atajos en `GROUPS`. Plataforma-aware: `isMac` → `⌘⌥⇧⌃`, otros → `Ctrl/Alt/Shift`. Botón ⌨ `#shortcuts-btn` en la barra superior → `window.openShortcuts()`. **Si agregas/cambias un atajo en el código, actualiza también `GROUPS` aquí.**
- **Onboarding** (`onboarding.js` + HTML en index.html): 6 features (explorador, autocompletado, tooltip, paneles, búsqueda, offline). Theme-aware (usa variables CSS; `settings.js applyAll()` aplica el tema antes del show a 600ms). Logo usa `icons/icon-dark.png`/`icon-light.png` según `localStorage('ocote_app_icon')`. i18n en los 5 idiomas (claves `onboarding.feature.*`). Se ve con Ctrl+Shift+? o en primer uso.

### Workspaces / espacios conmutables (`workspaces.rs` + `workspaces.js`)
- **OPT-IN**: toggle `ocote_workspaces_enabled` en Settings → General. Apagado (default) → no hay barra y todo funciona como tabs normales.
- **Modelo de espacios** (en `tab-manager.js`): cada tab tiene `spaceId`. `activeSpaceId` ('default' o 'ws:<nombre>'). Solo se ven las tabs del espacio activo (`refreshSpaceVisibility`). **Mientras solo exista 'default', es un no-op → comportamiento normal intacto.**
- **API de espacios** (TAB_MANAGER): `switchToSpace(id)`, `openWorkspaceSpace(name, tabsLayout)` (materializa si no está vivo, conmuta si sí), `getActiveSpaceId`, `spaceIsLive`, `setOnSpacesChanged` (barra), `setOnLayoutChanged` (auto-save). `exportLayout()` exporta SOLO el espacio activo.
- **Auto-guardado** (workspaces.js): `onLayoutChanged` (fired en createTab/closeTab/split/closePane/switchToTab) → `scheduleAutosave` (debounce 700ms) → `autosaveActive()` exporta el espacio activo y persiste bajo su nombre. También guarda al conmutar (antes de salir) y en `window blur` (captura cd's). Default NO se persiste (es borrador).
- **Crear**: "+ Workspace" → input inline en la barra → crea espacio vacío vivo (1 tab) y entra. NO hay modal de "elegir pestañas" — todo el espacio se auto-guarda.
- **Persistencia**: `workspaces.rs` guarda/lee `app_data_dir/workspaces.json` como `serde_json::Value` (opaco; el frontend define el esquema). Árbol: `{kind:'leaf',cwd}` | `{kind:'split',dir,ratio,a,b}`.
- **CRÍTICO**: el DOM de panes se MUEVE al re-renderizar (nunca innerHTML) — ver nota de split panes. Al materializar un workspace se setea `activeSpaceId` ANTES de crear las tabs para que se etiqueten en el espacio correcto.

---

## Historial de avances

**Fase 4 — Avance al 2026-07-04 (sesión 25) — v1.0.1:**
✅ **Fixes del sistema de overlays de prompt** (`prompt.js` + `terminal.js` + `autocomplete.js` + `tab-manager.js` + `settings.js`):
  - **Scroll no arrastra**: `baseY`→`viewportY` + reposicionar en el ciclo de render (`onScroll`+`onRender`), no en un rAF propio (dejaba un frame de lag → "doble prompt").
  - **Autocompletado no aparece sobre TUIs** (vim/htop/`cops`): gate por "comando de primer plano corriendo" (OSC 133) **o** buffer alternativo. Overlays de prompt ocultados en el buffer alterno (`onBufferChange`).
  - **Anclaje migrado a la Marker API** (`registerMarker`): sobrevive trim (+10 000 líneas) y reflow (cambio de ancho); antes derivaba con un número de fila fijo. Fallback a pseudo-marker.
  - **Resize/fuente** reposicionan overlays (handler de resize consolidado); `clearOverlays` al cerrar; perf (h/ydisp una vez por pasada).
  - Verificado contra el código real de xterm (offsets, consistencia trim/reflow). Gotcha de proceso: dev SIN hot-reload → reiniciar `pnpm tauri dev` para cargar cambios de frontend.

**Fase 4 — Avance al 2026-06-23 (sesión 24):**
✅ **Config visual de shell** (`shell_config.rs` + `shell-config.js`), Settings → Shell:
  - **Selector de shell por defecto** (zsh/bash/fish/PowerShell) — `detect_shells` (rutas absolutas primero, robusto ante el PATH mínimo del `.app`) + `create_shell` acepta `shell` + inyecta `OCOTE_RC`; pestañas nuevas; card EN USO resaltada (`is_login_shell` = `$SHELL`).
  - **Variables de entorno** + **carpetas en PATH** + **preferencias curadas cross-shell** (historial: tamaño/no-dup/compartir/timestamps; autocd) + **modo avanzado** (init por familia, raw).
  - **Pickers** EDITOR/LANG/PAGER; **ver código generado** (`preview_shell_config`, sin escribir a disco); **export/import/reset**.
  - Traducción por shell con ramas `$ZSH_VERSION`/`$BASH_VERSION` en el mismo `ocote-rc.sh`; fish nativo; PSReadLine. Las 4 configs sourcean `$OCOTE_RC` junto a `$OCOTE_ALIASES`. 6 tests.
  - **Sinergia**: timestamps → habilita métricas temporales de Estadísticas (ver `stats.rs::activity()`).
  - **Descartado**: `chsh` (modifica el OS fuera de Ocote); elección de shell por-pestaña (futuro).

**Fase 4 — Avance al 2026-06-06 (sesión 22):**
✅ **Audit de seguridad + race condition fix** — 9 fixes aplicados + build de producción verificado:
  - **XSS en `prompt.js`** (severidad alta): `m.cwd`/`m.branch`/`m.time` del JSON de OSC 6731 se inyectaban sin escapar en los 8 renderers. Una rama git con `<img src=x onerror=…>` ejecutaba código. Fix: `esc()` local aplicada consistentemente.
  - **Path traversal en `fs_explorer.rs`**: 10 funciones aceptaban cualquier path. Combinado con el XSS, daba lectura de `~/.ssh/id_rsa` o `/etc/passwd`. Fix: `cwd: Mutex<Option<PathBuf>>` por `shellId` en `ShellState`; `check_path_for_shell` aplicado a las 10 funciones.
  - **Inyección en `osascript`** (severidad media): title/body de notificaciones se interpolaban sin escapar. Fix: `osascript_escape()`.
  - **DoS por archivos grandes**: `read_text_file`/`read_file_base64` sin límite. Fix: `MAX_PREVIEW_SIZE = 10MB`.
  - **CSP permisivo**: `default-src 'self' 'unsafe-inline' 'unsafe-eval'`. Fix: CSP estricto.
  - **`search_files` con validación incorrecta**: usaba HOME en vez del CWD del shell. Fix: ahora también pasa `shell_id`.
  - **Errores I/O del PTY silenciados**: el thread lector fallaba sin notificar. Fix: emite `pty-error` y loguea.
  - **Race condition `cd ..`**: el handler OSC 6731 disparaba `set_shell_cwd` y `onShellCwdChanged` en paralelo; el explorador llamaba `list_directory` antes de que el backend actualizara el CWD → `"Operación fuera del directorio permitido"`. Fix: `set_shell_cwd.finally(() => onShellCwdChanged)`. También removidos `loadDirectory(path)` optimistas del breadcrumb y click en carpeta del explorador.
  - **`~` no se expandía en `set_shell_cwd`**: el shell emite `~` literal. Fix: `expand_home()` convierte `~` → `$HOME` antes de canonicalizar.
  - **Limpieza de repo**: `.gitignore` ampliado con `.agents/`, `.claude/`, `skills-lock.json` (artefactos de opencode/Claude Code) y `demo/` (proyecto HyperFrames local; assets finales en `docs/assets/`).
✅ Build de producción final verificado: `.app` + `.dmg` en `target/release/bundle/`. Mismos 8 warnings pre-existentes de `objc` macros.

**Fase 3 COMPLETADA — 2026-05-23:**
✅ Detección de contexto (`context.rs`): Git, Node, Rust, Python, Docker, Go, Make.
✅ Contexto en autocompletado: sugerencias contextuales primero (badge naranja), luego CKB.
✅ Onboarding: overlay animado al primer uso, grid 2×2. Ctrl+Shift+? para volver a verlo.
✅ Soporte TUI: `resize_pty(rows, cols)` sincroniza tamaño PTY↔xterm.js vía SIGWINCH.
✅ Distribución: GitHub Actions compila macOS (.dmg), Windows (.exe NSIS), Linux (.AppImage/.deb).

**Fase 4 — Avance al 2026-05-25:**
✅ CKB multilenguaje: 153 comandos × 5 idiomas en SQLite.
✅ Tooltip traducido: etiquetas de UI en 5 idiomas.
✅ Íconos SVG en explorador: Tabler Icons outline, 80+ extensiones y carpetas.
✅ Panel de configuración: modal centrado, tabs General y Apariencia.
✅ 10 temas de color con paleta oficial Ocote (ember #E8843A / charcoal #14100C).
✅ Nerd Fonts bundleadas: JetBrainsMono NF, FiraCode NF, MesloLGS NF.
✅ UI internacionalizada: ui-i18n.js traduce a ES/EN/PT/FR/DE.
✅ Breadcrumb navegable en explorador.
✅ Múltiples terminales en tabs.
✅ Sincronización tema xterm.js en todos los tabs.

**Fase 4 — Avance al 2026-05-29 (primera parte):**
✅ **Overlay system propio** — HTML/CSS sobre canvas xterm.js sin Decoration API.
  - `_rowPx()` usa `term._core._renderService.dimensions.css.cell.height` (21.5px exacto).
  - OSC 133 A al final del PROMPT; `requestAnimationFrame` lee cursor después del write().
  - `infoAbsRow = chevronAbsRow - 1`. Overlays posicionados correctamente.
  - `refresh()` re-renderiza overlays con nuevos colores al cambiar tema.
  - `el.dataset.meta` guarda JSON del prompt para re-renderizar.
✅ **Presets** (5 + passthrough): pill, block, minimal, ribbon, rail, passthrough.
✅ **Picker de prompts** en Settings → Apariencia: cards con preview en vivo, preview grande al seleccionar.
✅ **Bootstrap ZDOTDIR correcto**, **zsh-syntax-highlighting** bundleado, **tokens semánticos**.
✅ **OSC 6731 + OSC 133** Shell Integration funcionando.

**Fase 4 — Avance al 2026-05-29 (segunda parte — sesión 10):**
✅ **Body overlay Block y Rail**: `extendCommandBlock()` cubre visualmente toda la salida del comando.
  - OSC 133 D leído síncronamente para `endAbsRow` correcto (sin race condition con rAF).
  - Block body: `border-left` + fondo tenue; rojo si `exitCode !== 0`.
  - Rail body: solo stripe de 3px, sin fondo.
✅ **Fix colores de tema**: `TOKENS.accent` alineado con `--accent` CSS para todos los temas (Nord, Tokyo Night, Dracula, One Dark, Gruvbox, Solarized).
✅ **Fix watermark cubierta**: `#terminal-watermark` subido de `z-index:4` a `z-index:10`.
✅ **Fix prompts fantasma tras `clear`**: detectar `\x1b[2J` en listener PTY y llamar `clearOverlays()`.
✅ **Settings rediseñado**: modal 1100px, layout grid+preview lado a lado, 3 cols, 10 temas en fila, tipografía+iconos combinados.
✅ **Block preview honesto**: eliminado footer ficticio (exit 0, copy·rerun·share no implementados).
✅ **Rail big preview corregido**: renderer propio con stripe de altura fija.

**Fase 4 — Avance al 2026-05-30 (sesión 11):**
✅ **fzf v0.73.1** bundleado (5 plataformas): Ctrl+R historial fuzzy, Option+C cd fuzzy.
  - Wrapper `fzf()` → binario real; Ctrl+T desactivado; `macOptionIsMeta:true` para Alt+C.
✅ **zsh-autosuggestions v0.7.0** bundleado: → acepta sugerencia completa estilo fish.
✅ **Ícono light/dark** en Settings (`set_app_icon`, feature `icon-png`, `.icns` generados).
✅ **Ajustes de terminal**: font size, cursor, scrollback. Reorg General/Apariencia.
✅ **Fix prompt width**: OSC 133 A envuelto en `%{ %}` (fantasmas, paste, historial).
✅ **Fix color gris al aceptar →**: orden de carga HL→autosuggestions + `region_highlight=()`.
✅ **Fix explorador "ruta no existe"**: sync vía OSC 6731 cwd real (no adivinanza del cd).
✅ **pty.rs cross-platform**: Windows recibe OCOTE_FZF_BIN.

**Fase 4 — Avance al 2026-05-31 (sesión 12):**
✅ **Soporte fish** (`prompt.fish`): fish_prompt con 5 presets + OSC 6731/133. Highlighting + autosuggestions nativos de fish. Validado en fish 4.7.1.
✅ **Refactor binarios fzf**: `bin/<plataforma>/fzf` + PATH (sin wrapper). Arregla `command -q fzf` de fish y simplifica zsh/bash.
✅ **3 shells soportados**: zsh, bash, fish.
✅ **Build de producción verificado** (`pnpm tauri build`): .app 34MB / .dmg 15MB; todos los recursos (fzf, plugins, hooks, íconos) bundleados y resueltos desde el .app.
✅ **Fix ícono del dock en macOS**: rama nativa objc `setApplicationIconImage:` (window.set_icon es no-op en dock macOS).
✅ **Fix encuadre de íconos macOS**: regenerados con margen 824/1024 (antes borde-a-borde se veía más grande que apps nativas).

**Fase 4 — Avance al 2026-06-03 (sesión 13):**
✅ **Menú contextual del explorador rediseñado**: íconos SVG Tabler inline (sin emojis), hover con `accent-dim` + borde izquierdo naranja, grupo "CREAR" con label, animación `scale+translateY`.
✅ **Operaciones de archivo completas** en el explorador:
  - Crear archivo/carpeta inline (input dentro del panel).
  - Renombrar inline (input sobre el nombre).
  - Eliminar con `ocoteConfirm()` — modal HTML propio que reemplaza `window.confirm()` (que no funciona en WKWebView/macOS).
  - **Borrado recursivo de carpetas**: `count_dir_entries()` muestra cuántos elementos hay; `delete_item_recursive()` usa `remove_dir_all`. Confirmación diferenciada: vacía vs con contenido.
✅ **`ocoteConfirm(message)`** (`explorer.js`): modal HTML con backdrop blur, animación pop-in, botón Cancelar con foco por defecto (seguridad), Esc/Enter.
✅ **Preview de archivos** (`preview.js`): panel derecho con código coloreado (highlight.js, 40+ lenguajes), imágenes via base64 (`read_file_base64`), warning para archivos >500KB. Doble-click en explorador o "Vista previa" del menú contextual.
✅ **Panel colapsable** (Ctrl+B, persiste estado en localStorage) — ya existía; corregido listener duplicado en `renderEntries`.
✅ **Redimensionamiento de paneles** (`resizer.js`): handles de arrastre entre explorador↔terminal y terminal↔preview. MutationObserver para mostrar/ocultar resizer según panel visible. Persiste anchos en `localStorage('ocote_panel_explorer_w'/'ocote_panel_preview_w')`. Desactiva `transition` durante el drag para fluidez; llama `fitAddon.fit()` al soltar.
✅ **5 temas de íconos** en el explorador (`icons.js`):
  - `Outline` (seti): SVGs Tabler stroke, ya existía.
  - `Badge`: etiquetas de texto con fondo, ya existía.
  - `Ember` ✨: cuadrado outline + fill 18% en colores del tema activo (`--syntax-*`); cambia automáticamente al cambiar tema.
  - `Brand` ✨: cuadrado sólido con color oficial de cada tecnología.
  - `Symbols` ✨: glifo Unicode desnudo (`λ` JS, `π` Python, `⚙` Rust, `☕` Java…).
✅ **Preview de íconos en Settings** (`settings.js`): cuadrícula de 12 elementos (8 archivos + 4 carpetas) se actualiza en tiempo real al cambiar tema, sin salir del modal.

**Fase 4 — Avance al 2026-06-04 (sesión 16):**
✅ **Notificaciones de tab**: dot de 6px en tabs de fondo — verde (éxito, 4s) / rojo (error, persiste).
  - Se limpia automáticamente al activar el tab (`switchTab → clearTabStatus`).
  - CSS: `animation: tab-dot-pop` con `cubic-bezier(0.34, 1.56, 0.64, 1)`.
✅ **Notificaciones del sistema operativo**:
  - Dev (macOS): `osascript` — sin registro ni permisos, funciona siempre.
  - Producción (macOS): API de Tauri (`UNUserNotificationCenter`) — muestra ícono real de Ocote.
  - Linux: `notify-send`. Windows: API de Tauri.
  - Configurable en Settings → General: toggle on/off + umbral (3s/5s/10s/30s, default 5s).
✅ **Fix AeroSpace/tiling WMs**: ventana "se trababa" al volver — `window.addEventListener('focus')` relanza `term.focus()`. Resize de ventana con debounce 150ms llama `fitAddon.fit()` en todos los tabs.
✅ **Fix detección de foco** (3 capas): `window blur/focus` (DOM nativo) + `tauri://focus/blur` (backup) + `setInterval 300ms document.hasFocus()` (necesario para AeroSpace que no dispara blur DOM en el mismo espacio).
✅ **Fix rAF en background**: `onCommandFinished` movido fuera de `requestAnimationFrame` — rAF se pausa en ventanas sin foco, bloqueando las notificaciones.
✅ **Fix lógica de notificación**: antes el check `shellId === activeShellId` bloqueaba la notificación si el comando corría en el tab activo (el caso más común). Ahora notifica siempre que la app esté en background, sin importar qué tab.
✅ **Cmd+Option+I**: abre Web Inspector en dev mode (el menú contextual del explorador reemplazó el Inspect nativo del browser).

**Fase 4 — Avance al 2026-06-04 (sesión 17):**
✅ **Buscador de archivos (Ctrl+P)** (`searcher.js` + `search_files` en Rust):
  - Fuzzy search recursivo en el CWD (máx 6 niveles, 50 resultados); salta node_modules/.git/target/etc.
  - Orden por relevancia: exacto → empieza-con → contiene. Highlight del match en accent.
  - Enter → preview (archivo) o cd (carpeta); Cmd+Enter → pega la ruta. Botón lupa en la barra del explorador.
✅ **Buscador de texto en terminal (Ctrl+F)** (`terminal-search.js`):
  - `@xterm/addon-search` v0.16 bundleado (`lib/addon-search.js`); cargado por instancia.
  - Barra flotante arriba-derecha; Enter/Shift+Enter navega; botón lupa junto al `+`.
✅ **Botones visuales para ambos buscadores** (UX principiantes + tooltip con atajo para expertos).
✅ **Split panes recursivos** (`tab-manager.js` reescrito):
  - Árbol binario tipo iTerm/tmux: cualquier pane se divide otra vez en cualquier dirección.
  - `panes: Map<shellId>` plano (compat) + `tabs: Map<tabId>` con árbol de layout.
  - renderNode() mueve los pane.el (preserva xterm); resizers arrastrables; cerrar colapsa el árbol.
  - Cmd+D (lado a lado), Cmd+Shift+D (apilado), Cmd+Alt+flechas (ciclar), Ctrl/Cmd+W (cerrar pane).
  - Botones en la barra de tabs; badge contador de panes; foco con borde accent.
✅ **Bordes de panes estilo caja** (theme.css): cada pane con `--border-strong` visible siempre; activo con `--accent`.

**Fase 4 — Avance al 2026-06-04 (sesión 18):**
✅ **Estadísticas de uso** (`stats.rs` + `stats.js`), 100% offline, dashboard modal:
  - Historial del shell: top programas, top comandos, total, únicos (desde el primer uso).
  - Log propio (SQLite vía OSC 133): hora pico, % éxito/error, comando más lento, días activos.
  - Fix `from_utf8_lossy` (los .zsh_history no son UTF-8 puro → read_to_string daba 0).
  - Fix unión de comandos multilínea (continuación `\` — eliminaba ruido `\`, `import json\`).
  - Soporte 4 shells (zsh/bash/fish/PowerShell PSReadLine). Log shell-agnóstico.
  - `StatsState` (SQLite) inicializado en `.setup()` con `app_data_dir`; `use tauri::Manager` ahora incondicional.

**Fase 4 — Avance al 2026-06-04 (sesión 19):**
✅ **Editor de aliases** (`aliases.rs` + `aliases.js`), Settings → tab Aliases:
  - CRUD visual (nombre → comando), validación, sin tocar el `.zshrc` del usuario.
  - JSON como fuente de verdad → genera `aliases.sh`/`.fish`/`.ps1` por shell.
  - `pty.rs` inyecta `OCOTE_ALIASES`; las 4 configs bundleadas lo sourcean tras la config del usuario.
  - PowerShell usa `function name { cmd @args }` (Set-Alias no acepta argumentos).
  - Aplican en pestañas nuevas; regenerados en `.setup()` desde el JSON.

**🎯 Las 5 mejoras "out of the box" del roadmap están COMPLETAS:** notificaciones, buscadores (Ctrl+P/Ctrl+F), split panes, estadísticas, editor de aliases.

**Fase 4 — Avance al 2026-06-05 (sesión 20):**
✅ **Referencia de atajos de teclado** (`shortcuts.js`): modal con todos los atajos del código, agrupados, plataforma-aware (⌘ mac / Ctrl otros). Botón ⌨ en la barra superior.
✅ **Onboarding actualizado**: 6 features (agregadas paneles + búsqueda/atajos con `<kbd>` chips), ícono real con variante light/dark, i18n en 5 idiomas, theme-aware confirmado, `max-height` para no desbordar.

**Hecho en otras conversaciones (fuera de este repo de código):** ícono real definido, landing page concluida, varios puntos de SEO.

**Fase 4 — Avance al 2026-06-05 (sesión 21):**
✅ **Workspaces / espacios conmutables** (`workspaces.rs` + `workspaces.js`), OPT-IN:
  - Toggle en Settings → General; apagado = experiencia normal intacta.
  - Barra entre la ruta y las tabs: [◈ Default] [ws…] [+ Workspace].
  - Cada workspace es un espacio vivo con sus propias tabs/splits; conmutar muestra/oculta.
  - "+ Workspace" crea un espacio nuevo vacío (input inline) y entras a trabajar.
  - Auto-guardado (sin modal): todo lo que haces en un workspace se persiste solo.
  - Arquitectura: `spaceId` por tab + onLayoutChanged/onSpacesChanged; mientras solo exista 'default' es no-op.

**🚀 Features pre-lanzamiento COMPLETAS.** Las 5 mejoras out-of-the-box + workspaces listos.

**Próximo paso — Fase 4 (distribución/lanzamiento):**
1. Firma de código macOS (Apple Developer ID) para distribuir sin Gatekeeper
2. Auto-updater
3. Build de producción final + verificación cross-platform
NOTA: el modelo de cmux (orquestar agentes de IA) se DESCARTA — contradice la identidad anti-IA de Ocote.

## Cómo ayudar al desarrollador
- Es developer en aprendizaje, usa IA como asistente principal
- Tiene cero experiencia previa con Rust
- Prefiere explicaciones con código concreto comentado en Rust
- Si hay múltiples enfoques, explicar trade-offs brevemente
- **Importante:** señalar problemas de diseño ANTES de escribir código
- El código Rust debe tener comentarios explicando qué hace cada parte importante

## Diferenciadores clave
1. Sin IA en runtime — todo offline
2. Command Knowledge Base (CKB) en SQLite local
3. Explorador de archivos integrado con breadcrumb
4. Autocompletado visual con descripción del comando
5. Tooltip educativo (no invasivo, Esc para cerrar)
6. Sugerencias contextuales por heurísticas puras (sin ML)
7. **Sistema de prompt visual** con 5 presets HTML (Decoration API xterm.js)
