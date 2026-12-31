# Base de comandos (CKB)

Código: `src-tauri/src/ckb.rs`, `ckb/commands.json`. Cómo agregar comandos: [ckb-guide.md](../ckb-guide.md).

- `get_command_info(name, lang)` → `Option<CommandResponse>` — `null` si no está en CKB.
- `get_suggestions(prefix, lang)` → `Vec<CommandResponse>` — description resuelta en el idioma pedido.
- `lang_column(lang)` en `ckb.rs` es whitelist explícita: nunca interpola user input en SQL.
