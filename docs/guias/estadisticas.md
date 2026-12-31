# Estadísticas

Código: `src-tauri/src/stats.rs`, `frontend/stats.js`.

- **Dos fuentes, 100% offline:**
  1. **Historial del shell** (`read_shell_history` → `parse_history`): lee `~/.zsh_history` / `.bash_history` / fish / PSReadLine según `$SHELL`. Da top programas, top comandos, total, únicos. Disponible desde el primer uso.
  2. **Log propio** (SQLite en `app_data_dir/stats.db`): cada comando ejecutado en Ocote se registra vía `log_command` (llamado desde el handler OSC 133 D de terminal.js). Da hora pico, % éxito/error, comando más lento, días activos. Crece con el uso.
- **CRÍTICO — leer historial con `from_utf8_lossy`, NO `read_to_string`**: los `.zsh_history` tienen bytes no-UTF8 (metafication 0x83, acentos); `read_to_string` falla entero con un byte inválido → 0 comandos. Leer bytes + lossy lo resuelve.
- **CRÍTICO — unir comandos multilínea**: zsh/bash guardan código pegado (heredocs, scripts) con continuación `\` al final de línea. Sin unirlos, las stats se contaminan con `\`, `import json\`, `def main():\`. `parse_history` acumula en buffer hasta una línea que no termine en `\`.
- **Captura del comando** (`terminal.js`): `pendingCommand: Map<shellId, texto>` se setea en `updateCurrentInput` al Enter; se consume en OSC 133 D para emparejar comando + exitCode + duración. El log es shell-agnóstico (funciona con los 4 shells).
- **Duración**: desde OSC 133 B (lo emiten los hooks de zsh, fish y bash 4.4+; en PowerShell y bash 3.2, desde el Enter). NUNCA desde 133 A: el prompt puede llevar días abierto. En `command_log`, `timed = 0` marca filas viejas cuya duración no sirve.
- **Fechas inventadas**: `reliable_dates()` descarta las que zsh repite en todo un historial que no tenía fechas.
- **`StatsState`** se inicializa en el `.setup()` hook de main.rs (necesita `app_data_dir`). Fallback a temp_dir si no se resuelve; no tumba la app si falla.
- Botón gráfico en la barra superior (junto a ⚙️) → `window.openStats()`. Modal data-driven (HTML generado en `stats.js`).
