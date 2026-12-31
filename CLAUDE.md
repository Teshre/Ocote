# Ocote — Contexto del proyecto para Claude

Terminal de escritorio hecha con Rust y Tauri v1. Quiere ser la más accesible, desde principiantes hasta desarrolladores, con América Latina y el español primero.

**Identidad:** sin IA en la app, determinista y sin conexión. Toda la ayuda es local. No propongas funciones que orquesten agentes de IA.

**Stack:** Rust (`portable-pty`, `rusqlite`, `serde`), HTML/CSS/JS sin frameworks, xterm.js, SQLite local. macOS, Windows y Linux.

## Cómo ayudar

- Quien desarrolla está aprendiendo, usa IA como asistente principal y no tenía experiencia previa con Rust.
- Señala los problemas de diseño **antes** de escribir código. Si hay varios enfoques, explica brevemente qué se gana y qué se pierde.
- Comenta en español las partes importantes del código Rust.

## Comandos

```bash
pnpm tauri dev                    # abrir la app; reiníciala para ver cambios de frontend/
node tests/ui/cli.mjs open        # interfaz simulada, sin compilar (skill `verify`)
cd tests/ui && npm test           # pruebas de interfaz y reglas
cd src-tauri && cargo test        # pruebas de Rust
```

Antes de decir que un cambio de interfaz funciona, usa la skill `verify`. Si corriges un error, agrega una prueba que falle sin el cambio.

## Qué leer antes de tocar cada parte

Lee solo la guía de lo que vas a cambiar.

| Si tocas | Lee |
|---|---|
| `prompt.js`, `terminal.js`, `autocomplete.js`, `tooltip.js` | [docs/guias/prompt.md](docs/guias/prompt.md) |
| `pty.rs`, `src-tauri/resources/shell/` | [docs/guias/shells.md](docs/guias/shells.md) |
| `explorer.js`, `preview.js`, `resizer.js`, `searcher.js`, `fs_explorer.rs` | [docs/guias/explorador.md](docs/guias/explorador.md) |
| Rutas, permisos, CSP o texto que viene del shell o de archivos | [docs/guias/seguridad.md](docs/guias/seguridad.md) |
| `tab-manager.js`, `workspaces.js`, `workspaces.rs`, `terminal-search.js`, notificaciones | [docs/guias/pestanas.md](docs/guias/pestanas.md) |
| `themes.js`, `icons.js`, `settings.js`, `ui-i18n.js`, `onboarding.js`, `shortcuts.js`, ícono de la app | [docs/guias/apariencia.md](docs/guias/apariencia.md) |
| `aliases.*`, `shell_config.rs`, `shell-config.js` | [docs/guias/config-de-shell.md](docs/guias/config-de-shell.md) |
| `stats.*` | [docs/guias/estadisticas.md](docs/guias/estadisticas.md) |
| `ckb.rs`, `ckb/commands.json` | [docs/guias/ckb.md](docs/guias/ckb.md) |
| `tauri*.conf.json`, binarios incluidos, publicar una versión | [docs/guias/empaquetado.md](docs/guias/empaquetado.md) |

`main.rs` registra los comandos de Tauri y `context.rs` detecta git, node, rust, etc.

## Reglas que no se rompen

**Seguridad**
- Lo que viene del shell o del disco no es confiable: escápalo antes de ponerlo en HTML.
- Las rutas van al shell con `OCOTE_SHELL.cd()` o `quote()` (`shell-quote.js`). Nunca armes `cd "${ruta}"`: `$(...)` se ejecuta.
- Todo comando de archivos en Rust valida la ruta contra el shell activo o la carpeta del panel.

**Shells**
- Todo cambio debe funcionar en zsh, bash, fish y PowerShell.
- Nunca modifiques la configuración del usuario (`.zshrc`, `config.fish`, etc.). Ocote genera sus propios archivos.
- Nada puede escribir dentro del `.app`: rompe la firma y la actualización automática.
- `OSC 133 A` va al final del prompt, y en zsh los escapes van dentro de `%{ %}` (en bash, `\[ \]`).
- Fija `LC_ALL` en todo `Command::new` cuya salida traiga rutas. Abierta desde Finder, la app corre con locale C y los acentos se corrompen.

**Interfaz**
- Orden de scripts en `index.html`: `themes.js`, `prompt.js`, `shell-quote.js`, `terminal.js`, `tab-manager.js`.
- Los overlays del prompt se anclan a markers de xterm creados dentro del handler OSC, no en un `requestAnimationFrame`. No uses la Decoration API: corrompe el canvas.
- Los paneles de terminal se mueven en el DOM. Nunca los reconstruyas con `innerHTML`: destruye la terminal.
- `window.confirm()` no funciona en macOS: usa `ocoteConfirm()`.
- Los atajos de paneles usan `Cmd`, nunca `Ctrl`: `Ctrl+D` cierra el shell.
- Todo texto visible va en los 5 idiomas (`ui-i18n.js`). Todo atajo nuevo va también en `GROUPS` de `shortcuts.js`.
- Los colores salen del tema activo. Solo hay 8 temas, todos propios.

## Dónde va cada cosa

- **Qué cambió:** `CHANGELOG.md`. **Cómo se llegó ahí:** `docs/devlog.md`.
- **Cómo funciona una parte y sus trampas:** su guía en `docs/guias/`. Corrígela en el mismo cambio que la deja vieja.
- **Aquí** solo lo que hace falta en casi cualquier tarea. Sin historial, versiones ni listas de funciones. Una prueba limita este archivo a 120 líneas.
