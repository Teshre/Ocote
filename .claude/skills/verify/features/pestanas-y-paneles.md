# Pestañas, paneles y workspaces

## Incluye
Abrir, cambiar y cerrar pestañas; elegir shell por pestaña; dividir paneles; indicador de resultado; workspaces opcionales.

## Cómo llegar
La barra de pestañas está arriba de la terminal.

## Cómo manejarla
```bash
ui press Control+t            # nueva pestaña (o: ui click '#tab-new')
ui click '.tab-name >> nth=0' # cambiar a la primera
ui press Control+w            # cierra el panel activo, o la pestaña si es el único
ui click '#split-row-btn'     # paneles lado a lado (Mac: Meta+d)
ui click '#split-col-btn'     # paneles apilados (Mac: Meta+Shift+d)
ui click '#tab-new-shell'     # menú para elegir shell
```
Workspaces: `ui click '#settings-btn'`, `ui click 'label:has(#toggle-workspaces)'` y `ui press Escape`. La barra aparece en `#workspace-bar`.

Comprueba `tabs`, `panes` y `activeShell` en `snapshot`.

## Qué suele confundir
- `snapshot` describe solo el panel activo en `terminal` y `prompts`.
- `Control+d` no divide: es fin de archivo en el shell.
- Los paneles se mueven en el DOM, no se vuelven a crear. Tras dividir, el texto anterior debe seguir ahí.
