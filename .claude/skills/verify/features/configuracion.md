# Configuración y bienvenida

## Incluye
Secciones General, Apariencia, Shell y Aliases; idioma; ocho temas; estilos de prompt; bienvenida del primer uso.

## Cómo llegar
Botón `#settings-btn` arriba a la derecha. La bienvenida se abre con `ui open --onboarding`.

## Cómo manejarla
```bash
ui click '#settings-btn'
ui click '.settings-tab-btn[data-tab="appearance"]'   # general | appearance | shell | aliases
ui click '#theme-grid > * >> nth=3'
ui screenshot /tmp/tema.png
ui press Escape
```
Mira la terminal, el explorador y el prompt después de cambiar el tema: los tres deben usarlo.

## Qué suele confundir
- Todo texto nuevo va en los cinco idiomas de `ui-i18n.js`. Una prueba lo exige.
- Shell y Aliases aplican solo en pestañas nuevas.
- Aquí nada de Shell o Aliases llega a un shell real. Lo que genera Rust se prueba con `cargo test shell_config`.
