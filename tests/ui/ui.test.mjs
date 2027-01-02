// Lo que una persona ve y hace en Ocote, con el backend simulado.
import fs from 'node:fs';
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openOcote } from './harness.mjs';

let ui;
beforeEach(async () => { ui = await openOcote(); });
afterEach(async () => { await ui.close(); });

// Repite la lectura hasta que se cumpla la condición; si no, muestra lo último visto.
async function eventually(check, timeout = 4000) {
  const limit = Date.now() + timeout;
  let seen;
  do {
    seen = await ui.snapshot();
    if (check(seen)) return seen;
    await ui.page.waitForTimeout(50);
  } while (Date.now() < limit);
  assert.fail(`No se cumplió: ${check}\nÚltimo estado: ${JSON.stringify(seen, null, 2)}`);
}

async function assertHealthy() {
  const { unknown, rejected } = await ui.mock();
  assert.deepEqual(ui.errors, [], 'errores de JavaScript');
  assert.deepEqual(unknown, [], 'comandos de Tauri sin simular');
  assert.deepEqual(rejected, [], 'operaciones fuera del cwd del shell');
}

test('arranca con un prompt, el explorador y sin errores', async () => {
  const s = await ui.snapshot();
  assert.deepEqual(s.explorer, ['..', 'Café Divergente', 'proyecto', 'notas.md']);
  assert.equal(s.tabs.length, 1);
  assert.equal(s.terminal.at(-1).trim(), '❯');
  await eventually((x) => x.prompts.length === 1);
  await assertHealthy();
});

test('la bienvenida aparece en el primer uso y se cierra', async () => {
  await ui.close();
  ui = await openOcote({ onboarding: true });
  await eventually((s) => s.open.includes('onboarding'));
  await ui.page.click('#onboarding-btn');
  await eventually((s) => !s.open.includes('onboarding'));
  await assertHealthy();
});

test('cd actualiza el explorador y la ruta, también con acentos', async () => {
  await ui.run('cd "Café Divergente"');
  const s = await eventually((x) => x.explorer.includes('menú.md'));
  assert.equal(s.cwd, '/home/demo/Café Divergente');
  assert.equal(s.tabs[0].name, 'Café Divergente');
  await ui.run('cd ..');
  await eventually((x) => x.explorer.includes('notas.md'));
  await assertHealthy();
});

const folder = (name) => `.explorer-item[data-name="${name}"]`;
const terminalWrites = async () => (await ui.mock()).writes.map((w) => w.input);

test('navegar en el panel mueve la terminal sin escribir en ella', async () => {
  await ui.page.evaluate(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.focus());
  await ui.page.keyboard.type('a medias');
  await eventually((x) => x.terminal.at(-1).includes('a medias'));
  const writes = await terminalWrites();

  await ui.page.click(folder('proyecto'));
  await eventually((x) => x.explorer.includes('Cargo.toml'));
  await ui.page.click(folder('src'));
  let s = await eventually((x) => x.explorer.includes('main.rs') && x.cwd === '/home/demo/proyecto/src' && x.terminal[0] === '~/proyecto/src main');
  assert.deepEqual(s.terminal, ['~/proyecto/src main', '❯ a medias']);
  assert.equal(s.tabs[0].name, 'src');
  assert.equal(s.prompts.length, 1, 'el prompt nuevo reemplaza al anterior');
  await ui.page.click(folder('main.rs'));
  await eventually((x) => x.open.includes('preview'));
  await ui.page.click('#preview-close');
  await ui.page.click('.explorer-bc-segment[data-path="/home/demo"]');
  await eventually((x) => x.explorer.includes('notas.md'));
  await ui.page.click('.explorer-bc-segment[data-dropdown="true"]');
  await ui.page.click('.explorer-bc-dropdown-item[data-path="/home/demo/Café Divergente"]');
  await eventually((x) => x.explorer.includes('menú.md'));
  await ui.page.click(folder('..'));
  // El prompt se redibuja un momento después de que cambia el panel.
  s = await eventually((x) => x.explorer.includes('notas.md') && x.cwd === '/home/demo' && x.terminal[0] === '~ main');
  assert.deepEqual(s.terminal, ['~ main', '❯ a medias']);
  assert.deepEqual(await terminalWrites(), writes);
  await assertHealthy();
});

test('un clic mientras el prompt termina de dibujarse también mueve la terminal', async () => {
  const waiting = await ui.page.evaluate(async () => {
    const id = window.ocoteActiveShellId;
    const { term } = window.TAB_MANAGER.getTab(id);
    while (!term._ocotePromptReady) await new Promise((r) => setTimeout(r));
    window.__TAURI__.invoke('write_to_shell', { shellId: id, input: 'ls\r' });
    while (term._ocotePromptReady) await new Promise((r) => setTimeout(r));
    document.querySelector('.explorer-item[data-name="proyecto"]').click();
    return !term._ocotePromptReady;
  });
  assert.ok(waiting, 'el clic llegó antes de que el prompt estuviera listo');
  await eventually((s) => s.cwd === '/home/demo/proyecto' && s.explorer.includes('README.md'));
  assert.deepEqual((await ui.mock()).silentCds, ['/home/demo/proyecto']);
  await assertHealthy();
});

test('el menú de la ruta abre aunque el panel se actualice a mitad del clic', async () => {
  const { x, y, width, height } = await ui.page.locator('.explorer-bc-segment[data-dropdown="true"]').boundingBox();
  await ui.page.mouse.move(x + width / 2, y + height / 2);
  await ui.page.mouse.down();
  await ui.page.evaluate(() => window._explorerRefresh());
  await ui.page.mouse.up();
  await ui.page.waitForSelector('.explorer-bc-dropdown-item', { timeout: 2000 });
});

test('con un programa corriendo la terminal no se mueve; el botón la lleva después', async () => {
  const button = ui.page.locator('.explorer-cd-btn');
  await ui.run('tui');
  await eventually((x) => x.terminal[0] === 'TUI simulada');
  await ui.page.click(folder('proyecto'));
  let s = await eventually((x) => x.explorer.includes('Cargo.toml'));
  assert.equal(s.cwd, '/home/demo');
  assert.equal(await button.isVisible(), false, 'oculto mientras no puede hacer nada');
  await ui.page.evaluate(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.focus());
  await ui.page.keyboard.type('q');
  await button.waitFor({ timeout: 3000 });
  assert.ok((await ui.snapshot()).explorer.includes('Cargo.toml'), 'el panel sigue donde estaba');
  assert.deepEqual((await ui.mock()).silentCds, []);

  await button.click();
  s = await eventually((x) => x.cwd === '/home/demo/proyecto');
  assert.equal(await button.isVisible(), false);
  await ui.run('cd "/home/demo/Café Divergente"');
  await eventually((x) => x.explorer.includes('menú.md'));
  await assertHealthy();
});

test('con clics rápidos el panel no regresa a carpetas anteriores', async () => {
  await ui.page.evaluate(() => {
    window.__seen = [];
    new MutationObserver(() => window.__seen.push(document.querySelector('.explorer-bc-segment.active').textContent))
      .observe(document.getElementById('explorer-breadcrumb'), { childList: true });
    browseTo('/home/demo/proyecto');
    setTimeout(() => browseTo('/home/demo/proyecto/src'), 45);
    setTimeout(() => browseTo('/home/demo/Café Divergente'), 90);
  });
  await eventually((x) => x.cwd === '/home/demo/Café Divergente');
  await ui.page.waitForTimeout(300);
  const seen = await ui.page.evaluate(() => window.__seen);
  const last = seen.indexOf('Café Divergente▾');
  assert.ok(last >= 0 && seen.slice(last).every((x) => x === 'Café Divergente▾'), JSON.stringify(seen));
  await assertHealthy();
});

test('crear un archivo y buscar usan la carpeta del panel, aunque la terminal esté en otra', async () => {
  await ui.run('cd "Café Divergente"');
  await eventually((x) => x.explorer.includes('menú.md'));
  await ui.page.evaluate(() => window.__mock.blockCd(window.ocoteActiveShellId, true));
  await ui.page.click('.explorer-bc-segment[data-path="/home/demo"]');
  await eventually((x) => x.explorer.includes('proyecto'));
  await ui.page.click(folder('proyecto'));
  await eventually((x) => x.explorer.includes('Cargo.toml'));
  await ui.page.click(folder('Cargo.toml'), { button: 'right' });
  await ui.page.click('.ctx-item[data-action="new-file"]');
  await ui.page.keyboard.type('nuevo.txt');
  await ui.page.keyboard.press('Enter');
  await eventually((x) => x.explorer.includes('nuevo.txt'));
  await ui.page.keyboard.press('Control+p');
  await ui.page.keyboard.type('main');
  await ui.page.waitForSelector('.fs-result[data-name="main.rs"]', { timeout: 3000 });
  await assertHealthy();
});

test('cada pestaña recuerda la carpeta abierta en su panel', async () => {
  await ui.page.evaluate(() => window.__mock.blockCd(window.ocoteActiveShellId, true));
  await ui.page.click(folder('proyecto'));
  await eventually((x) => x.explorer.includes('Cargo.toml'));
  await ui.page.keyboard.press('Control+t');
  await eventually((x) => x.tabs.length === 2 && x.explorer.includes('notas.md'));
  await ui.page.locator('.tab-name').first().click();
  await eventually((x) => x.explorer.includes('Cargo.toml'));
  await assertHealthy();
});

test('el doble clic abre una sola carpeta', async () => {
  // "dentro" queda justo donde estaba "A primera".
  await ui.page.evaluate(() => { window.__mock.addDir('A primera', { dentro: { fondo: {} } }); dirCache.clear(); return loadDirectory('/home/demo'); });
  await ui.page.click(folder('A primera'), { clickCount: 2, delay: 60 });
  await ui.page.waitForTimeout(300);
  assert.deepEqual((await ui.snapshot()).explorer, ['..', 'dentro']);
});

test('se puede salir de una carpeta que no se puede leer', async () => {
  await ui.page.evaluate(() => {
    const { invoke } = window.__TAURI__;
    window.__TAURI__.invoke = (command, args) => (command === 'list_directory' && args.path.endsWith('/proyecto')
      ? Promise.reject('Permission denied') : invoke(command, args));
  });
  await ui.page.click(folder('proyecto'));
  await ui.page.waitForSelector('text=Permission denied');
  await ui.page.click(folder('..'));
  await eventually((x) => x.explorer.includes('notas.md'));
});

// Las pruebas con `todo` describen errores reales que siguen en la app. Fallan sin
// romper la revisión; al arreglar el error, quita el `todo`.
test('el explorador sigue al shell sin depender del sondeo', async () => {
  // Así se comporta Windows: get_shell_cwd no está implementado ahí.
  await ui.page.evaluate(() => {
    const { invoke } = window.__TAURI__;
    window.__TAURI__.invoke = (command, args) => (command === 'get_shell_cwd'
      ? Promise.reject('no implementado en Windows') : invoke(command, args));
  });
  await ui.run('cd proyecto');
  await eventually((s) => s.explorer.includes('Cargo.toml'));
});

test('el nombre de una carpeta no puede ejecutar comandos al buscarla', async () => {
  const lastWrite = async () => (await ui.mock()).writes.at(-1).input;
  const show = (name) => ui.page.evaluate((n) => {
    window.__mock.addDir(n);
    dirCache.clear();
    return loadDirectory('/home/demo');
  }, name);

  await show('$(whoami)');
  // Buscador de archivos: abrir y pegar la ruta
  for (const [key, expected] of [['Enter', "\x15cd '/home/demo/$(whoami)'\r"], ['Control+Enter', "'/home/demo/$(whoami)'"]]) {
    await ui.page.keyboard.press('Control+p');
    await ui.page.keyboard.type('whoami');
    await ui.page.waitForSelector('.fs-result', { timeout: 3000 });
    await ui.page.keyboard.press(key);
    assert.equal(await lastWrite(), expected, key);
    await ui.run('cd /home/demo');
  }
});

test('el nombre de una rama se muestra como texto, no como HTML', async () => {
  const branch = '<img src=x onerror=window.__xss=1>';
  for (const preset of ['pill', 'ribbon', 'rail', 'block']) {
    await ui.close();
    ui = await openOcote({ storage: { ocote_prompt: preset } });
    await ui.page.evaluate((b) => window.__mock.setBranch(window.ocoteActiveShellId, b), branch);
    await ui.run('echo hola');
    await eventually((s) => s.prompts.some((p) => p.includes(branch)));
    assert.equal(await ui.page.locator('.ocote-ol img').count(), 0, preset);
    assert.equal(await ui.page.evaluate(() => window.__xss), undefined, preset);
  }
});

test('al volver a una pestaña el explorador muestra su carpeta más reciente', async () => {
  const first = (await ui.snapshot()).activeShell;
  await ui.page.keyboard.press('Control+t');
  await eventually((x) => x.tabs.length === 2 && x.activeShell !== first);
  // La primera pestaña cambia de carpeta mientras está de fondo.
  await ui.page.evaluate((id) => window.__TAURI__.invoke('write_to_shell', { shellId: id, input: 'cd proyecto\r' }), first);
  await ui.page.waitForTimeout(200);
  assert.ok((await ui.snapshot()).explorer.includes('notas.md'), 'el explorador no cambia por una pestaña de fondo');
  await ui.page.locator('.tab-name').first().click();
  await eventually((x) => x.explorer.includes('Cargo.toml'));
  await assertHealthy();
});

test('pestañas: abrir, cambiar y cerrar', async () => {
  await ui.page.keyboard.press('Control+t');
  await eventually((s) => s.tabs.length === 2 && s.tabs[1].active);
  await ui.page.locator('.tab-name').first().click();
  await eventually((s) => s.tabs[0].active);
  await ui.page.keyboard.press('Control+w');
  await eventually((s) => s.tabs.length === 1);
  await assertHealthy();
});

test('paneles: dividir conserva la terminal y cerrar deja uno', async () => {
  await ui.run('echo sigo aquí');
  const original = (await ui.snapshot()).activeShell;
  await ui.page.click('#split-row-btn');
  await eventually((s) => s.panes === 2);
  await ui.page.click('#split-col-btn');
  const three = await eventually((s) => s.panes === 3);
  assert.equal(three.tabs.length, 1);
  await ui.page.locator(`.terminal-pane[data-shell-id="${original}"]`).click();
  await eventually((s) => s.activeShell === original && s.terminal.includes('sigo aquí'));
  await ui.page.keyboard.press('Control+w');
  await eventually((s) => s.panes === 2);
  await assertHealthy();
});

test('una pestaña de fondo marca en rojo un comando fallido', async () => {
  const first = (await ui.snapshot()).activeShell;
  await ui.page.keyboard.press('Control+t');
  await eventually((s) => s.tabs.length === 2 && s.activeShell !== first);
  await ui.page.evaluate((id) => window.__mock.prompt(id, 1), first);
  await ui.page.waitForSelector('.tab-status[data-status="error"]', { timeout: 3000 });
});

// Prompts dibujados a la vista y las líneas donde alguno quedó fuera de lugar.
const misaligned = () => ui.page.evaluate(() => {
  const { term } = window.TAB_MANAGER.getTab(window.ocoteActiveShellId);
  const screen = term.element.querySelector('.xterm-screen').getBoundingClientRect();
  const row = screen.height / term.rows;
  const shown = [...term.element.querySelectorAll('.ocote-ol')].filter((el) => el.getClientRects().length);
  return {
    shown: shown.length,
    bad: shown.map((el) => Math.round((el.getBoundingClientRect().top - screen.top) / row))
      .filter((r) => r >= 0 && r < term.rows)
      .map((r) => term.buffer.active.getLine(term.buffer.active.viewportY + r).translateToString(true))
      .filter((line) => !line.startsWith('~ ')),
  };
});

test('cada prompt conserva su diseño cuando varios comandos terminan a la vez', async () => {
  // Como al pegar varias líneas: toda la salida llega antes de que se pinte la pantalla.
  await eventually((s) => s.prompts.length === 1);
  await ui.page.evaluate(() => {
    window.__TAURI__.invoke('write_to_shell', {
      shellId: window.ocoteActiveShellId, input: 'echo uno\rfalse\recho dos\recho tres\r',
    });
  });
  await eventually((s) => s.terminal.includes('tres'));
  await ui.page.waitForTimeout(200);
  assert.deepEqual(await misaligned(), { shown: 5, bad: [] });
  const rows = await ui.page.evaluate(() => [...document.querySelectorAll('.ocote-ol')].map((el) => el.style.top));
  assert.equal(new Set(rows).size, 5, `prompts encimados: ${rows}`);
  await assertHealthy();
});

test('el prompt queda alineado con su línea después de hacer scroll', async () => {
  await ui.run('lines 60');
  await ui.run('echo fin');
  await eventually((s) => s.terminal.includes('fin'));
  for (const amount of [0, -5, -20, 10, 100]) {
    await ui.page.evaluate((n) => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.scrollLines(n), amount);
    await ui.page.waitForTimeout(100);
    assert.deepEqual((await misaligned()).bad, [], `scroll ${amount}`);
  }
  assert.ok((await misaligned()).shown > 0);
});

test('una app de pantalla completa oculta los prompts y el autocompletado', async () => {
  await ui.run('tui');
  await eventually((s) => s.terminal[0] === 'TUI simulada' && s.prompts.length === 0);
  await ui.page.keyboard.type('gi');
  await ui.page.waitForTimeout(400);
  assert.ok(!(await ui.snapshot()).open.includes('autocomplete'));
  await ui.page.keyboard.type('q');
  await eventually((s) => s.prompts.length > 0);
});

test('el autocompletado sugiere y desaparece al ejecutar', async () => {
  await ui.page.evaluate(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.focus());
  await ui.page.keyboard.type('gr');
  await eventually((s) => s.open.includes('autocomplete'));
  assert.equal(await ui.page.locator('.autocomplete-name').first().textContent(), 'grep');
  await ui.page.keyboard.press('Enter');
  await eventually((s) => !s.open.includes('autocomplete'));
});

test('Ctrl+P encuentra un archivo y Enter lo muestra', async () => {
  await ui.page.keyboard.press('Control+p');
  await ui.page.keyboard.type('main');
  await ui.page.waitForSelector('.fs-result[data-name="main.rs"]', { timeout: 3000 });
  await ui.page.keyboard.press('Enter');
  await eventually((s) => s.open.includes('preview'));
  await ui.page.waitForSelector('#preview-content .hljs', { timeout: 3000 });
  assert.match(await ui.page.textContent('#preview-content'), /println!/);
  await assertHealthy();
});

test('la vista previa colorea el código', async () => {
  await ui.page.click('.explorer-item[data-name="proyecto"]');
  await ui.page.click('.explorer-item[data-name="Cargo.toml"]');
  await ui.page.waitForSelector('#preview-content .hljs span', { timeout: 3000 });
  const colors = await ui.page.locator('#preview-content .hljs, #preview-content .hljs span')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
  assert.ok(new Set(colors).size > 1, colors[0]);
});

const previewName = () => ui.page.textContent('#preview-filename');
const tabName = (n) => ui.page.locator('.tab-name').nth(n);

test('un clic en un archivo abre la vista previa y deja el teclado en la terminal', async () => {
  await ui.page.click(folder('notas.md'));
  await eventually((s) => s.open.includes('preview'));
  await ui.page.keyboard.type('ls');
  await eventually((s) => s.terminal.at(-1).includes('ls'));

  // Doble clic por costumbre: el archivo se lee una sola vez.
  const reads = async () => (await ui.mock()).calls.filter((c) => c.command === 'read_text_file').length;
  const before = await reads();
  await ui.page.dblclick(folder('notas.md'));
  await ui.page.waitForTimeout(200);
  assert.equal(await reads(), before + 1);
  await assertHealthy();
});

test('al ensanchar el panel los nombres largos se leen completos', async () => {
  await ui.page.click(folder('proyecto'));
  await ui.page.click(folder('informes'));
  const name = ui.page.locator(folder('Monitoreo_de_medios_2026_febrero.xlsx')).locator('.explorer-name');
  const isCut = () => name.evaluate((el) => el.scrollWidth > el.clientWidth);
  assert.equal(await name.textContent(), 'Monitoreo_de_medios_2026_febrero.xlsx');
  assert.equal(await isCut(), true);

  const { x, y, width, height } = await ui.page.locator('#resizer-explorer').boundingBox();
  await ui.page.mouse.move(x + width / 2, y + height / 2);
  await ui.page.mouse.down();
  await ui.page.mouse.move(x + 200, y + height / 2);
  await ui.page.mouse.up();
  assert.equal(await isCut(), false);
  await assertHealthy();
});

test('el tipo de archivo se lee dentro del ícono', async () => {
  await ui.page.click(folder('proyecto'));
  await ui.page.click(folder('informes'));
  for (const theme of ['brand', 'ember', 'badge']) {
    await ui.page.evaluate((t) => {
      localStorage.setItem('ocote_icon_theme', t);
      window._explorerRefresh();
    }, theme);
    for (const file of ['script.py', 'Monitoreo_de_medios_2026_enero.xlsx']) {
      const seen = await ui.page.locator(folder(file)).locator('.explorer-icon').evaluate((icon) => {
        const label = icon.querySelector('text, .file-icon');
        const svg = label.closest('svg');
        const scale = svg ? svg.getBoundingClientRect().height / svg.viewBox.baseVal.height : 1;
        const text = document.createRange();
        text.selectNodeContents(label);
        const box = (svg ?? label).getBoundingClientRect();
        return {
          size: parseFloat(getComputedStyle(label).fontSize) * scale,
          fits: text.getBoundingClientRect().width <= box.width,
        };
      });
      assert.ok(seen.size >= 10, `${theme}, ${file}: letra de ${seen.size}px`);
      assert.ok(seen.fits, `${theme}, ${file}: la etiqueta se sale del ícono`);
    }
  }
});

test('al eliminar, Enter activa el botón marcado: empieza en Cancelar', async () => {
  const { keyboard } = ui.page;
  const askDelete = async (name) => {
    await ui.page.click(folder(name), { button: 'right' });
    await ui.page.click('.ctx-item[data-action="delete"]');
    await ui.page.waitForSelector('.ocote-confirm-cancel:focus');
  };
  await askDelete('notas.md');
  assert.equal(await ui.page.$eval('.ocote-confirm-cancel', (el) => getComputedStyle(el).outlineStyle), 'solid',
    'Cancelar se ve marcado aunque el diálogo se abra con el ratón');
  await keyboard.press('Escape');
  const closed = () => ui.page.waitForSelector('.ocote-confirm-cancel', { state: 'detached' });
  const deleted = async () => (await ui.mock()).calls
    .filter((c) => c.command.startsWith('delete_item')).map((c) => c.args.path.split('/').pop());

  for (const name of ['notas.md', 'proyecto']) {
    await askDelete(name);
    await keyboard.press('Enter');
    await closed();
    await askDelete(name);
    await keyboard.press('Escape');
    await closed();
  }
  // El foco no sale del diálogo: dos Tab regresan a Cancelar.
  await askDelete('notas.md');
  await keyboard.press('Tab');
  await keyboard.press('Tab');
  await keyboard.press('Enter');
  await closed();
  assert.deepEqual(await deleted(), []);

  await askDelete('notas.md');
  await keyboard.press('Tab');
  await keyboard.press('Enter');
  await closed();
  await eventually((s) => !s.explorer.includes('notas.md'));
  assert.deepEqual(await deleted(), ['notas.md']);
  await assertHealthy();
});

test('hacer clic en el nombre que se está editando no abre el archivo', async () => {
  await ui.page.click(folder('notas.md'), { button: 'right' });
  await ui.page.click('.ctx-item[data-action="rename"]');
  await ui.page.click('.explorer-rename-input');
  await ui.page.waitForTimeout(200);
  assert.ok(!(await ui.snapshot()).open.includes('preview'));
});

test('cada pestaña conserva su propia vista previa', async () => {
  await ui.page.evaluate(() => window.__mock.addDir('largo', { 'a.txt': 'línea\n'.repeat(500) }));
  await ui.run('cd largo');
  await eventually((s) => s.explorer.includes('a.txt'));
  await ui.page.click(folder('a.txt'));
  await ui.page.waitForSelector('#preview-content .hljs');
  await ui.page.evaluate(() => { document.getElementById('preview-content').scrollTop = 900; });
  await ui.page.click('#tab-new');
  await eventually((s) => s.tabs.length === 2 && !s.open.includes('preview'));
  await ui.page.click(folder('notas.md'));
  await eventually((s) => s.open.includes('preview'));

  await tabName(0).click();
  await eventually((s) => s.tabs[0].active && s.open.includes('preview'));
  assert.equal(await previewName(), 'a.txt');
  assert.equal(await ui.page.evaluate(() => document.getElementById('preview-content').scrollTop), 900);

  // Cerrarla aquí no cierra la de la otra pestaña.
  await ui.page.click('#preview-close');
  await eventually((s) => !s.open.includes('preview'));
  await tabName(1).click();
  await eventually((s) => s.open.includes('preview'));
  assert.equal(await previewName(), 'notas.md');

  await ui.page.keyboard.press('Control+w');
  await eventually((s) => s.tabs.length === 1 && !s.open.includes('preview'));
  await assertHealthy();
});

test('la vista previa se cierra al cambiar de carpeta', async () => {
  const closed = () => eventually((s) => !s.open.includes('preview'));
  const open = async (name) => { await ui.page.click(folder(name)); await eventually((s) => s.open.includes('preview')); };

  await open('notas.md');
  await ui.run('ls');   // un comando que no cambia de carpeta la deja abierta
  // Esperar el prompt nuevo: con el comando aún en curso, el clic no movería la terminal.
  await eventually((s) => s.prompts.length === 2 && s.terminal.at(-1).trim() === '❯');
  assert.ok((await ui.snapshot()).open.includes('preview'));
  await ui.page.click(folder('proyecto'));
  await closed();
  await eventually((s) => s.cwd.endsWith('/proyecto') && s.explorer.includes('README.md'));
  await open('README.md');
  await ui.run('cd ..');
  await closed();

  // Enfocar otro panel dividido, que está en otra carpeta, no la cierra.
  await eventually((s) => s.explorer.includes('notas.md'));
  await open('notas.md');
  await ui.page.click('#split-col-btn');
  await eventually((s) => s.panes === 2);
  await ui.run('cd proyecto');
  await eventually((s) => s.cwd.endsWith('/proyecto'));
  assert.ok((await ui.snapshot()).open.includes('preview'));
  await assertHealthy();
});

// Agrega archivos binarios a la carpeta inicial y abre uno con un clic.
async function openFixture(name, base64 = fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'base64')) {
  await ui.page.evaluate(([n, b]) => { window.__mock.addDir(n, b); dirCache.clear(); return loadDirectory('/home/demo'); }, [name, base64]);
  await ui.page.click(folder(name));
}
const drawn = (n) => ui.page.waitForSelector(`.preview-pdf-page:nth-child(${n}) canvas`, { timeout: 5000 });
const message = () => ui.page.textContent('.preview-unsupported', { timeout: 5000 });

test('la vista previa se cierra al eliminar su archivo o la carpeta que lo contiene', async () => {
  const remove = async (name) => {
    await ui.page.click(folder(name), { button: 'right' });
    await ui.page.click('.ctx-item[data-action="delete"]');
    await ui.page.click('.ocote-confirm-ok');
    await eventually((s) => !s.explorer.includes(name));
  };
  await ui.page.evaluate(() => window.__mock.addDir('caja', { src: { 'a.txt': 'a' }, 'src-viejo': { 'b.txt': 'b' } }));
  await ui.run('cd caja');
  await eventually((s) => s.explorer.includes('src-viejo'));

  // Eliminar otro elemento la deja abierta, aunque su nombre empiece igual.
  await ui.page.evaluate(() => window.openPreview(`${window.ocoteExplorerPath}/src-viejo/b.txt`, 'b.txt'));
  await remove('src');
  assert.equal(await previewName(), 'b.txt');
  assert.ok((await ui.snapshot()).open.includes('preview'));
  await remove('src-viejo');
  await eventually((s) => !s.open.includes('preview'));

  // El mismo archivo abierto en dos pestañas se cierra en las dos.
  await ui.run('cd ..');
  await eventually((s) => s.explorer.includes('notas.md'));
  await ui.page.click(folder('notas.md'));
  await eventually((s) => s.open.includes('preview'));
  await ui.page.click('#tab-new');
  await eventually((s) => s.tabs.length === 2 && s.explorer.includes('notas.md') && !s.open.includes('preview'));
  await ui.page.click(folder('notas.md'));
  await eventually((s) => s.open.includes('preview'));
  await remove('notas.md');
  await eventually((s) => !s.open.includes('preview'));
  await tabName(0).click();
  await eventually((s) => s.tabs[0].active);
  assert.ok(!(await ui.snapshot()).open.includes('preview'));
  await assertHealthy();
});

test('la vista previa muestra imágenes y avisa si no puede', async () => {
  await openFixture('foto.PNG', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
  await ui.page.waitForSelector('.preview-image img', { timeout: 3000 });
  assert.equal(await ui.page.evaluate(() => document.querySelector('.preview-image img').naturalWidth), 1);
  await openFixture('dibujo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle r="9"/></svg>').toString('base64'));
  await ui.page.waitForSelector('.preview-image img[src^="data:image/svg"]', { timeout: 3000 });
  await openFixture('dañada.jpg', 'eA==');
  assert.match(await message(), /No se pudo mostrar la imagen/);
  await assertHealthy();
});

test('la vista previa muestra un PDF y suelta las páginas al cambiar de pestaña', async () => {
  await openFixture('documento.pdf');
  await drawn(1);
  const pages = ui.page.locator('.preview-pdf-page');
  assert.equal(await pages.count(), 3);
  await pages.nth(2).scrollIntoViewIfNeeded();
  await drawn(3);
  // La página 2 es horizontal: conserva su proporción.
  const { width, height } = await pages.nth(1).boundingBox();
  assert.ok(width > height, `${width} x ${height}`);

  const scroll = () => ui.page.evaluate(() => document.getElementById('preview-content').scrollTop);
  const before = await scroll();
  await ui.page.click('#tab-new');
  await eventually((s) => s.tabs.length === 2 && !s.open.includes('preview'));
  await tabName(0).click();
  await drawn(3);
  assert.equal(await scroll(), before);
  await assertHealthy();
});

// La CSP bloqueaba el decodificador de JPEG 2000 y la página quedaba en blanco.
test('un PDF escaneado en JPEG 2000 no sale en blanco', async () => {
  await openFixture('escaneo-jpx.pdf');
  await drawn(1);
  const [r, g, b] = await ui.page.evaluate(() => {
    const canvas = document.querySelector('.preview-pdf-page canvas');
    return [...canvas.getContext('2d').getImageData(canvas.width / 2, 5, 1, 1).data];
  });
  assert.ok(r > 200 && g < 200 && b < 60, `${r},${g},${b}`);
});

test('un PDF con contraseña o dañado muestra un aviso', async () => {
  await openFixture('clave.pdf');
  assert.match(await message(), /protegido con contraseña/);
  await openFixture('roto.pdf', 'eA==');
  await ui.page.waitForFunction(() => /No se pudo mostrar el PDF/.test(document.querySelector('.preview-unsupported')?.textContent), null, { timeout: 5000 });
});

test('la vista previa parte las líneas largas de un RTF', async () => {
  const long = 'palabra '.repeat(80);
  await openFixture('nota.rtf', long);
  await ui.page.waitForSelector('#preview-content .hljs', { timeout: 3000 });
  const fits = () => ui.page.evaluate(() => { const p = document.getElementById('preview-content'); return p.scrollWidth <= p.clientWidth; });
  assert.ok(await fits());
  await openFixture('codigo.txt', long);
  await ui.page.waitForFunction(() => document.querySelector('#preview-filename').textContent === 'codigo.txt' && document.querySelector('#preview-content .hljs'));
  assert.ok(!(await fits()), 'el código conserva sus líneas');
});

test('la vista previa muestra un documento de Word al ancho del panel', async () => {
  await openFixture('contrato.docx');
  const pages = ui.page.locator('.preview-doc section.docx');   // Playwright atraviesa el shadow root
  await pages.first().waitFor({ timeout: 5000 });
  assert.equal(await pages.count(), 2);
  assert.match(await pages.first().textContent(), /Contrato de encordado.*señora Núñez.*Multifilamento/s);
  await ui.page.waitForFunction(() => document.querySelector('.preview-doc > div').shadowRoot.querySelector('img')?.naturalWidth === 900, null, { timeout: 3000 });
  // Las viñetas no dependen de la fuente Symbol.
  const css = await ui.page.evaluate(() => [...document.querySelector('.preview-doc > div').shadowRoot.querySelectorAll('style')].map((s) => s.textContent).join());
  assert.ok(css.includes('•') && !/[\uf000-\uf0ff]|\\f0/i.test(css));
  const page = await pages.first().boundingBox();
  const panel = await ui.page.locator('#preview-content').boundingBox();
  assert.ok(page.x > panel.x + 5 && page.x + page.width < panel.x + panel.width - 5, `${JSON.stringify(page)} en ${JSON.stringify(panel)}`);
  await openFixture('roto.docx', 'eA==');
  assert.match(await message(), /No se pudo mostrar el documento/);
  await assertHealthy();
});

test('la vista previa muestra las hojas de un archivo de Excel', async () => {
  const names = ['Órdenes', 'Vacía', 'Larga'];
  const sheets = [
    { names, first_row: 1, first_col: 25, truncated: false, rows: [['Cliente', 'Total'], ['<img src=x>', '350']] },
    { names, first_row: 0, first_col: 0, truncated: false, rows: [] },
    { names, first_row: 0, first_col: 0, truncated: true, rows: [['1', 'fila 1']] },
  ];
  await openFixture('ventas.xlsx', JSON.stringify(sheets));
  await ui.page.waitForSelector('.preview-sheet table', { timeout: 3000 });
  const table = () => ui.page.$$eval('.preview-sheet tr', (rows) => rows.map((r) => [...r.cells].map((c) => c.textContent)));
  assert.deepEqual(await table(), [['', 'Z', 'AA'], ['2', 'Cliente', 'Total'], ['3', '<img src=x>', '350']]);
  await ui.page.click('.preview-sheet-tab:nth-child(2)');
  await ui.page.waitForFunction(() => /Hoja vacía/.test(document.querySelector('.preview-sheet-body').textContent));
  await ui.page.click('.preview-sheet-tab:nth-child(3)');
  await ui.page.waitForFunction(() => /solo el principio.*fila 1/s.test(document.querySelector('.preview-sheet-body').textContent));
  await assertHealthy();
});

test('la vista previa ajusta todos los paneles divididos', async () => {
  await ui.page.click('#split-col-btn');
  await eventually((s) => s.panes === 2);
  const cols = () => ui.page.evaluate(() => window.TAB_MANAGER.getAllTabs().map(([, p]) => p.term.cols));
  // El panel nuevo se mide primero a medio acomodar; apilados, los dos terminan con el mismo ancho.
  await ui.page.waitForFunction(() => new Set(window.TAB_MANAGER.getAllTabs().map(([, p]) => p.term.cols)).size === 1);
  const before = await cols();
  await ui.page.click(folder('notas.md'));
  await ui.page.waitForTimeout(500);
  const after = await cols();
  assert.ok(after.every((c, i) => c < before[i]), `${before} → ${after}`);
});

test('Ctrl+F busca en la terminal y Escape cierra', async () => {
  await ui.run('echo aguja');
  await ui.page.keyboard.press('Control+f');
  await eventually((s) => s.open.includes('terminalSearch'));
  await ui.page.keyboard.type('aguja');
  await ui.page.keyboard.press('Enter');
  await ui.page.waitForFunction(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.getSelection() === 'aguja', null, { timeout: 3000 });
  await ui.page.keyboard.press('Escape');
  await eventually((s) => !s.open.includes('terminalSearch'));
});

// Lo que se ve de cada letra resaltada: color de fondo y de texto, como [r, g, b]. xterm pinta cada una en su span.
const matches = () => ui.page.evaluate(() => {
  const rgb = (color) => color.match(/[\d.]+/g).map(Number).slice(0, 3);
  return [...document.querySelectorAll('.xterm-rows span')]
    .filter((el) => el.style.backgroundColor)
    .map((el) => ({ bg: rgb(getComputedStyle(el).backgroundColor), fg: rgb(getComputedStyle(el).color), active: el.classList.contains('xterm-decoration-top') }));
});
const luminance = (rgb) => rgb.map((v) => v / 255)
  .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('Ctrl+F: el resultado actual destaca y se lee en los 8 temas', async () => {
  await ui.run('echo aguja');
  await ui.page.keyboard.press('Control+f');
  await ui.page.keyboard.type('aguja');
  const themes = await ui.page.evaluate(() => window.OCOTE_THEMES.getThemeList().map(({ id, bg }) => ({ id, bg })));
  assert.equal(themes.length, 8);
  for (const { id, bg } of themes) {
    // Cambia el tema con la búsqueda abierta: los resultados deben repintarse.
    const solid = await ui.page.evaluate((theme) => {
      localStorage.setItem('ocote_theme', theme);
      window.OCOTE_THEMES.applyTheme(theme);
      return window.OCOTE_THEMES.getSearchColors().activeBg;
    }, id);
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    let seen;
    for (let i = 0; i < 60; i++) {
      seen = await matches();
      if (seen.length === 10 && seen.some((m) => m.active && String(m.bg) === String(hex(solid)))) break;
      await ui.page.waitForTimeout(50);
    }
    const active = seen.filter((m) => m.active);
    const [other] = seen.filter((m) => !m.active);
    assert.ok(active.length === 5 && other, `${id}: ${JSON.stringify(seen)}`);
    assert.deepEqual(active[0].bg, hex(solid), id);
    assert.ok(contrast(active[0].bg, hex(bg)) >= 3, `${id}: el actual no destaca del fondo`);
    assert.ok(contrast(active[0].bg, other.bg) >= 2, `${id}: el actual se confunde con los demás`);
    for (const m of seen) assert.ok(contrast(m.bg, m.fg) >= 4.5, `${id}: texto ilegible ${contrast(m.bg, m.fg)}`);
  }
  await assertHealthy();
});

test('Ctrl+F: borrar el texto o cerrar quita los resaltados de todas las pestañas', async () => {
  await ui.run('echo aguja');
  await ui.page.keyboard.press('Control+f');
  await ui.page.keyboard.type('aguja');
  const marks = () => ui.page.locator('.xterm-decoration').count();
  const until = async (check) => {
    for (let i = 0; i < 60 && !check(await marks()); i++) await ui.page.waitForTimeout(50);
    assert.ok(check(await marks()), `resaltados: ${await marks()}`);
  };
  await until((n) => n > 0);
  await ui.page.fill('#tsb-input', '');
  await until((n) => n === 0);
  await ui.page.fill('#tsb-input', 'aguja');
  await until((n) => n > 0);
  await ui.page.click('#tab-new');
  await eventually((s) => s.tabs.length === 2);
  await ui.page.click('#tsb-close');
  await until((n) => n === 0);
  await assertHealthy();
});

test('Ctrl+F: volver a la terminal termina la búsqueda y se puede buscar otra cosa', async () => {
  const marks = () => ui.page.locator('.xterm-decoration').count();
  const until = async (check) => {
    for (let i = 0; i < 60 && !check(await marks()); i++) await ui.page.waitForTimeout(50);
    assert.ok(check(await marks()), `resaltados: ${await marks()}`);
  };
  await ui.run('echo aguja');
  await ui.run('echo pajar');
  await ui.page.keyboard.press('Control+f');
  await ui.page.keyboard.type('aguja');
  await until((n) => n > 0);

  // Lo que se escribe después en la terminal no es parte de la búsqueda.
  await ui.page.locator('.terminal-pane .xterm-screen').click();
  assert.ok(await marks() > 0, 'un clic para leer o copiar conserva los resaltados');
  await ui.page.keyboard.type('cd aguja');
  await eventually((s) => s.terminal.at(-1).includes('cd aguja'));
  await ui.page.waitForTimeout(400);   // el SearchAddon repite la búsqueda 200 ms después de cada texto
  assert.equal(await marks(), 0);

  // Ctrl+F con la barra abierta regresa a ella; escribir reemplaza lo anterior.
  await ui.page.keyboard.press('Control+f');
  await ui.page.waitForTimeout(400);
  assert.equal(await marks(), 0, 'no repite sola la búsqueda anterior');
  await ui.page.keyboard.type('pajar');
  assert.equal(await ui.page.inputValue('#tsb-input'), 'pajar');
  await until((n) => n > 0);
  await assertHealthy();
});

test('Ctrl+F no tapa los botones ni cambia el tamaño de la terminal', async () => {
  const buttons = ['#split-row-btn', '#split-col-btn', '#terminal-search-btn', '#tab-new', '#tab-new-shell'];
  const layout = () => ui.page.evaluate((ids) => {
    const box = (el) => el.getBoundingClientRect();
    const terminal = box(document.getElementById('terminal-container'));
    const bar = box(document.getElementById('terminal-search-bar'));
    const tab = box(document.querySelector('.terminal-tab.active'));
    const tabs = box(document.getElementById('tab-bar'));
    return {
      // Un botón está libre si el clic en su centro le llega a él.
      covered: [...ids, '#tsb-input', '#tsb-prev', '#tsb-next', '#tsb-close'].filter((id) => {
        const el = document.querySelector(id), r = box(el);
        if (!r.width) return ids.includes(id);
        return !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }),
      terminal: [terminal.y, terminal.height],
      overTerminal: bar.bottom > terminal.y,
      tabVisible: tab.left >= tabs.left - 1 && tab.left < tabs.right - 40,
    };
  }, buttons);

  for (let i = 0; i < 6; i++) await ui.page.keyboard.press('Control+t');
  await eventually((s) => s.tabs.length === 7);
  // Ancho inicial, ventana mínima, y ventana mínima con el explorador ancho.
  for (const [window, explorer, floats] of [[1100, 220, false], [700, 220, false], [700, 340, true]]) {
    await ui.page.setViewportSize({ width: window, height: 700 });
    await ui.page.evaluate((w) => { document.getElementById('explorer-panel').style.width = `${w}px`; }, explorer);
    await ui.page.waitForTimeout(400);
    const before = await layout();
    await ui.page.keyboard.press('Control+f');
    await ui.page.keyboard.type('no existe');
    await ui.page.waitForFunction(() => document.getElementById('tsb-count').textContent);
    await ui.page.waitForTimeout(250);
    const after = await layout();
    const where = `ventana ${window}, explorador ${explorer}`;
    assert.deepEqual(after.covered, [], where);
    assert.deepEqual(after.terminal, before.terminal, where);
    assert.equal(after.overTerminal, floats, where);
    if (!floats) assert.ok(after.tabVisible, `${where}: la pestaña activa quedó fuera de la vista`);
    await ui.page.keyboard.press('Escape');
  }
  await assertHealthy();
});

test('Configuración: las cuatro secciones abren y el tema se aplica', async () => {
  await ui.page.click('#settings-btn');
  for (const tab of ['general', 'shell', 'aliases', 'appearance']) {
    await ui.page.click(`.settings-tab-btn[data-tab="${tab}"]`);
    assert.ok(await ui.page.isVisible(`.settings-tab-content[data-tab="${tab}"]`), tab);
  }
  const accent = () => ui.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  const before = await accent();
  await ui.page.locator('#theme-grid > *').nth(3).click();
  assert.notEqual(await accent(), before);
  await ui.page.keyboard.press('Escape');
  await eventually((s) => !s.open.includes('settings'));
  await assertHealthy();
});

test('Estadísticas usa las fechas del historial aunque Ocote no haya registrado nada', async () => {
  await ui.page.click('#stats-btn');
  const card = ui.page.locator('#stats-card');
  await card.locator('.hour-bar.peak[title^="11:00"]').waitFor();
  const text = await card.innerText();
  assert.match(text, /Incluye 1\D?520 comandos de tu historial, desde el 2 de marzo de 2026/);
  assert.match(text, /320 comandos del historial no tienen fecha real y no aparecen en la gráfica/);
  assert.match(text, /143\s+días activos/);
  assert.doesNotMatch(text, /exitosos|con error/, 'sin registro propio no hay tasa de éxito');
  await ui.page.keyboard.press('Escape');
  await eventually((s) => !s.open.includes('stats'));
  await assertHealthy();
});

test('Estadísticas muestra el comando más lento en unidades legibles', async () => {
  for (const [secs, expected] of [[45, '45 s'], [125, '2 min 5 s'], [3600, '1 h'], [824964, '9 d 13 h']]) {
    await ui.page.evaluate((duration_secs) => Object.assign(window.__mock.state.stats, {
      log_total: 1, log_success: 1, slowest: { command: 'make', duration_secs },
    }), secs);
    await ui.page.click('#stats-btn');
    const card = ui.page.locator('.stat-mini--wide');
    await card.waitFor();
    assert.equal(await card.locator('.stat-mini-val').innerText(), expected);
    await ui.page.keyboard.press('Escape');
    await eventually((s) => !s.open.includes('stats'));
  }
  await assertHealthy();
});

test('Estadísticas sin fechas ni registro explica que aún no hay datos', async () => {
  await ui.page.evaluate(() => Object.assign(window.__mock.state.stats, {
    history_dated: 0, history_since: null, by_hour: Array(24).fill(0), active_days: 0,
  }));
  await ui.page.click('#stats-btn');
  await ui.page.locator('#stats-card .stats-empty-log').waitFor();
  assert.equal(await ui.page.locator('.stats-note, .hour-chart, .stats-mini-row').count(), 0);
  await assertHealthy();
});
