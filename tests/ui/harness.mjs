// harness.mjs — Abre la interfaz real de Ocote en Chromium con un backend simulado.
// Lo usan la CLI (cli.mjs) y las pruebas (ui.test.mjs).

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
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

// Shells reales con los hooks de resources/shell/, conectados a la terminal de la
// página. Repite lo que hace pty.rs: variables, argumentos y secuencia de cd_shell.
const shellDir = path.join(repoRoot, 'src-tauri/resources/shell');
const CD_KEYS = '\x1b[6731~';
const REAL_SHELLS = {
  zsh: { args: ['-i'], keys: CD_KEYS },
  bash: { args: ['--rcfile', path.join(shellDir, 'bash-hook.bash'), '-i'], keys: CD_KEYS },
  fish: { args: ['-C', `source '${shellDir}/prompt.fish'`], keys: CD_KEYS },
  pwsh: { args: ['-NoExit', '-Command', `. '${shellDir}/prompt.ps1'`], keys: '\x1b[24;2~' },
};

async function connectRealShell(page, id) {
  // Mismas carpetas que el árbol simulado: el panel es simulado, el shell no.
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ocote-home-')));
  for (const dir of ['Café Divergente', 'proyecto/src']) fs.mkdirSync(path.join(home, dir), { recursive: true });
  const { args, keys } = REAL_SHELLS[id];
  const running = new Map();
  await page.exposeFunction('__startShell', (shellId, rows, cols, preset) => {
    const cdFile = path.join(home, `.cd-${shellId}`);
    const child = spawn('python3', [path.join(here, 'pty-bridge.py'), rows, cols, id, ...args], {
      cwd: home,
      env: {
        PATH: process.env.PATH, HOME: home, TERM: 'xterm-256color', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8',
        ZDOTDIR: shellDir, _OCOTE_ZDOTDIR: home, OCOTE_PROMPT_HOOK: path.join(shellDir, 'prompt.zsh'),
        OCOTE_ZSH_HL: path.join(shellDir, '../zsh-syntax-highlighting/zsh-syntax-highlighting.zsh'),
        OCOTE_ZSH_AUTOSUGGEST: path.join(shellDir, '../zsh-autosuggestions/zsh-autosuggestions.zsh'),
        OCOTE_PROMPT_PRESET: preset, OCOTE_CD_FILE: cdFile, POWERSHELL_UPDATECHECK: 'Off',
        // El zshrc de Ubuntu corre compinit, que se detiene a preguntar si hay carpetas con permisos abiertos.
        skip_global_compinit: '1',
      },
    });
    child.stdin.on('error', () => {});   // el shell pudo cerrarse antes
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (data) => page.evaluate(([s, d]) => window.__mock.out(s, d), [shellId, data]).catch(() => {}));
    running.set(shellId, { child, cdFile });
  });
  await page.exposeFunction('__writeShell', (shellId, input) => { running.get(shellId).child.stdin.write(input); });
  await page.exposeFunction('__cdShell', (shellId, dir) => {
    const { child, cdFile } = running.get(shellId);
    fs.writeFileSync(cdFile, `${dir.replace('/home/demo', home)}\n`);
    child.stdin.write(keys);
  });
  await page.addInitScript(() => {
    window.__realShell = { start: window.__startShell, write: window.__writeShell, cd: window.__cdShell };
  });
  return async () => {
    await Promise.all([...running.values()].map(({ child }) => new Promise((resolve) => {
      child.on('exit', resolve);
      child.stdin.end();
    })));
    fs.rmSync(home, { recursive: true, force: true });
  };
}

// `shell` (zsh, bash, fish o pwsh) usa ese shell de verdad en lugar del simulado.
export async function openOcote({ onboarding = false, storage = {}, shell = null, platform = null } = {}) {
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
  if (platform) {
    await page.addInitScript((p) => Object.defineProperty(navigator, 'platform', { get: () => p }), platform);
  }
  const stopShell = shell ? await connectRealShell(page, shell) : () => {};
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
    }, null, { timeout: shell ? 20000 : 10000 }),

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
      await stopShell();
      await new Promise((resolve) => server.close(resolve));
    },
  };

  try {
    await ui.ready();
  } catch (cause) {
    const { terminal } = await ui.snapshot().catch(() => ({}));
    await ui.close();
    throw new Error(`Ocote no llegó a mostrar el prompt. Errores de la página: ${JSON.stringify(errors)}. Terminal: ${JSON.stringify(terminal)}`, { cause });
  }
  return ui;
}
