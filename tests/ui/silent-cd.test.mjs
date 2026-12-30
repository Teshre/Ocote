// Abrir una carpeta en el panel con shells reales: la terminal entra sin escribir `cd`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { openOcote } from './harness.mjs';

const folder = (name) => `.explorer-item[data-name="${name}"]`;

for (const shell of ['zsh', 'bash', 'fish', 'pwsh']) {
  const installed = !spawnSync(shell, ['--version']).error;
  test(`${shell} entra a la carpeta sin líneas nuevas ni historial`, {
    skip: !installed && !process.env.CI && `${shell} no está instalado`,
  }, async (t) => {
    const ui = await openOcote({ shell });
    t.after(() => ui.close());
    ui.page.setDefaultTimeout(5000);
    const until = async (what, check) => {
      let seen;
      for (let i = 0; i < 100; i++) {
        seen = await ui.snapshot();
        if (check(seen)) return seen;
        await ui.page.waitForTimeout(100);
      }
      assert.fail(`${what}\n${JSON.stringify(seen, null, 2)}`);
    };
    const chevrons = (s) => s.terminal.filter((line) => line.startsWith('❯')).length;

    // Un comando previo que falla: su resultado no debe perderse ni repetirse.
    await until('primer prompt', (s) => s.prompts.length === 1);
    await ui.run(shell === 'pwsh' ? 'Get-Item nada' : 'ls nada');
    const before = await until('prompt tras el comando', (s) => chevrons(s) === 2 && s.prompts.length === 2);
    const finished = () => ui.page.evaluate(() => window.__finished);
    await ui.page.evaluate(() => {
      window.__finished = 0;
      const original = window.TAB_MANAGER.onCommandFinished;
      window.TAB_MANAGER.onCommandFinished = (...args) => { window.__finished++; original(...args); };
    });

    // bash no puede conservar lo escrito a medias; los demás sí.
    const draft = shell === 'bash' ? '' : 'echo medias';
    await ui.page.keyboard.type(draft);
    await ui.page.click(folder('proyecto'));
    await until('entra a proyecto', (s) => s.cwd === '/home/demo/proyecto');
    await ui.page.click(folder('src'));
    await until('entra a src', (s) => s.cwd === '/home/demo/proyecto/src');
    await ui.page.click('.explorer-bc-segment[data-path="/home/demo"]');
    await until('regresa', (s) => s.cwd === '/home/demo');
    await ui.page.click(folder('Café Divergente'));
    const s = await until('entra a una carpeta con acento y espacio',
      (x) => x.cwd === '/home/demo/Café Divergente' && x.terminal.at(-1).startsWith(`❯ ${draft}`.trim()));

    assert.equal(s.terminal.length, before.terminal.length, s.terminal.join('\n'));
    assert.deepEqual(s.terminal.slice(0, -2), before.terminal.slice(0, -2));
    assert.match(s.terminal.at(-2), /Café Divergente/);
    assert.doesNotMatch(s.terminal.at(-2), /src/);
    assert.equal(s.prompts.length, 2);
    if (shell !== 'fish') assert.equal(await finished(), 0, 'no terminó ningún comando');

    // La terminal quedó usable y en la carpeta correcta.
    if (draft) await ui.page.keyboard.press('Enter'); else await ui.run('echo medias');
    await until('ejecuta lo escrito', (x) => x.terminal.includes('medias'));
    await ui.run('pwd');
    await until('pwd', (x) => x.terminal.some((line) => /^\/.*\/Café Divergente$/.test(line)));
    await ui.run(shell === 'pwsh' ? 'Get-History' : 'history');
    const after = await until('historial', (x) => x.terminal.filter((l) => /pwd/.test(l)).length >= 2);
    assert.ok(!after.terminal.some((line) => /_ocote_cd|\bcd\b/.test(line)), after.terminal.join('\n'));
    assert.deepEqual(ui.errors, []);
  });
}
