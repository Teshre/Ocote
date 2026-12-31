// terminal-search.js — Búsqueda de texto dentro del output del terminal (Ctrl+F)
//
// Usa el SearchAddon oficial de xterm.js para resaltar coincidencias directamente
// en el canvas del terminal. No interfiere con el PTY ni con el scrollback.
//
// Atajos:
//   Ctrl+F        → abrir la barra, o volver a ella con el texto seleccionado
//   Enter         → siguiente coincidencia
//   Shift+Enter   → coincidencia anterior
//   Esc           → cerrar barra y devolver foco al terminal

(function () {
  'use strict';

  // ── Elementos DOM ─────────────────────────────────────────────────────────
  const bar     = document.getElementById('terminal-search-bar');
  const input   = document.getElementById('tsb-input');
  const countEl = document.getElementById('tsb-count');
  const btnPrev = document.getElementById('tsb-prev');
  const btnNext = document.getElementById('tsb-next');
  const btnClose= document.getElementById('tsb-close');

  if (!bar || !input) return; // guard: HTML no cargado aún

  // ── Opciones de búsqueda para el SearchAddon ───────────────────────────────
  // Se arman en cada búsqueda porque los colores dependen del tema activo.
  function searchOpts() {
    const c = window.OCOTE_THEMES.getSearchColors();
    return {
      caseSensitive: false,
      wholeWord:     false,
      regex:         false,
      incremental:   true,   // resaltar mientras se escribe
      decorations: {
        matchBackground:               c.matchBg,
        matchBorder:                   c.matchBorder,
        matchOverviewRuler:            c.matchBorder,
        activeMatchBackground:         c.activeBg,
        activeMatchBorder:             c.activeBorder,
        activeMatchColorOverviewRuler: c.activeBg,
      },
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  // Obtiene el searchAddon del tab activo
  function getSearchAddon() {
    const tab = window.TAB_MANAGER?.getTab(window.ocoteActiveShellId);
    return tab?.searchAddon ?? null;
  }

  // Quita los resaltados de todos los panes: se pudo buscar en varios sin cerrar la barra.
  let marked = false;   // hay una búsqueda resaltada

  function clearAll() {
    marked = false;
    window.TAB_MANAGER?.getAllTabs().forEach(([, pane]) => pane.searchAddon?.clearDecorations());
  }

  // ── Abrir / cerrar ─────────────────────────────────────────────────────────

  // Botón visual en la barra de tabs — se resalta cuando la barra está abierta
  const toggleBtn = document.getElementById('terminal-search-btn');

  function open() {
    bar.classList.remove('hidden');
    toggleBtn?.classList.add('active');
    // El texto anterior queda seleccionado: escribir lo reemplaza y Enter lo repite.
    // No se busca hasta entonces, para no resaltar algo que ya no se está buscando.
    input.focus();
    input.select();
  }

  function close() {
    bar.classList.add('hidden');
    toggleBtn?.classList.remove('active');
    countEl.textContent = '';

    clearAll();
    const sa = getSearchAddon();
    if (sa) {
      // findNext con string vacío limpia highlights en algunas versiones
      try { sa.findNext('', searchOpts()); } catch (_) {}
    }

    // Devolver foco al terminal activo
    const tab = window.TAB_MANAGER?.getTab(window.ocoteActiveShellId);
    if (tab?.term) tab.term.focus();
  }

  function isOpen() {
    return !bar.classList.contains('hidden');
  }

  // Las pestañas ceden espacio a la barra, y más cuando aparece "0 resultados":
  // que la pestaña activa siga a la vista.
  new ResizeObserver(() => {
    if (!isOpen()) return;
    document.querySelector('.terminal-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }).observe(document.getElementById('tab-bar'));

  // Al volver a escribir en la terminal, la búsqueda terminó. Sin esto el SearchAddon
  // la repite con cada texto nuevo y resalta el comando que se está escribiendo.
  function onTerminalInput(e) {
    if (!isOpen() || !marked && !countEl.textContent) return;
    if (e.type === 'keydown') {
      if (['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'].includes(e.key)) return;
      // Atajos de la app, copiar y desplazarse no son escribir.
      if (e.metaKey || (e.ctrlKey && (e.shiftKey || ['c', 'f'].includes(e.key.toLowerCase())))) return;
      if (e.shiftKey && ['PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) return;
    }
    clearTimeout(searchTimer);
    countEl.textContent = '';
    clearAll();
  }
  const terminals = document.getElementById('terminal-container');
  terminals.addEventListener('keydown', onTerminalInput, true);
  terminals.addEventListener('paste', onTerminalInput, true);

  // ── Búsqueda ───────────────────────────────────────────────────────────────

  let searchTimer = null;

  function onInput() {
    clearTimeout(searchTimer);
    const q = input.value;
    if (!q) { countEl.textContent = ''; clearAll(); return; }
    // Pequeño debounce mientras se escribe rápido
    searchTimer = setTimeout(() => findNext(true), 80);
  }

  // forward = true → siguiente, false → anterior
  function findNext(incrementalOrForward = true) {
    const q  = input.value.trim();
    const sa = getSearchAddon();
    if (!sa || !q) { countEl.textContent = ''; return; }

    const found = sa.findNext(q, searchOpts());
    marked = found;
    updateCount(found);
  }

  function findPrev() {
    const q  = input.value.trim();
    const sa = getSearchAddon();
    if (!sa || !q) { countEl.textContent = ''; return; }

    const found = sa.findPrevious(q, searchOpts());
    marked = found;
    updateCount(found);
  }

  function updateCount(found) {
    // El SearchAddon no expone el número total de coincidencias en la v0.16,
    // así que solo mostramos si encontró o no.
    countEl.textContent = found ? '' : '0 resultados';
    countEl.style.color = found
      ? 'var(--text-dim)'
      : 'var(--syntax-red, #E8635A)';
  }

  // ── Listeners del input ────────────────────────────────────────────────────

  input.addEventListener('input', onInput);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        findPrev();
      } else {
        findNext();
      }
    }
  });

  // Prevenir que las teclas del input lleguen al terminal
  input.addEventListener('keydown', (e) => e.stopPropagation());

  // ── Botones ────────────────────────────────────────────────────────────────

  btnPrev?.addEventListener('click', findPrev);
  btnNext?.addEventListener('click', () => findNext());
  btnClose?.addEventListener('click', close);

  // ── Botón visual en la barra de tabs (toggle) ─────────────────────────────
  toggleBtn?.addEventListener('click', () => {
    isOpen() ? close() : open();
  });

  // ── Atajo global: Ctrl+F ──────────────────────────────────────────────────
  // capture: true — se intercepta antes de que xterm.js procese la tecla.
  // Ctrl+F en readline = "avanzar un carácter" (como →), tradeoff aceptable
  // para una feature estándar en todos los entornos modernos.

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'f' && !e.shiftKey && !e.altKey) {
      // No capturar si el foco está en el input del file-searcher (Ctrl+P)
      if (document.activeElement?.id === 'fs-input') return;

      e.preventDefault();
      e.stopPropagation();
      open();
    }
  }, true); // capture phase

  // Al cambiar de tema, los resultados ya pintados conservan los colores anteriores.
  function refresh() {
    if (!isOpen() || !marked) return;
    getSearchAddon()?.clearDecorations();
    findNext();
  }

  // ── API pública ────────────────────────────────────────────────────────────
  window.terminalSearchOpen  = open;
  window.terminalSearchClose = close;
  window.terminalSearchRefresh = refresh;

})();
