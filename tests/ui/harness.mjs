// harness.mjs — Abre la interfaz real de Ocote en Chromium con un backend simulado.
// Lo usan la CLI (cli.mjs) y las pruebas (ui.test.mjs).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '../..');
const frontend = path.join(repoRoot, 'frontend');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

// La misma CSP que usa la app: un script o estilo que producción bloquearía
// también se bloquea aquí.
const csp = JSON.parse(fs.readFileSync(path.join(repoRoot, 'src-tauri/tauri.conf.json'), 'utf8'))
  .tauri.security.csp;

function serveFrontend() {
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const file = path.join(frontend, decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(frontend + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'content-security-policy': csp,
      'cache-control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export async function openOcote({ onboarding = false, storage = {} } = {}) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const server = await serveFrontend();
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1100, height: 700 },   // tamaño inicial en tauri.conf.json
    deviceScaleFactor: 2,
  });

  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  const values = { ...(onboarding ? {} : { ocote_onboarding_done: '1' }), ...storage };
  await page.addInitScript((v) => {
    for (const [key, value] of Object.entries(v)) localStorage.setItem(key, value);
  }, values);
  await page.addInitScript({ path: path.join(here, 'mock-backend.js') });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  const ui = {
    page,
    errors,
    mock: () => page.evaluate(() => window.__mock.state),

    // Lista = hay un pane, su prompt se pintó y el explorador cargó.
    ready: () => page.waitForFunction(() => {
      const pane = window.TAB_MANAGER?.getTab(window.ocoteActiveShellId);
      const lines = pane?.term.buffer.active;
      return lines && lines.getLine(lines.baseY + lines.cursorY)?.translateToString().includes('❯')
        && document.querySelector('.explorer-item[data-is-dir]');
    }, null, { timeout: 10000 }),

    async run(command) {
      await page.evaluate(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.focus());
      await page.keyboard.type(command);
      await page.keyboard.press('Enter');
    },

    // Lo que una persona vería, como datos.
    snapshot: () => page.evaluate(() => {
      const visible = (el) => !!el && el.getClientRects().length > 0
        && getComputedStyle(el).visibility !== 'hidden';
      const text = (el) => el.textContent.trim().replace(/\s+/g, ' ');
      const all = (selector) => [...document.querySelectorAll(selector)].filter(visible);
      const pane = window.TAB_MANAGER.getTab(window.ocoteActiveShellId);
      const buffer = pane?.term.buffer.active;
      const terminal = [];
      for (let i = 0; buffer && i < pane.term.rows; i++) {
        terminal.push(buffer.getLine(buffer.viewportY + i)?.translateToString(true) ?? '');
      }
      while (terminal.length && !terminal.at(-1)) terminal.pop();
      const dialogs = {
        onboarding: '#onboarding-overlay', settings: '#settings-overlay', stats: '#stats-overlay',
        shortcuts: '#shortcuts-overlay', fileSearch: '#fs-results',
        terminalSearch: '#terminal-search-bar', preview: '#preview-panel', autocomplete: '#autocomplete-popup',
      };
      return {
        tabs: all('.tab-name').map((el) => ({ name: text(el), active: !!el.closest('.active') })),
        panes: all('.terminal-pane').length,
        activeShell: window.ocoteActiveShellId,
        cwd: window.ocoteCwd,
        breadcrumb: all('.explorer-bc-segment').map(text).filter(Boolean),
        explorer: all('.explorer-item[data-path]').map((el) => el.dataset.name),
        prompts: all('.ocote-ol').map(text),
        terminal,
        open: Object.keys(dialogs).filter((name) => visible(document.querySelector(dialogs[name]))),
      };
    }),

    async close() {
      await browser.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };

  try {
    await ui.ready();
  } catch (cause) {
    await ui.close();
    throw new Error(`Ocote no llegó a mostrar el prompt. Errores de la página: ${JSON.stringify(errors)}`, { cause });
  }
  return ui;
}
