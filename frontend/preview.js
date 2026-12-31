// preview.js — Panel de preview de archivos
// Se abre al hacer clic en un archivo del explorador. Cada pestaña tiene la suya.
// Muestra el contenido con syntax highlighting (highlight.js) para texto,
// la imagen inline para formatos gráficos, las páginas de un PDF, un documento de
// Word o una hoja de cálculo.

// Extensión → tipo. HEIC y TIFF dependen del sistema: macOS los abre; WebView2 no.
const IMAGE_TYPES = {
    png: 'png', apng: 'apng', jpg: 'jpeg', jpeg: 'jpeg', jfif: 'jpeg', gif: 'gif',
    webp: 'webp', ico: 'x-icon', bmp: 'bmp', svg: 'svg+xml', avif: 'avif',
    heic: 'heic', heif: 'heif', tif: 'tiff', tiff: 'tiff',
};

const SHEET_EXTS = new Set(['xlsx', 'xlsm', 'xlsb', 'xls', 'ods']);

const LARGE_FILE_WARN = 512 * 1024; // 512KB — mostrar warning

// Cada pestaña conserva su archivo abierto: tabId → { path, name, el, shellId, dir, scrollTop,
// scrollLeft, dispose }. Se guarda el contenido ya cargado, para no leerlo otra vez al volver.
// `dir` es la carpeta que mostraba el panel: al salir de ella se cierra la vista previa.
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
    el.innerHTML = `<div id="preview-loading">${escapeHtml(window.I18N.get('preview.loading'))}</div>`;
    const preview = {
        path: filePath, name: fileName, el, shellId: window.ocoteActiveShellId, dir: window.ocoteExplorerPath,
        scrollTop: 0, scrollLeft: 0, dispose: null,
    };
    dropPreview(tabId);
    _previews.set(tabId, preview);

    const ext = fileName.split('.').pop()?.toLowerCase();
    if (Object.hasOwn(IMAGE_TYPES, ext)) {
        loadImagePreview(filePath, el, IMAGE_TYPES[ext]);
    } else if (ext === 'pdf') {
        loadPdfPreview(filePath, preview, () => _previews.get(tabId) === preview);
    } else if (ext === 'docx') {
        loadWordPreview(filePath, el);
    } else if (SHEET_EXTS.has(ext)) {
        loadSheetPreview(filePath, el);
    } else {
        el.classList.toggle('preview-prose', ext === 'rtf');
        loadTextPreview(filePath, el);
    }

    renderPreview(tabId);
    refitTerminals();
}

// Olvida la vista previa de la pestaña y libera su PDF, si tenía uno.
function dropPreview(tabId) {
    _previews.get(tabId)?.dispose?.();
    _previews.delete(tabId);
}

function closePreview() {
    const tabId = activeTabId();
    dropPreview(tabId);
    renderPreview(tabId);
    refitTerminals();
}

// explorer.js avisa qué carpeta corresponde al shell activo. Otro panel dividido de la
// misma pestaña puede estar en otra carpeta: solo cuenta el que abrió el archivo.
function closePreviewIfMoved(shellId, dir) {
    const preview = _previews.get(activeTabId());
    if (preview?.shellId === shellId && preview.dir !== dir) closePreview();
}

// Al eliminar un archivo, o una carpeta que lo contiene, se cierra su vista previa
// en todas las pestañas que lo tengan abierto.
function closePreviewsOf(deletedPath) {
    for (const [tabId, { path }] of [..._previews]) {
        const inside = path.startsWith(deletedPath) && /^[\\/]/.test(path.slice(deletedPath.length));
        if (path !== deletedPath && !inside) continue;
        forgetTabPreview(tabId);
        refitTerminals();
    }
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
    dropPreview(tabId);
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
        showUnsupported(contentEl, '🔍', 'preview.unsupported', err);
    }
}

function readBase64(filePath) {
    return window.__TAURI__.invoke('read_file_base64', {
        path: filePath,
        shellId: window.ocoteActiveShellId,
    });
}

async function loadImagePreview(filePath, contentEl, type) {
    try {
        const img = new Image();
        img.alt = '';
        const base64 = await readBase64(filePath);
        // Falla si está dañada o si este sistema no abre el formato. No usar img.decode():
        // en WebKit rechaza imágenes que sí se pueden mostrar (bugs.webkit.org/188347).
        await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = () => reject('');
            img.src = `data:image/${type};base64,${base64}`;
        });
        const box = document.createElement('div');
        box.className = 'preview-image';
        box.append(img);
        contentEl.replaceChildren(box);
    } catch (err) {
        showUnsupported(contentEl, '🖼', 'preview.image_error', err);
    }
}

// `isOpen` dice si el archivo sigue abierto: pudo cerrarse mientras cargaba.
async function loadPdfPreview(filePath, preview, isOpen) {
    try {
        const dispose = await window.showPdf(await readBase64(filePath), preview.el);
        if (isOpen()) preview.dispose = dispose;
        else dispose();
    } catch (err) {
        const locked = err?.name === 'PasswordException';
        showUnsupported(preview.el, '📄', locked ? 'preview.pdf_locked' : 'preview.pdf_error', locked ? '' : err);
    }
}

async function loadWordPreview(filePath, contentEl) {
    try {
        await window.showWord(await readBase64(filePath), contentEl);
    } catch (err) {
        showUnsupported(contentEl, '📄', 'preview.document_error', err);
    }
}

async function loadSheetPreview(filePath, contentEl) {
    const shellId = window.ocoteActiveShellId;
    const readSheet = (sheet) =>
        window.__TAURI__.invoke('read_spreadsheet', { path: filePath, sheet, shellId });
    try {
        window.showSheet(await readSheet(0), contentEl, readSheet);
    } catch (err) {
        showUnsupported(contentEl, '📄', 'preview.document_error', err);
    }
}

function showUnsupported(contentEl, icon, key, err) {
    contentEl.innerHTML = `
        <div class="preview-unsupported">
            <div class="preview-icon">${icon}</div>
            <div>${escapeHtml(window.I18N.get(key))}</div>
            <div style="margin-top:8px;font-size:10px;opacity:0.5">${escapeHtml(String(err))}</div>
        </div>
    `;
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
window.closePreviewIfMoved = closePreviewIfMoved;
window.closePreviewsOf = closePreviewsOf;
window.showTabPreview = showTabPreview;
window.forgetTabPreview = forgetTabPreview;
