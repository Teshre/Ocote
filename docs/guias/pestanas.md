# Pestañas, paneles, workspaces y avisos

Código: `frontend/tab-manager.js`, `workspaces.js`, `terminal-search.js`, `src-tauri/src/workspaces.rs`.

## Pestañas y paneles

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
- **Atajos**: split usa SOLO `Cmd` (metaKey), nunca `Ctrl` (Ctrl+D = EOF en el shell). Cmd+D (row), Cmd+Shift+D (col), Cmd+Alt+flechas (ciclar), Ctrl/Cmd+W (cerrar pane). Linux/Win usan los botones de la barra de tabs.
- **Bordes de panes** (theme.css): `.pane-split .terminal-pane` → `--border-strong` (caja visible siempre); `.pane-active` → `--accent` 1.5px. Solo aplican dentro de un split (un tab de 1 pane no tiene borde).

**Shell por pestaña (`tab-manager.js`):** `createTab(name, override)` / `createPane(tabId, override)` aceptan un `{id, path}` para abrir con un shell concreto; `resolveNewPaneShell` decide override → default global (`localStorage('ocote_default_shell')`) → login. Cada `paneData` guarda `shell` (id) → `renderTabLabel` pinta `.tab-shell[data-shell=…]` (color por shell en theme.css con `color-mix`). El botón `#tab-new-shell` (`updateNewShellBtn`) muestra el default y abre el menú; `TAB_MANAGER.refreshShellButton` lo sincroniza cuando `shell-config.js` cambia el default.

## Workspaces

- **OPT-IN**: toggle `ocote_workspaces_enabled` en Settings → General. Apagado (default) → no hay barra y todo funciona como tabs normales.
- **Modelo de espacios** (en `tab-manager.js`): cada tab tiene `spaceId`. `activeSpaceId` ('default' o 'ws:<nombre>'). Solo se ven las tabs del espacio activo (`refreshSpaceVisibility`). **Mientras solo exista 'default', es un no-op → comportamiento normal intacto.**
- **API de espacios** (TAB_MANAGER): `switchToSpace(id)`, `openWorkspaceSpace(name, tabsLayout)` (materializa si no está vivo, conmuta si sí), `getActiveSpaceId`, `spaceIsLive`, `setOnSpacesChanged` (barra), `setOnLayoutChanged` (auto-save). `exportLayout()` exporta SOLO el espacio activo.
- **Auto-guardado** (workspaces.js): `onLayoutChanged` (fired en createTab/closeTab/split/closePane/switchToTab) → `scheduleAutosave` (debounce 700ms) → `autosaveActive()` exporta el espacio activo y persiste bajo su nombre. También guarda al conmutar (antes de salir) y en `window blur` (captura cd's). Default NO se persiste (es borrador).
- **Crear**: "+ Workspace" → input inline en la barra → crea espacio vacío vivo (1 tab) y entra. NO hay modal de "elegir pestañas" — todo el espacio se auto-guarda.
- **Persistencia**: `workspaces.rs` guarda/lee `app_data_dir/workspaces.json` como `serde_json::Value` (opaco; el frontend define el esquema). Árbol: `{kind:'leaf',cwd}` | `{kind:'split',dir,ratio,a,b}`.
- **CRÍTICO**: el DOM de panes se MUEVE al re-renderizar (nunca innerHTML) — ver nota de split panes. Al materializar un workspace se setea `activeSpaceId` ANTES de crear las tabs para que se etiqueten en el espacio correcto.

## Notificaciones

- **Dot de tab** (`tab-manager.js → setTabStatus`): aparece en tabs de fondo cuando termina un comando. Verde (éxito) 4s; rojo (error) persiste. Se limpia en `switchTab`. El span `.tab-status` está en cada tab del DOM.
- **Notificación del sistema**: se dispara en `onCommandFinished` de forma **síncrona** (FUERA de rAF — rAF se pausa en background WKWebView). Condición: `app en segundo plano` Y `durationSecs >= threshold`.
- **Detección de foco** (`windowFocused`): 3 capas — `window blur/focus` (DOM), `tauri://blur/focus` (Tauri), `setInterval 300ms document.hasFocus()`. El polling es necesario para AeroSpace que no dispara `blur` cuando cambia el foco entre ventanas del mismo espacio.
- **Plataformas**: macOS dev → `osascript` (sin registro), macOS prod → `tauri::api::notification` (ícono real), Linux → `notify-send`, Windows → `tauri::api::notification`. La detección de dev/prod usa `#[cfg(dev)]` de Tauri.
- **Settings**: `ocote_system_notifications` (bool) + `ocote_notif_threshold` (int, segundos). Toggle HTML propio (no `<input type="checkbox">` nativo estilizado).
- **`Cmd+Option+I`**: abre Web Inspector en dev. Necesario porque el menú contextual personalizado del explorador reemplazó el "Inspect" nativo del browser.

## Buscar texto (Ctrl+F)

- **Buscar texto en terminal (Ctrl+F)** (`terminal-search.js`): usa `SearchAddon` de xterm.js (`frontend/lib/addon-search.js`, bundleado igual que addon-fit). Se carga por instancia en `createTerminalInstance` → expuesto en `{term, fitAddon, searchAddon}`. La barra va dentro de `#tab-bar-wrapper`: las pestañas le ceden espacio y no tapa botones ni texto. No puede ser más alta que la barra de pestañas, porque cambiaría el tamaño de la terminal y el shell redibujaría el prompt. Si la barra de pestañas mide 420px o menos, baja y flota sobre la terminal (`@container tabbar`). Enter/Shift+Enter navega. El SearchAddon repite la última búsqueda con cada texto que llega a la terminal hasta que se llama `clearDecorations()`; por eso escribir en la terminal la termina (`onTerminalInput`). Ctrl+F con la barra abierta selecciona el texto anterior, sin buscar. Botón lupa junto al `+`.
- Ambos atajos se capturan en `capture:true` para interceptar antes que xterm.js. Ambos tienen botón visible (UX principiantes) + tooltip con el atajo (enseña al experto).
