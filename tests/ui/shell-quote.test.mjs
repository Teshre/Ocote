// Los shells reales deben leer cualquier ruta como texto y entrar a esa carpeta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './harness.mjs';

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(repoRoot, 'frontend/shell-quote.js'), 'utf8'), { window });
const { quote } = window.OCOTE_SHELL;

const NAMES = [
  'Café Divergente', '$(touch PWNED)', '`touch PWNED`', "it's; touch PWNED", "a\\'; touch PWNED; '",
  'termina en \\', '"; touch PWNED; "', '\u2019; touch PWNED; \u2018', '$HOME !! & | *',
];
// PowerShell usa \\ como separador y * como comodín en cd, así que ahí se comprueba
// que lea la ruta tal cual, no que entre.
const enter = (quoted) => `cd ${quoted}; /bin/pwd`;
const echo = (quoted) => `[Console]::Out.Write(${quoted})`;
const SHELLS = {
  zsh: ['zsh', ['-f', '-c'], enter],
  bash: ['bash', ['--norc', '-c'], enter],
  fish: ['fish', ['--no-config', '-c'], enter],
  pwsh: ['pwsh', ['-NoProfile', '-Command'], echo],
};

for (const [id, [bin, args, script]] of Object.entries(SHELLS)) {
  const installed = !spawnSync(bin, ['--version']).error;
  test(`${id} lee nombres peligrosos como texto, sin ejecutar nada`, {
    skip: !installed && !process.env.CI && `${bin} no está instalado`,
  }, (t) => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ocote-quote-')));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    for (const name of NAMES) {
      const dir = path.join(root, name);
      fs.mkdirSync(dir);
      const result = spawnSync(bin, [...args, script(quote(dir, id))], { cwd: root, encoding: 'utf8' });
      assert.equal(result.stdout.trimEnd(), dir, `${name}: ${result.stderr}`);
      assert.deepEqual(fs.readdirSync(dir), [], name);
      assert.ok(!fs.existsSync(path.join(root, 'PWNED')), name);
    }
  });
}

test('una ruta con caracteres de control se rechaza', () => {
  for (const c of ['\x03', '\r', '\n', '\x1b', '\x7f']) assert.equal(quote(`/a${c}b`, 'zsh'), null);
});
