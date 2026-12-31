# Explorador y vista previa

## Incluye
Lista de archivos, ruta navegable, menú contextual, crear, renombrar y eliminar, vista previa y cinco temas de íconos.

## Cómo llegar
Panel izquierdo. `Control+b` lo oculta y lo muestra.

## Cómo manejarla
```bash
ui click '.explorer-item[data-name="proyecto"]'   # abre la carpeta y lleva la terminal ahí
ui run 'cd ..'
ui click '.explorer-item[data-name="notas.md"]'      # vista previa
ui click '#preview-close'
```
Carpetas de prueba: `Café Divergente/menú.md`, `proyecto/` (con `src/main.rs` e `informes/`, que tiene nombres largos) y `notas.md`.

Abrir una carpeta la agrega a `silentCds` en `state`, nunca a `writes`, y no deja líneas nuevas en `terminal`. En `snapshot`, `explorer` y `breadcrumb` son la carpeta del panel; `cwd` es la de la terminal. Si hay un programa corriendo (`ui run tui`) la terminal no se mueve y el botón `.explorer-cd-btn` aparece al terminar.

La vista previa es de la pestaña, no de la app: al cambiar de pestaña el panel muestra la de esa pestaña o se oculta.

Los hooks de zsh, bash, fish y PowerShell se prueban con shells reales en `tests/ui/silent-cd.test.mjs`. Si tocas `src-tauri/resources/shell/`, ejecútalo con los cuatro instalados.

## Qué suele confundir
- Prueba siempre `Café Divergente`: los espacios y acentos ya causaron varios errores.
- Los nombres de archivo llegan al shell: revisa las comillas en `writes`.
- El simulador no guarda archivos nuevos en disco. Los permisos y acentos reales se prueban en Rust (`fs_explorer.rs`).
