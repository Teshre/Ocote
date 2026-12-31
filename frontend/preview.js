// preview.js — Panel de preview de archivos
// Se abre al hacer clic en un archivo del explorador. Cada pestaña tiene la suya.
// Muestra el contenido con syntax highlighting (highlight.js) para texto,
// o la imagen inline para formatos gráficos.

const IMAGE_EXTS = new Set([
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'svg', 'avif',
]);

const LARGE_FILE_WARN = 512 * 1024; // 512KB — mostrar warning

// Cada pestaña conserva su archivo abierto: tabId → { name, el, scrollTop, scrollLeft }.
// Se guarda el contenido ya cargado y no la ruta: al volver, el shell puede estar
// en otra carpeta y el backend rechazaría leer el archivo de nuevo.
const _previews = new Map();
let _shownTabId = null;   // pestaña cuya vista previa está en el panel

function activeTabId() {
    return window.TAB_MANAGER?.getTab(window.ocoteActiveShellId)?.tabId;
}

function openPreview(filePath, fileName) {
    const tabId = activeTabId();
    if (tabId === undefined) return;

    // Un elemento nuevo por archivo: si el anterior termina de cargar después,
    // escribe en el suyo y no pisa a este.
    const el = document.createElement('div');
    el.className = 'preview-doc';
    el.innerHTML = '<div id="preview-loading">Cargando...</div>';
    _previews.set(tabId, { name: fileName, el, scrollTop: 0, scrollLeft: 0 });

    const ext = fileName.split('.').pop()?.toLowerCase();
    if (IMAGE_EXTS.has(ext)) {
        loadImagePreview(filePath, el);
    } else {
        loadTextPreview(filePath, el);
    }

    renderPreview(tabId);
    refitTerminals();
}

function closePreview() {
    const tabId = activeTabId();
    _previews.delete(tabId);
    renderPreview(tabId);
    refitTerminals();
}

// Pone en el panel la vista previa de la pestaña, o lo oculta si no tiene.
function renderPreview(tabId) {
    const contentEl = document.getElementById('preview-content');
    const preview = _previews.get(tabId);
    _shownTabId = tabId;
    document.getElementById('preview-panel').classList.toggle('hidden', !preview);
    document.getElementById('preview-filename').textContent = preview?.name ?? '';
    contentEl.replaceChildren(...(preview ? [preview.el] : []));
    contentEl.scrollTo(preview?.scrollLeft ?? 0, preview?.scrollTop ?? 0);
}

// tab-manager.js llama a estas dos al cambiar y al cerrar una pestaña.
function showTabPreview(tabId) {
    if (tabId === _shownTabId) return;
    const leaving = _previews.get(_shownTabId);
    if (leaving) {
        const contentEl = document.getElementById('preview-content');
        leaving.scrollTop = contentEl.scrollTop;
        leaving.scrollLeft = contentEl.scrollLeft;
    }
    renderPreview(tabId);
}

function forgetTabPreview(tabId) {
    _previews.delete(tabId);
    if (tabId === _shownTabId) renderPreview(tabId);
}

// El panel cambia el ancho de todos los paneles divididos, no solo del activo.
function refitTerminals() {
    setTimeout(() => {
        window.TAB_MANAGER?.getAllTabs().forEach(([, pane]) => pane.fitAddon?.fit());
    }, 250);
}

async function loadTextPreview(filePath, contentEl) {
    try {
        const text = await window.__TAURI__.invoke('read_text_file', {
            path: filePath,
            shellId: window.ocoteActiveShellId,
        });

        // Si es muy grande, mostrar advertencia
        if (text.length > LARGE_FILE_WARN) {
            const sizeKb = Math.round(text.length / 1024);
            const warn = document.createElement('div');
            warn.style.cssText = 'padding:8px 16px;font-size:11px;color:var(--text-dim);background:var(--accent-muted);border-bottom:1px solid var(--border)';
            warn.textContent = `Archivo grande (${sizeKb} KB). Mostrando primeras ${Math.round(LARGE_FILE_WARN / 1024)} KB.`;
            contentEl.prepend(warn);
        }

        // Recortar si es enorme
        const displayText = text.length > LARGE_FILE_WARN ? text.slice(0, LARGE_FILE_WARN) : text;

        // highlight.js
        let highlighted;
        if (window.hljs) {
            const result = window.hljs.highlightAuto(displayText);
            highlighted = result.value;
        } else {
            // Fallback: texto escapado
            const div = document.createElement('div');
            div.textContent = displayText;
            highlighted = div.innerHTML;
        }

        contentEl.innerHTML = `<pre><code class="hljs">${highlighted}</code></pre>`;
    } catch (err) {
        // No se pudo leer como texto → mostrar como no soportado
        contentEl.innerHTML = `
            <div class="preview-unsupported">
                <div class="preview-icon">🔍</div>
                <div>No se puede mostrar el contenido de este archivo.</div>
                <div style="margin-top:8px;font-size:10px;opacity:0.5">${escapeHtml(String(err))}</div>
            </div>
        `;
    }
}

async function loadImagePreview(filePath, contentEl) {
    try {
        const base64 = await window.__TAURI__.invoke('read_file_base64', {
            path: filePath,
            shellId: window.ocoteActiveShellId,
        });
        const ext = filePath.split('.').pop()?.toLowerCase();
        const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        contentEl.innerHTML = `
            <div class="preview-image">
                <img src="data:${mime};base64,${base64}" alt="Preview" />
            </div>
        `;
    } catch (err) {
        contentEl.innerHTML = `
            <div class="preview-unsupported">
                <div class="preview-icon">🖼</div>
                <div>No se pudo cargar la imagen.</div>
                <div style="margin-top:8px;font-size:10px;opacity:0.5">${escapeHtml(String(err))}</div>
            </div>
        `;
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ── Cerrar preview ──────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('preview-close')?.addEventListener('click', closePreview);
});

// Exponer para explorer.js, searcher.js y tab-manager.js
window.openPreview = openPreview;
window.closePreview = closePreview;
window.showTabPreview = showTabPreview;
window.forgetTabPreview = forgetTabPreview;
