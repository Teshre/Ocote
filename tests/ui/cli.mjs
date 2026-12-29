#!/usr/bin/env node
// cli.mjs — Maneja la interfaz de Ocote desde la línea de comandos.
// `open` deja un proceso en segundo plano con la app abierta; los demás
// comandos le hablan por un puerto local. Todo responde en JSON.

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HELP = `Uso: node tests/ui/cli.mjs <comando> [argumentos]

  doctor                 Revisa Node, Playwright y si hay una sesión viva (solo lee)
  open [--onboarding]    Abre Ocote. Con --onboarding muestra la bienvenida
  run <comando>          Escribe un comando en la terminal y presiona Enter
  type <texto>           Escribe texto donde esté el foco, sin Enter
  press <tecla>          Presiona una tecla: Enter, Escape, Control+t, Meta+d
  click <selector>       Hace clic en un elemento (selector de Playwright)
  dblclick <selector>    Doble clic
  wait <selector>        Espera a que un elemento sea visible
  snapshot               Pestañas, explorador, terminal y ventanas abiertas
  screenshot <archivo>   Guarda una captura PNG
  state                  Llamadas al backend, textos enviados al shell y errores
  close                  Cierra la app y el proceso

Comandos del shell simulado: cd, ls, echo, false, clear, lines <n>, tui (sale con q).
La sesión se guarda por carpeta del repositorio. Con OCOTE_UI_SESSION=<archivo> puedes abrir otra.`;

const self = fileURLToPath(import.meta.url);
const repoKey = Buffer.from(path.dirname(self)).toString('base64url').slice(-24);
const sessionFile = process.env.OCOTE_UI_SESSION || path.join(os.tmpdir(), `ocote-ui-${repoKey}.json`);
const [command, ...args] = process.argv.slice(2);

const print = (value) => console.log(JSON.stringify(value, null, 2));
function fail(message) {
  console.error(JSON.stringify({ ok: false, error: message }));
  process.exit(1);
}
function readSession() {
  try { return JSON.parse(fs.readFileSync(sessionFile, 'utf8')); } catch { return null; }
}

async function send(action, actionArgs = []) {
  const session = readSession();
  if (!session) fail('No hay una sesión abierta. Ejecuta: node tests/ui/cli.mjs open');
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${session.port}/`, {
      method: 'POST',
      headers: { 'x-token': session.token },
      body: JSON.stringify({ action, args: actionArgs }),
    });
  } catch {
    fs.rmSync(sessionFile, { force: true });
    fail('La sesión ya no responde. Ábrela otra vez con: node tests/ui/cli.mjs open');
  }
  return response.json();
}

async function serve() {
  const { openOcote } = await import('./harness.mjs');
  const ui = await openOcote({ onboarding: args.includes('--onboarding') });
  const { page } = ui;
  const timeout = 5000;
  const settle = () => page.waitForTimeout(400);   // debounce del autocompletado y rAF
  const actions = {
    run: async (...words) => { await ui.run(words.join(' ')); await settle(); return ui.snapshot(); },
    type: async (...words) => { await page.keyboard.type(words.join(' ')); await settle(); return ui.snapshot(); },
    press: async (key) => { await page.keyboard.press(key); await settle(); return ui.snapshot(); },
    click: async (selector) => { await page.click(selector, { timeout }); await settle(); return ui.snapshot(); },
    dblclick: async (selector) => { await page.dblclick(selector, { timeout }); await settle(); return ui.snapshot(); },
    wait: async (selector) => { await page.waitForSelector(selector, { state: 'visible', timeout }); return ui.snapshot(); },
    snapshot: () => ui.snapshot(),
    screenshot: async (file) => { await page.screenshot({ path: file }); return { file }; },
    state: async () => ({ ...(await ui.mock()), errors: ui.errors }),
  };

  const token = randomUUID();
  const control = http.createServer(async (req, res) => {
    if (req.headers['x-token'] !== token) { res.writeHead(403).end(); return; }
    let body = '';
    for await (const chunk of req) body += chunk;
    const { action, args: actionArgs } = JSON.parse(body);
    let result;
    try {
      result = action === 'close' ? { closed: true } : await actions[action](...actionArgs);
      result = { ok: true, ...result };
    } catch (error) {
      result = { ok: false, error: error.message };
    }
    res.end(JSON.stringify(result), async () => {
      if (action !== 'close') return;
      await ui.close();
      process.exit(0);
    });
  });
  control.listen(0, '127.0.0.1', () => {
    fs.writeFileSync(sessionFile, JSON.stringify({ port: control.address().port, token, pid: process.pid }), { mode: 0o600 });
    process.send({ ok: true });
    process.disconnect();
  });
}

async function open() {
  if (readSession()) {
    const current = await send('snapshot');
    if (current.ok) fail('Ya hay una sesión abierta. Ciérrala con: node tests/ui/cli.mjs close');
  }
  const child = spawn(process.execPath, [self, '__serve', ...args], {
    detached: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const started = await new Promise((resolve) => {
    child.once('message', () => resolve(true));
    child.once('exit', () => resolve(false));
  });
  if (!started) fail(`No se pudo abrir Ocote: ${stderr.trim()}`);
  child.unref();
  print(await send('snapshot'));
  process.exit(0);
}

async function doctor() {
  const report = { ok: true, node: process.version, playwright: null, browser: null, session: 'cerrada' };
  try {
    const require = createRequire(import.meta.url);
    report.playwright = require('playwright/package.json').version;
    const executable = require('playwright').chromium.executablePath();
    report.browser = fs.existsSync(executable) ? executable : null;
  } catch { /* se informa abajo */ }
  if (!report.playwright) report.fix = 'cd tests/ui && npm ci';
  else if (!report.browser) report.fix = 'cd tests/ui && npx playwright install chromium';
  if (report.fix) report.ok = false;
  const session = readSession();
  if (session) {
    try {
      await fetch(`http://127.0.0.1:${session.port}/`, { signal: AbortSignal.timeout(2000) });
      report.session = 'abierta';
    } catch { report.session = 'muerta: open la reemplaza'; }
  }
  print(report);
  process.exit(report.ok ? 0 : 1);
}

const needsArgument = { run: 'comando', type: 'texto', press: 'tecla', click: 'selector', dblclick: 'selector', wait: 'selector', screenshot: 'archivo' };

if (!command || command === 'help' || args.includes('--help') || command === '--help') console.log(HELP);
else if (command === '__serve') await serve().catch((e) => { console.error(e.message); process.exit(1); });
else if (command === 'doctor') await doctor();
else if (command === 'open') await open();
else if (needsArgument[command] || ['snapshot', 'state', 'close'].includes(command)) {
  if (needsArgument[command] && !args.length) fail(`Falta un argumento: ${command} <${needsArgument[command]}>`);
  const result = await send(command, command === 'screenshot' ? [path.resolve(args[0])] : args);
  if (command === 'close') fs.rmSync(sessionFile, { force: true });
  print(result);
  process.exitCode = result.ok ? 0 : 1;
} else fail(`Comando desconocido: ${command}. Ejecuta: node tests/ui/cli.mjs help`);
