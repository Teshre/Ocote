// office-preview.js — Word y hojas de cálculo dentro de la vista previa.
// Word lo convierte docx-preview (lib/docx) aquí mismo; las hojas de cálculo las
// lee Rust (spreadsheet.rs) y aquí solo se dibuja la tabla. Todo es local.

// ── Word ────────────────────────────────────────────────────────────────────

const DOCX_LIBS = ['lib/docx/jszip.min.js', 'lib/docx/docx-preview.min.js'];

// Se cargan con el primer documento, en orden: docx-preview necesita JSZip.
let _docxLibs = null;
function loadDocxLibs() {
    _docxLibs ??= DOCX_LIBS.reduce((ready, src) => ready.then(() => new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error(src)); };
        document.head.append(script);
    })), Promise.resolve()).catch((err) => { _docxLibs = null; throw err; });
    return _docxLibs;
}

// Word guarda las viñetas como códigos de las fuentes Symbol y Wingdings. Donde no
// están instaladas se verían como un cuadro: se cambian por su signo equivalente.
const BULLETS = {
    '\uf0b7': '•', '\uf0a7': '▪', '\uf0a8': '◻', '\uf0d8': '➢', '\uf0fc': '✓', '\uf076': '❖', '\uf0e0': '→',
};

async function showWord(base64, el) {
    await loadDocxLibs();
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

    // El documento trae sus propios estilos: en un shadow root no tocan la app.
    const host = document.createElement('div');
    host.style.padding = '12px';   // en línea: el reset de theme.css le gana a :host
    const root = host.attachShadow({ mode: 'open' });
    const styles = document.createElement('div');
    const pages = document.createElement('div');
    await window.docx.renderAsync(bytes, pages, styles, {
        inWrapper: false,
        ignoreFonts: true,
        ignoreLastRenderedPageBreak: false,
        useBase64URL: true,       // la CSP no permite imágenes blob:
        renderAltChunks: false,   // HTML ajeno incrustado en el documento
    });
    styles.querySelectorAll('style').forEach((style) => {
        style.textContent = style.textContent.replace(/[\uf000-\uf0ff]/g, (c) => BULLETS[c] ?? '•');
    });
    // Un enlace sacaría a la ventana de Ocote.
    pages.querySelectorAll('a').forEach((a) => a.removeAttribute('href'));

    const base = document.createElement('style');
    base.textContent = `
        section.docx { background: #fff; color: #000; margin: 0 0 12px; box-sizing: border-box; overflow: hidden; }
    `;
    root.append(base, styles, pages);
    el.replaceChildren(host);

    // Las páginas conservan su ancho real y se reducen para caber en el panel.
    const pageWidth = Math.max(1, ...[...pages.querySelectorAll('section.docx')].map((s) => s.offsetWidth));
    const fit = () => {
        const width = host.clientWidth - 24;
        if (width > 0) pages.style.zoom = width / pageWidth;
    };
    fit();
    new ResizeObserver(fit).observe(host);
}

// ── Hojas de cálculo ────────────────────────────────────────────────────────

// 0 → A, 25 → Z, 26 → AA
function columnName(index) {
    let name = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    }
    return name;
}

function sheetNote(key) {
    const note = document.createElement('div');
    note.className = 'preview-sheet-note';
    note.textContent = window.I18N.get(key);
    return note;
}

function sheetTable({ rows, first_row, first_col }) {
    const table = document.createElement('table');
    const cell = (row, tag, text) => {
        const el = document.createElement(tag);
        el.textContent = text;   // nunca innerHTML: el texto viene del archivo
        if (tag === 'td' && text) el.title = text;
        row.append(el);
    };
    const head = table.createTHead().insertRow();
    cell(head, 'th', '');
    rows[0].forEach((_, i) => cell(head, 'th', columnName(first_col + i)));
    const body = table.createTBody();
    rows.forEach((values, i) => {
        const row = body.insertRow();
        cell(row, 'th', first_row + i + 1);
        values.forEach((value) => cell(row, 'td', value));
    });
    return table;
}

// `readSheet(n)` trae otra hoja del mismo archivo.
function showSheet(first, el, readSheet) {
    const box = document.createElement('div');
    box.className = 'preview-sheet';
    const tabs = document.createElement('div');
    tabs.className = 'preview-sheet-tabs';
    const body = document.createElement('div');
    body.className = 'preview-sheet-body';
    let current = 0;

    const draw = (sheet) => {
        body.replaceChildren(
            ...(sheet.truncated ? [sheetNote('preview.sheet_truncated')] : []),
            sheet.rows.length ? sheetTable(sheet) : sheetNote('preview.sheet_empty'),
        );
        body.scrollTo(0, 0);
    };

    first.names.forEach((name, index) => {
        const tab = document.createElement('button');
        tab.className = 'preview-sheet-tab';
        tab.classList.toggle('active', index === 0);
        tab.textContent = name;
        tab.addEventListener('click', async () => {
            current = index;
            [...tabs.children].forEach((t) => t.classList.toggle('active', t === tab));
            try {
                const sheet = await readSheet(index);
                if (current === index) draw(sheet);   // pudo elegirse otra mientras cargaba
            } catch (err) {
                if (current !== index) return;
                const note = sheetNote('preview.document_error');
                note.append(` ${err}`);
                body.replaceChildren(note);
            }
        });
        tabs.append(tab);
    });

    box.append(...(first.names.length > 1 ? [tabs] : []), body);
    draw(first);
    el.replaceChildren(box);
}

window.showWord = showWord;
window.showSheet = showSheet;
