# Empaquetado y versiones

**Bundling de binarios por plataforma (Tauri v1):**
Los binarios viven en `resources/bin/<plataforma>/`. El bundle NO los lista en `tauri.conf.json` (base); cada build los toma de `tauri.macos.conf.json` / `tauri.linux.conf.json` / `tauri.windows.conf.json`, que Tauri auto-mergea según el OS. GOTCHA: el merge REEMPLAZA arrays (no concatena), así que cada config de plataforma repite la lista COMPLETA de recursos (hooks, plugins, íconos) + solo sus binarios. Si agregas un recurso común nuevo, hay que añadirlo a los 3 configs de plataforma (o el base si no es por-plataforma). macOS incluye darwin-arm64 + darwin-x64 (para builds universales).

**Publicar una versión:** los pasos están al inicio de `.github/workflows/release.yml`. La versión va en `Cargo.toml`, `Cargo.lock` y `tauri.conf.json` (en `src-tauri/`), y los cambios en `CHANGELOG.md`. Al publicar el release, `homebrew.yml` actualiza Homebrew. En el repositorio `ocote-landing` se cambia a mano: `VERSION` en `app.js` y `softwareVersion` en `index.html`.

**Antes de publicar:** revisa en [shells.md](shells.md) por qué nada puede escribir dentro del `.app` firmado.
