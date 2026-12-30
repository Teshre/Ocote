# Explorador y vista previa

## Incluye
Lista de archivos, ruta navegable, menú contextual, crear, renombrar y eliminar, vista previa y cinco temas de íconos.

## Cómo llegar
Panel izquierdo. `Control+b` lo oculta y lo muestra.

## Cómo manejarla
```bash
ui click '.explorer-item[data-name="proyecto"]'   # abre la carpeta solo en el panel
ui click '.explorer-cd-btn'                        # lleva la terminal a esa carpeta
ui run 'cd ..'
ui dblclick '.explorer-item[data-name="notas.md"]'  # vista previa
ui click '#preview-close'
```
Carpetas de prueba: `Café Divergente/menú.md`, `proyecto/` (con `src/main.rs`) y `notas.md`.

Navegar en el panel no debe agregar nada a `writes` en `state`. En `snapshot`, `explorer` y `breadcrumb` son la carpeta del panel; `cwd` es la de la terminal. El botón solo se ve cuando son distintas.

## Qué suele confundir
- Prueba siempre `Café Divergente`: los espacios y acentos ya causaron varios errores.
- Los nombres de archivo llegan al shell: revisa las comillas en `writes`.
- El simulador no guarda archivos nuevos en disco. Los permisos y acentos reales se prueban en Rust (`fs_explorer.rs`).
