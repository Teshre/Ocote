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

La vista previa es de la pestaña, no de la app: al cambiar de pestaña el panel muestra la de esa pestaña o se oculta. Se cierra al cambiar de carpeta, desde el panel o con `cd`, y al eliminar el archivo o una carpeta que lo contiene.

Formatos: texto y código (UTF-8, UTF-16 y Windows-1252, hasta 10 MB), RTF como texto, imágenes y PDF (hasta 50 MB). Los tipos de imagen están en `IMAGE_TYPES` (`preview.js`); Word (docx) y las hojas de cálculo están en `office-preview.js`, y estas las lee `spreadsheet.rs`: aquí se simulan con el JSON de sus hojas. El PDF lo dibuja `pdf-preview.js` con pdf.js (`lib/pdfjs`, 4.10.38, versión legacy). Hay archivos de ejemplo en `tests/ui/fixtures/`.

Los hooks de zsh, bash, fish y PowerShell se prueban con shells reales en `tests/ui/silent-cd.test.mjs`. Si tocas `src-tauri/resources/shell/`, ejecútalo con los cuatro instalados.

Eliminar: clic derecho y `.ctx-item[data-action="delete"]`. El aviso empieza en Cancelar (`.ocote-confirm-cancel`) y Enter activa el botón marcado; Tab pasa a Eliminar.

## Qué suele confundir
- HEIC y TIFF dependen del sistema: Chromium no los abre, así que aquí siempre sale el aviso.
- Los módulos de pdf.js llevan extensión `.js`: con `.mjs` se sirven con un tipo que el navegador rechaza.
- Prueba siempre `Café Divergente`: los espacios y acentos ya causaron varios errores.
- Los nombres de archivo llegan al shell: revisa las comillas en `writes`.
- El simulador no guarda archivos nuevos en disco. Los permisos y acentos reales se prueban en Rust (`fs_explorer.rs`).
