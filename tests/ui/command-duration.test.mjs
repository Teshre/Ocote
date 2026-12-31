// Duración de los comandos con shells reales: no incluye el tiempo que el prompt
// pasó esperando. Un `ls` tras días sin usar la terminal aparecía como el más lento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { openOcote } from './harness.mjs';

for (const shell of ['zsh', 'bash', 'fish', 'pwsh']) {
  const installed = !spawnSync(shell, ['--version']).error;
  test(`${shell} mide solo lo que tarda el comando`, {
    skip: !installed && !process.env.CI && `${shell} no está instalado`,
  }, async (t) => {
    const ui = await openOcote({ shell });
    t.after(() => ui.close());
    await ui.page.waitForFunction(() => window.TAB_MANAGER?.getAllTabs()[0]?.[1].term._ocotePromptReady);
    await ui.page.evaluate(() => {
      window.__durations = [];
      const original = window.TAB_MANAGER.onCommandFinished;
      window.TAB_MANAGER.onCommandFinished = (id, code, secs) => {
        window.__durations.push(secs);
        original(id, code, secs);
      };
    });
    const logged = () => ui.page.evaluate(() => window.__mock.state.calls
      .filter((c) => c.command === 'log_command').map((c) => c.args));
    const until = async (what, check) => {
      for (let i = 0; i < 100; i++) {
        const seen = await logged();
        if (check(seen)) return seen;
        await ui.page.waitForTimeout(100);
      }
      assert.fail(`${what}: ${JSON.stringify(await logged())}`);
    };

    await ui.page.waitForTimeout(4000); // prompt abierto sin usarse
    await ui.run('echo rapido');
    const [quick] = await until('registra echo', (l) => l.length === 1);
    assert.ok(quick.durationSecs <= 1, `echo duró ${quick.durationSecs} s`);

    await ui.run('sleep 3');
    const [, slow] = await until('registra sleep', (l) => l.length === 2);
    assert.ok(slow.durationSecs >= 3 && slow.durationSecs <= 4, `sleep 3 duró ${slow.durationSecs} s`);

    // Desde el historial no se registra, pero su duración decide las notificaciones.
    await ui.page.waitForTimeout(500);
    const before = await ui.page.evaluate(() => window.__durations.length);
    await ui.page.keyboard.press('ArrowUp');
    await ui.page.waitForTimeout(2500);
    await ui.page.keyboard.press('Enter');
    await ui.page.waitForFunction((n) => window.__durations.length > n && window.__durations.at(-1) > 0, before);
    const recalled = await ui.page.evaluate(() => window.__durations.at(-1));
    assert.ok(recalled >= 3 && recalled <= 4, `sleep 3 repetido duró ${recalled} s`);
    assert.deepEqual(ui.errors, []);
  });
}
