# Estadísticas

Panel con el uso de la terminal. Todo sale de la máquina.

## Incluye
Programas y comandos más usados, actividad por hora, días activos, tasa de éxito y comando más lento.

## Cómo llegar
Botón de gráfica en la barra superior (`#stats-btn`). Escape cierra.

## Cómo manejarla
```bash
ui click '#stats-btn'
ui wait '.hour-chart'
ui screenshot /tmp/estadisticas.png
ui press Escape
```
Comprueba `open` en `snapshot`: `stats`. Los datos simulados están en `state.stats` de `tests/ui/mock-backend.js`.

## Qué suele confundir
- Hay dos fuentes. La tasa de éxito y el comando más lento salen solo de lo que Ocote registra; la hora y los días también usan el historial que tenga fechas.
- Un comando ejecutado en Ocote suele estar en ambas fuentes y se cuenta una vez. Esa regla está en `activity()` de `stats.rs` y se prueba con `cargo test stats`.
- Las fechas solo existen si el shell las guarda: `EXTENDED_HISTORY` en zsh, `HISTTIMEFORMAT` en bash y siempre en fish. PowerShell no las guarda.
