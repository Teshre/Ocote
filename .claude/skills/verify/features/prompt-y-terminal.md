# Prompt, terminal y autocompletado

## Incluye
Seis estilos de prompt (`pill`, `block`, `minimal`, `ribbon`, `rail`, `passthrough`), salida de comandos, sugerencias y tarjeta educativa.

## Cómo llegar
La terminal ocupa el centro. El estilo se cambia en Configuración, Apariencia.

## Cómo manejarla
```bash
ui run 'echo hola'
ui run 'false'       # termina con error
ui run 'lines 60'    # suficiente texto para hacer scroll
ui run 'tui'         # app de pantalla completa simulada
ui press q           # sale de ella
ui type 'gr'         # abre sugerencias
ui press Enter
```
Comprueba `prompts` (lo dibujado encima) contra `terminal` (el texto de xterm). En la captura, cada prompt debe quedar sobre su línea.

## Qué suele confundir
- El prompt visible es HTML sobre la terminal. Un desfase aparece al hacer scroll, cambiar el ancho o cambiar la fuente.
- Varios comandos pueden terminar antes de que se pinte la pantalla (al pegar varias líneas). Cada prompt debe conservar su diseño; `ui run` espera entre comandos y no lo reproduce, la prueba automática sí.
- `minimal` y `passthrough` no dibujan nada encima: `prompts` vacío es correcto.
- En pantalla completa no debe haber prompts ni sugerencias.
- El shell simulado solo entiende `cd`, `ls`, `echo`, `false`, `clear`, `lines` y `tui`.
- El shell simulado no activa el pegado en bloque: pegar varias líneas siempre muestra el aviso. `paste.test.mjs` lo prueba con shells reales.
