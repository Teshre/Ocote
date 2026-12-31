# Temas, íconos, textos y bienvenida

Código: `frontend/themes.js`, `icons.js`, `settings.js`, `ui-i18n.js`, `onboarding.js`, `shortcuts.js`, `theme.css`.

## Temas

- **8 temas oficiales de Ocote** (ids: `ocote`, `brasa`, `bosque`, `noche`, `papel`, `tinta`, `mezcal`, `cacao`). Default = `ocote`. Solo los nuestros — los temas ajenos (Dracula/Nord/etc.) se eliminaron por identidad de marca.
- **Generación programática**: `themes.js` define `OCOTE_THEME_DATA` (espejo de github.com/Teshre/ocote-themes — `bg, fg, cursor, comment, selection, ansi[16]` base16). `buildTheme()` deriva `xterm`, `css` y `tokens` de cada paleta. **Para agregar/quitar un tema: editar SOLO `OCOTE_THEME_DATA`.** No hay que mantener xterm/css/tokens a mano.
- Mapeo base16 → tokens: `accent=cursor`, `green=ansi[2]`, `blue=ansi[4]`, `warning=ansi[3]`, `comment`, `fg`. La regla `tokens.accent === --accent` se cumple automáticamente (ambos = `cursor`).
- `getCurrentTokens()` → tokens del tema activo. `getThemeList()` → datos para el picker (incluye `ansi`, `bg`, etc. para el mini-preview). `applyTheme()` llama `OCOTE_PROMPT.refresh()`.
- **Migración** (`settings.js` `migrateThemeId`): IDs viejos guardados en localStorage (`dark`→`ocote`, `light`→`papel`, ajenos→`ocote`) para que usuarios existentes no queden con tema roto.
- **Selector con mini-preview** (`settings.js` `themeCard`): card con mini-terminal coloreado por la paleta ANSI del tema (porteado de `ocote-themes/gallery.js`).
- `themes.js` **debe cargarse PRIMERO** (antes de `prompt.js`, `terminal.js`, `tab-manager.js`).
- **Repo de temas**: `../ocote-themes` (git, github.com/Teshre/ocote-themes) tiene los temas standalone base16 + exports para 6 terminales. Si se actualizan paletas ahí, hay que reflejar `OCOTE_THEME_DATA` en `themes.js`.

## Íconos del explorador

- `frontend/icons.js`: SVGs Tabler Icons (MIT) + lógica para 5 temas.
- **5 temas**: `outline`(seti), `badge`, `ember`, `brand`, `symbols`.
- `window.ICON_SET` expone: `getIconForFile`, `getIconForFolder` (flujo seti), `getThemedIconHtml`, `getThemedFolderHtml` (brand/ember/symbols), `getIconHtmlForTheme`, `getFolderHtmlForTheme` (unificados — usados por settings preview).
- La etiqueta de tipo (`PY`, `XLSX`) mide 28×18 con letra de 10 px o más; `ui.test.mjs` lo comprueba. No la reduzcas para ganar espacio.
- `getEmberColor(ext)` lee `getComputedStyle(documentElement)` en runtime → los colores Ember cambian automáticamente al cambiar el tema de color.
- `getIconTheme()` en `explorer.js` lee `localStorage('ocote_icon_theme')`.
- `applyIconTheme()` en `settings.js` guarda en LS y llama `_explorerRefresh()` + `renderIconPreview()`.
- **REGLA**: variables CSS de Ember usan los nombres reales de `theme.css`: `--syntax-yellow`, `--syntax-blue`, `--syntax-teal`, `--syntax-green`, `--syntax-red`, `--accent`, `--text-secondary`. No usar `--color-*` (no existen).

## Ícono de la app

**Ícono del dock en macOS (`set_app_icon` en main.rs):**
`window.set_icon()` de Tauri v1 NO afecta el dock en macOS (no hay íconos por-ventana). Hay rama nativa vía objc: `[[NSApplication sharedApplication] setApplicationIconImage:]` (crates `cocoa`/`objc`, target-specific en Cargo.toml). Dura solo la sesión; el frontend re-aplica la preferencia al arrancar. Win/Linux usan `set_icon` con `Icon::Raw`.

**Encuadre de íconos por OS (README-ICONOS-OS.md en Ocote design):**
macOS espera el arte a 824×824 centrado en 1024 (margen 100px) o el ícono se ve más grande que las apps nativas. Los masters con margen están en `Ocote design/export/icons/macos/ocote-macos-1024{,-dark}.png`. Para regenerar el bundle: `pnpm tauri icon <master-light>` (light = default de la app desde la 0.5.8). Los íconos del runtime swap (`resources/icons/icon-{light,dark}.png/.icns`) y el preview (`frontend/icons/`) también usan los masters con margen. Light/dark son gemelos geométricos a propósito (la diferencia de tamaño percibida es irradiación óptica, NO se corrige).

## Textos

**i18n (`ui-i18n.js`):** claves `settings.shell.*` y `settings.aliases.*` en los 5 idiomas. HTML con `data-i18n`/`data-i18n-attr`; JS dinámico usa `window.I18N.get(key)` (helper `t()` en shell-config.js/aliases.js), con placeholders `{name}`/`{fam}` vía `.replace()`. `I18N.apply()` corre al inicio (settings.js) y al cambiar idioma.

## Atajos y bienvenida

- **`shortcuts.js`**: modal 100% estático (sin Rust) con todos los atajos en `GROUPS`. Plataforma-aware: `isMac` → `⌘⌥⇧⌃`, otros → `Ctrl/Alt/Shift`. Botón ⌨ `#shortcuts-btn` en la barra superior → `window.openShortcuts()`. **Si agregas/cambias un atajo en el código, actualiza también `GROUPS` aquí.**
- **Onboarding** (`onboarding.js` + HTML en index.html): 6 features (explorador, autocompletado, tooltip, paneles, búsqueda, offline). Theme-aware (usa variables CSS; `settings.js applyAll()` aplica el tema antes del show a 600ms). Logo usa `icons/icon-dark.png`/`icon-light.png` según `localStorage('ocote_app_icon')`. i18n en los 5 idiomas (claves `onboarding.feature.*`). Se ve con Ctrl+Shift+? o en primer uso.

## Ideas sin empezar

**Importar temas propios.** Permitir que usuarios importen temas externos (Dracula, etc.) vía base16/JSON, guardados en localStorage como `custom`. Decidido como feature futura — por ahora solo los 8 oficiales para mantener identidad de marca.

**Transparencia de la terminal.** Slider de opacidad del fondo (Settings → Apariencia), default 100% opaco → cero cambio para quien no lo quiera. **Insight clave:** la identidad de los temas Ocote vive en el FOREGROUND (accent, prompt, texto); la transparencia solo toca el fondo, así que se preserva el look del tema. **Enfoque:** `transparent: true` + `macOSPrivateApi: true` en tauri.conf.json; `allowTransparency: true` en xterm + `theme.background = rgba(bg, α)`; body/webview con fondo alpha. **Gotcha:** los overlays de prompt (`prompt.js`) tapan el ANSI de respaldo con fondo OPACO (`termBg()`) — con transparencia hay que (a) darles alpha alto (línea de prompt algo menos transparente, se ve intencional) o (b) apagar el ANSI de respaldo (más limpio, toca los hooks de shell). **Cross-platform:** macOS-first (WebKitGTK/WebView2 son irregulares → degradar a opaco). Decisión pendiente: transparencia de toda la ventana (incluye explorador) vs solo el área de terminal. Esfuerzo estimado: medio.
