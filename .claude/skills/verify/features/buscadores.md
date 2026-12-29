# Buscadores

Son dos y no comparten código.

## Incluye
Buscar archivos por nombre y buscar texto dentro de la terminal.

## Cómo llegar
`Control+p` para archivos y `Control+f` para texto. Cada uno tiene también un botón de lupa.

## Cómo manejarla
```bash
ui press Control+p
ui type 'main'
ui wait '.fs-result[data-name="main.rs"]'
ui press Enter       # archivo: vista previa; carpeta: cd
ui click '#preview-close'

ui run 'echo aguja'
ui press Control+f
ui type 'aguja'
ui press Enter
ui press Escape
```
Comprueba `open` en `snapshot`: `fileSearch` o `terminalSearch`.

## Qué suele confundir
- `Control+f` abre la barra pero la búsqueda falla: xterm.js exige `allowProposedApi` para resaltar. Es un error conocido, con prueba `todo`, y deja un mensaje en `errors`.
- La búsqueda de archivos espera un momento después de escribir.
