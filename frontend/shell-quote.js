// shell-quote.js — Escribe rutas en la terminal sin que el shell las interprete.
//
// Una carpeta puede llamarse `$(comando)`. Entre comillas dobles el shell lo
// ejecuta; entre comillas simples es solo texto. Todo código que envíe una ruta
// al shell DEBE pasar por aquí.

window.OCOTE_SHELL = (() => {
  // Ni las comillas protegen de estos: la terminal los trata como teclas
  // (Ctrl+C cancela la línea, Enter la ejecuta).
  const CONTROL = /[\x00-\x1f\x7f-\x9f]/;

  /** Ruta entre comillas para el shell del pane, o null si no es seguro escribirla. */
  function quote(path, shell) {
    if (CONTROL.test(path)) return null;
    if (shell === 'pwsh' || shell === 'powershell') {
      // PowerShell también acepta comillas tipográficas como comilla simple.
      return `'${path.replace(/['\u2018-\u201b]/g, '$&$&')}'`;
    }
    // fish interpreta \ dentro de comillas simples y zsh/bash no. Sacar ' y \
    // de las comillas se lee igual en los tres.
    return `'${path.replace(/['\\]/g, "'\\$&'")}'`;
  }

  /** Comando `cd` listo para enviar (con Enter), o null si la ruta no es segura. */
  function cd(shellId, path) {
    const quoted = quote(path, window.TAB_MANAGER?.getTab(shellId)?.shell);
    if (quoted === null) {
      console.warn('[Shell] Ruta con caracteres de control; no se envía al shell');
      return null;
    }
    return `cd ${quoted}\r`;
  }

  return { quote, cd };
})();
