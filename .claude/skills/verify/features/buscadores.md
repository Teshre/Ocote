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
- Escribir en la terminal quita los resaltados, pero la barra sigue abierta. `Control+f` regresa a ella con el texto anterior seleccionado y no busca hasta escribir o presionar Enter.
- La barra de `Control+f` ocupa un lugar en la barra de pestañas. Con poco ancho baja y flota sobre la terminal.
- El resultado actual de `Control+f` es un bloque sólido con el acento del tema y los demás, un tinte. Los colores salen de `getSearchColors()` en `themes.js`.
- Si el texto está en la ruta del prompt, el diseño del prompt tapa el resaltado; solo asoma el borde.
- La búsqueda de archivos espera un momento después de escribir.
