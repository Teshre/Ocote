// Pegar varias líneas: aviso solo donde se ejecutarían sin presionar Enter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { openOcote } from './harness.mjs';

const dialog = '.ocote-confirm-detail';
const TWO = 'echo uno\necho dos';

async function open(t, options) {
  const ui = await openOcote(options);
  t.after(() => ui.close());
  ui.page.setDefaultTimeout(5000);
  return Object.assign(ui, {
    paste: (text) => ui.page.evaluate((value) => {
      const { term } = window.TAB_MANAGER.getTab(window.ocoteActiveShellId);
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', value);
      term.focus();
      term.textarea.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    }, text),
    typed: async () => (await ui.mock()).writes.map((w) => w.input).join(''),
    warned: () => ui.page.locator(dialog).isVisible(),
    until: async (line) => {
      let seen;
      for (let i = 0; i < 80; i++) {
        seen = (await ui.snapshot()).terminal;
        if (seen.includes(line)) return seen;
        await ui.page.waitForTimeout(100);
      }
      assert.fail(`No apareció "${line}":\n${seen.join('\n')}`);
    },
  });
}

test('el aviso muestra el texto; Escape y Cancelar no pegan, Enter pega', async (t) => {
  const ui = await open(t);
  await ui.paste(TWO);
  assert.equal(await ui.page.textContent(dialog), TWO);
  await ui.page.keyboard.press('Escape');
  assert.equal(await ui.warned(), false);

  await ui.paste(TWO);
  await ui.page.keyboard.press('Shift+Tab');   // a Cancelar
  await ui.page.keyboard.press('Enter');
  assert.equal(await ui.warned(), false);
  assert.equal(await ui.typed(), '');

  await ui.paste(TWO);
  await ui.page.keyboard.press('Enter');
  await ui.until('uno');
  assert.equal(await ui.typed(), 'echo uno\recho dos');
  await ui.page.keyboard.press('Enter');       // el teclado volvió a la terminal
  await ui.until('dos');
  assert.deepEqual(ui.errors, []);
});

test('una línea se pega sin aviso, salvo que termine con un salto', async (t) => {
  const ui = await open(t);
  await ui.paste('echo uno');
  assert.equal(await ui.warned(), false);
  assert.equal(await ui.typed(), 'echo uno');
  await ui.paste('\r\n');
  assert.equal(await ui.warned(), true);
});

test('el aviso se quita en Configuración y la elección se conserva', async (t) => {
  const ui = await open(t);
  await ui.page.click('#settings-btn');
  assert.equal(await ui.page.isChecked('#toggle-paste-warning'), true);
  await ui.page.click('label:has(#toggle-paste-warning)');
  await ui.page.keyboard.press('Escape');
  await ui.paste(TWO);
  assert.equal(await ui.warned(), false);
  assert.equal(await ui.typed(), 'echo uno\recho dos');
  assert.equal(await ui.page.evaluate(() => localStorage.getItem('ocote_paste_warning')), 'false');
});

// Ctrl+V con el portapapeles del navegador. ^V es lo que recibe el shell cuando no pega Ocote.
async function ctrlV(t, { platform, shellId, before }) {
  const ui = await open(t, { platform, storage: { ocote_default_shell: JSON.stringify({ id: shellId }) } });
  await ui.page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await ui.page.evaluate((text) => navigator.clipboard.writeText(text), TWO);
  await ui.page.waitForFunction(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term._ocotePromptReady);
  if (before) { await ui.run(before); await ui.page.waitForTimeout(200); }
  const start = (await ui.typed()).length;
  await ui.page.evaluate(() => window.TAB_MANAGER.getTab(window.ocoteActiveShellId).term.focus());
  await ui.page.keyboard.press('Control+v');
  await ui.page.waitForTimeout(300);
  return { warned: await ui.warned(), sent: (await ui.typed()).slice(start) };
}

test('Ctrl+V en Windows avisa; en el prompt de PowerShell pega PowerShell', async (t) => {
  const platform = 'Win32';
  assert.deepEqual(await ctrlV(t, { platform, shellId: 'bash' }), { warned: true, sent: '' });
  assert.deepEqual(await ctrlV(t, { platform, shellId: 'pwsh' }), { warned: false, sent: '\x16' });
  // Un programa abierto desde PowerShell (Python, ssh) no sabe pegar con ^V.
  assert.deepEqual(await ctrlV(t, { platform, shellId: 'powershell', before: 'tui' }), { warned: true, sent: '' });
});

test('Ctrl+V en Linux sigue siendo del shell', async (t) => {
  assert.deepEqual(await ctrlV(t, { platform: 'Linux x86_64', shellId: 'bash' }), { warned: false, sent: '\x16' });
});

// `block`: el shell recibe todo junto y espera Enter.
const SHELLS = [
  { shell: 'zsh', block: true },
  { shell: 'fish', block: true },
  { shell: 'bash', block: true, setup: "bind 'set enable-bracketed-paste on'" },
  // Como el bash 3.2 de macOS, que no conoce el pegado en bloque.
  { shell: 'bash', block: false, setup: "bind 'set enable-bracketed-paste off'" },
  { shell: 'pwsh', block: false },
];
for (const { shell, block, setup } of SHELLS) {
  const installed = !spawnSync(shell, ['--version']).error;
  test(`${shell} ${block ? 'espera Enter sin aviso' : 'sin pegado en bloque avisa antes'}`, {
    skip: !installed && !process.env.CI && `${shell} no está instalado`,
  }, async (t) => {
    const ui = await open(t, { shell });
    if (setup) { await ui.run(setup); await ui.run('echo listo'); await ui.until('listo'); }

    // Mientras corre un comando el shell apaga el pegado en bloque; vuelve con el prompt.
    const ready = () => ui.page.waitForFunction((on) => {
      const { term } = window.TAB_MANAGER.getTab(window.ocoteActiveShellId);
      return term._ocotePromptReady && term.modes.bracketedPasteMode === on;
    }, block);
    await ready();
    await ui.paste(TWO);
    if (!block) {
      assert.equal(await ui.warned(), true);
      await ui.page.waitForTimeout(500);
      assert.ok(!(await ui.snapshot()).terminal.includes('uno'), 'nada se ejecuta antes de aceptar');
      await ui.page.keyboard.press('Enter');
      await ui.until('uno');
      return;
    }
    assert.equal(await ui.warned(), false);
    await ui.page.waitForTimeout(500);
    assert.ok(!(await ui.snapshot()).terminal.includes('uno'), 'espera Enter');
    await ui.page.keyboard.press('Enter');
    await ui.until('uno');
    await ui.until('dos');
    await ready();

    // Teclas ocultas que cerrarían o cancelarían el bloque.
    for (const [i, key] of ['\x1b[201~', '\x03'].entries()) {
      await ui.paste(`echo "a${key}"\necho oculto${i}\n`);
      assert.equal(await ui.warned(), false);
      await ui.page.waitForTimeout(500);
      assert.ok(!(await ui.snapshot()).terminal.includes(`oculto${i}`), JSON.stringify(key));
      await ui.page.keyboard.press('Enter');
      await ui.until(`oculto${i}`);
      await ready();
    }
  });
}
