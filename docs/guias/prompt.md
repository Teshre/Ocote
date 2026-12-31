# Prompt y overlays

Código: `frontend/prompt.js`, `frontend/terminal.js`. Los hooks que emiten las secuencias están en [shells.md](shells.md).

**Arquitectura: ANSI fallback + Overlay HTML propio (sin Decoration API)**

La Decoration API de xterm.js fue descartada: `registerDecoration` corrompe el canvas renderer. En su lugar, Ocote usa su propio overlay system: divs DOM posicionados sobre el canvas sin pasar por xterm.js.

```
zsh precmd → OSC 6731 JSON {cwd, branch, dirty, time, exit}
           → PROMPT = [línea info ANSI (fallback)]\n[❯ ANSI][OSC 133 A]
                                                              ↓
terminal.js → OSC 133 A handler (cursor en fila ❯)
            → infoAbsRow = cursorAbsRow - 1
            → OCOTE_PROMPT.showPromptOverlay(term, meta, infoAbsRow)
                                              ↓
prompt.js → crea <div class="ocote-ol"> sobre .xterm-screen
          → position:absolute, top: viewportRow * rowPx
          → background: termBg() (cubre texto ANSI debajo)
          → innerHTML = _termRenders[preset](meta, tokens)
```

**Por qué OSC 133 A va al FINAL del PROMPT (después de ❯):**
El cursor queda en la fila del ❯. `infoAbsRow = chevronRow - 1` es siempre la fila info sin importar el scroll o el PROMPT_SP de zsh. Si se pusiera al inicio, tendría que predecir dónde terminará el cursor después de procesar `\n❯`.

**Presets** (guardados en `localStorage('ocote_prompt')`):
| Preset | ANSI fallback | Overlay HTML |
|--------|--------------|-------------|
| `minimal` | `path git · hora \n ❯` | ninguno |
| `pill` | `[path bg] ◖ git ◗ · hora \n ❯` | cápsulas glassmorphism |
| `ribbon` | `path_ git · hora \n ❯` | subrayado gradiente |
| `rail` | `│ path · git · hora \n ❯` | riel vertical 3px |
| `block` | `┌─ path · git · hora \n ❯` | header de card con borde accent |
| `passthrough` | prompt nativo | ninguno |

**Overlay management (`prompt.js`) — anclado a MARKERS de xterm (v1.0.1):**
Los overlays se anclan a `IMarker`s de xterm (`registerMarker`), NO a números de fila absolutos.
El marker sigue a su línea ante trim (recorte de scrollback) y reflow (re-envuelto por ancho) y
xterm lo descarta solo cuando su línea se recorta — así los overlays no se desincronizan.
`terminal.js::_makeMarker(term, offset, fallbackAbsRow)` los crea con fallback a un pseudo-marker.
- `showPromptOverlay(term, meta, infoMarker)` — header; keyea el map por el marker.
- `extendCommandBlock(term, infoMarker, chevMarker, endMarker, exitCode)` — body block/rail.
- `updateOverlayPositions(term)` — reposiciona headers/bodies y limpia los markers descartados.
- `setAltScreen(term, active)` — oculta/muestra los overlays al entrar/salir del buffer alterno.
- `clearOverlays(term)` — limpia headers y bodies (respawn, cerrar tab, clear); dispone markers.
- `refresh()` — re-renderiza headers al cambiar tema; descarta bodies (dispone sus markers).

**Posición = `marker.line - viewportY` (CRÍTICO):** usar `viewportY` (posición viva del scroll,
`= buffer.ydisp`), NO `baseY` (constante estando abajo). `marker.line` y `viewportY` bajan lo
mismo en trim → `vRow` invariante. Reposicionar EN el ciclo de render de xterm: `term.onScroll` +
`term.onRender` (como la DecorationService nativa), NO en un rAF propio — el rAF deja los overlays
un frame por detrás del canvas → arrastre visible ("doble prompt"). Bug histórico: usar `baseY` los
dejaba pegados a la pantalla al scrollear.

**Timing crítico de OSC 133 A y D:**
Los markers DEBEN crearse síncronamente dentro del OSC handler, NO en un requestAnimationFrame: cuando
corre el rAF ya se procesó el resto del write(), que puede traer varios comandos completos, y el cursor
está en el último `❯`. En 133 A: `registerMarker(-1)` = info, `registerMarker(0)` = ❯. En 133 D:
`registerMarker(0)` = fin del output. Solo el dibujo del DOM va en el rAF.

**`_termRenders` (compactos, ajustados a 1 fila ~17px) vs `renders` (tamaño normal para settings picker)**

`previewHtml(presetId, meta, tokens)` devuelve el HTML para el selector de Settings.

**Colores del prompt:**
Los renders NO hardcodean colores. Todos usan `OCOTE_THEMES.getCurrentTokens()` que devuelve `{accent, green, blue, comment, warning, fg}` del tema activo. La FORMA identifica a Ocote; el COLOR hereda del tema.

**Terminal y ayuda al escribir:**
- Tooltip funciona con argumentos gracias a `currentCommandLine` separado de `currentInput`.
- Popup de autocompletado se posiciona debajo del cursor usando `cursorY` y `lineHeight`.
- El autocompletado no aparece si hay un comando en primer plano (OSC 133) o si está activo el buffer alterno.
- El autocompletado borra lo escrito con `` (no ``). No lo cambies sin probar con powerlevel10k.

**Pegar (`guardPaste` en `terminal.js`):**
- zsh, fish y bash 5.1+ activan el modo 2004 y reciben lo pegado como un bloque: no hay aviso. PowerShell, el bash 3.2 de macOS y programas como `cat` no lo activan: se avisa si el texto trae saltos de línea.
- En Windows, Ctrl+V llega al shell como `^V` solo en el prompt de PowerShell: PSReadLine pega el portapapeles en un bloque. En lo demás pega el navegador y pasa por `guardPaste`. En Linux Ctrl+V es del shell; se pega con Ctrl+Shift+V.
- Se quitan los caracteres de control antes de pegar. `ESC[201~` o Ctrl+C dentro del texto terminan el bloque y el resto se ejecutaría.
- Todo lo que pegue texto del usuario debe pasar por ahí, no por `write_to_shell`.
