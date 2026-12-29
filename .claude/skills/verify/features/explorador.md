# Explorador y vista previa

## Incluye
Lista de archivos, ruta navegable, menú contextual, crear, renombrar y eliminar, vista previa y cinco temas de íconos.

## Cómo llegar
Panel izquierdo. `Control+b` lo oculta y lo muestra.

## Cómo manejarla
```bash
ui click '.explorer-item[data-name="proyecto"]'   # entra a la carpeta
ui run 'cd ..'
ui dblclick '.explorer-item[data-name="notas.md"]'  # vista previa
ui click '#preview-close'
```
Carpetas de prueba: `Café Divergente/menú.md`, `proyecto/` (con `src/main.rs`) y `notas.md`.

Comprueba `explorer`, `cwd` y `breadcrumb` en `snapshot`, y `writes` en `state` al entrar a una carpeta.

## Qué suele confundir
- Prueba siempre `Café Divergente`: los espacios y acentos ya causaron varios errores.
- El explorador puede tardar hasta un segundo en seguir un `cd`. Es un error conocido, con prueba `todo`.
- Los nombres de archivo llegan al shell: revisa las comillas en `writes`.
- El simulador no guarda archivos nuevos en disco. Los permisos y acentos reales se prueban en Rust (`fs_explorer.rs`).
- La vista previa muestra el código de un solo color porque falta cargar su hoja de estilos. Es un error conocido, con prueba `todo`.
