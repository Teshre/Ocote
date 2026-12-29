---
name: verify
description: Abre, usa y captura la interfaz de Ocote sin compilar Tauri. Úsala al cambiar algo en frontend/, al reproducir un error visual y antes de decir que un cambio funciona.
---

# Verificar Ocote

`tests/ui/cli.mjs` abre el `frontend/` real en Chromium con un backend simulado. Ejecuta todo desde la raíz del repositorio. Cada comando responde en JSON con `ok`.

## Preparar

```bash
node tests/ui/cli.mjs doctor
```

Si `ok` es `false`, ejecuta lo que diga `fix` y repite.

## Abrir

```bash
node tests/ui/cli.mjs open
```

La app carga los archivos al abrir. Después de editar `frontend/`, usa `close` y luego `open`.

## Usar

1. Busca la función en [features/README.md](features/README.md) y lee solo su archivo.
2. Llega a ella como lo haría una persona: `click`, `press`, `type`, `run`. `node tests/ui/cli.mjs help` muestra todos.
3. Prueba el cambio y también el caso cercano que podría romperse.

Para un error, reprodúcelo antes de tocar el código. Repite los mismos pasos después.

## Comprobar

```bash
node tests/ui/cli.mjs screenshot /tmp/ocote.png
node tests/ui/cli.mjs state
```

Abre la captura y mírala. En `state`:

- `errors`: errores de JavaScript. Debe estar vacío.
- `rejected`: rutas que el backend real habría rechazado. Debe estar vacío.
- `unknown`: comandos de Tauri sin simular. Agrégalos a `tests/ui/mock-backend.js` con la misma forma que devuelve Rust.
- `writes`: el texto exacto enviado al shell.

Después corre las pruebas:

```bash
cd tests/ui && npm test
```

Si corregiste un error, agrega una prueba que falle sin tu cambio. Las pruebas con `todo` describen errores conocidos: al arreglar uno, quita su `todo`.

## Cerrar

```bash
node tests/ui/cli.mjs close
```

## Lo que esto no prueba

El shell, los archivos y la ventana son simulados, y el navegador es Chromium. Cuando el cambio toque algo de esta lista, dilo y pide a la persona que lo pruebe en `pnpm tauri dev`:

- Shell real: zsh, bash, fish, PowerShell, fzf, zoxide y los archivos de `src-tauri/resources/shell/`.
- Diferencias de WKWebView (macOS), WebView2 (Windows) y WebKitGTK (Linux).
- Atajos que intercepta el sistema, notificaciones, ícono del dock y foco de la ventana.
- Instalador, firma y actualización automática.

El código de Rust se prueba con `cargo test` en `src-tauri/`. La revisión automática de cada pull request lo ejecuta.

## Informar

Di qué hiciste, qué viste, dónde está la captura y qué falta probar en la app real.

## Mantener

Si un selector o un paso ya no coincide con la app, corrige el archivo de `features/` en el mismo cambio.
