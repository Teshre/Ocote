// pdf-preview.js — Dibuja un PDF dentro de la vista previa.
// Usa pdf.js (lib/pdfjs) y no el visor del sistema: WebKitGTK no tiene uno, y así
// el PDF se ve igual en las tres plataformas. Todo es local.

const PDFJS_DIR = new URL('lib/pdfjs/', document.baseURI).href;

// Pesa 1.8 MB: se carga con el primer PDF, no al abrir la app.
let _pdfjs = null;
function loadPdfjs() {
    _pdfjs ??= import(`${PDFJS_DIR}pdf.min.js`).then((lib) => {
        lib.GlobalWorkerOptions.workerSrc = `${PDFJS_DIR}pdf.worker.min.js`;
        return lib;
    }).catch((err) => { _pdfjs = null; throw err; });
    return _pdfjs;
}

function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

// Pone las páginas en `el` y devuelve la función que libera el documento.
// Solo se dibujan las páginas cercanas a lo visible; las demás guardan su lugar.
async function showPdf(base64, el) {
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({
        data: base64ToBytes(base64),
        cMapUrl: `${PDFJS_DIR}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${PDFJS_DIR}standard_fonts/`,
        isEvalSupported: false,   // un PDF nunca genera código que se ejecute
    });

    let doc;
    let first;
    try {
        doc = await task.promise;
        first = (await doc.getPage(1)).getViewport({ scale: 1 });
    } catch (err) {
        task.destroy();
        throw err;
    }

    const list = document.createElement('div');
    list.className = 'preview-pdf';
    const pages = new Map();   // elemento → { number, visible, drawn, render }

    async function draw(pageEl, page) {
        const width = Math.round(pageEl.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
        if (!page.visible || !width || page.drawn === width) return;
        page.render?.cancel();
        page.drawn = width;
        try {
            const pdfPage = await doc.getPage(page.number);
            if (!page.visible || page.drawn !== width) return;
            const base = pdfPage.getViewport({ scale: 1 });
            pageEl.style.aspectRatio = `${base.width} / ${base.height}`;
            const viewport = pdfPage.getViewport({ scale: width / base.width });
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = Math.round(viewport.height);
            page.render = pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport });
            await page.render.promise;
            if (page.visible && page.drawn === width) pageEl.replaceChildren(canvas);
        } catch (err) {
            if (err?.name !== 'RenderingCancelledException') console.warn('Página de PDF sin dibujar:', err);
        }
    }

    // Al salir de la vista, o al cambiar de pestaña, la página suelta su memoria.
    function release(pageEl, page) {
        page.render?.cancel();
        page.render = null;
        page.drawn = 0;
        pageEl.replaceChildren();
    }

    const near = new IntersectionObserver((entries) => {
        for (const { target, isIntersecting } of entries) {
            const page = pages.get(target);
            page.visible = isIntersecting;
            if (isIntersecting) draw(target, page);
            else release(target, page);
        }
    }, { root: document.getElementById('preview-content'), rootMargin: '100% 0px' });

    // Al cambiar el ancho del panel se redibuja para que el texto siga nítido.
    let timer;
    const resized = new ResizeObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(() => pages.forEach((page, pageEl) => draw(pageEl, page)), 150);
    });

    for (let number = 1; number <= doc.numPages; number++) {
        const pageEl = document.createElement('div');
        pageEl.className = 'preview-pdf-page';
        pageEl.style.aspectRatio = `${first.width} / ${first.height}`;
        pages.set(pageEl, { number, visible: false, drawn: 0, render: null });
        list.append(pageEl);
    }
    el.replaceChildren(list);
    pages.forEach((_, pageEl) => near.observe(pageEl));
    resized.observe(list);

    return () => {
        clearTimeout(timer);
        near.disconnect();
        resized.disconnect();
        pages.forEach((page, pageEl) => release(pageEl, page));
        task.destroy();
    };
}

window.showPdf = showPdf;
