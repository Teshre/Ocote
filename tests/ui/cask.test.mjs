// Pruebas de scripts/update-cask.sh, que escribe la versión en el cask de Homebrew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../../scripts/update-cask.sh', import.meta.url));
const CASK = `cask "ocote" do
  version "1.0.2"
  sha256 "${'a'.repeat(64)}"

  url "https://github.com/Teshre/Ocote/releases/download/v#{version}/Ocote_#{version}_aarch64.dmg"
  app "Ocote.app"
end
`;

function run(tag, { cask = CASK, dmg = 'contenido del dmg' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ocote-cask-'));
  const caskPath = join(dir, 'ocote.rb');
  const dmgPath = join(dir, 'ocote.dmg');
  writeFileSync(caskPath, cask);
  writeFileSync(dmgPath, dmg);
  const { status } = spawnSync('bash', [SCRIPT, tag, dmgPath, caskPath]);
  return { status, cask: readFileSync(caskPath, 'utf8') };
}

test('cambia solo la versión y el sha256', () => {
  const sha = createHash('sha256').update('contenido del dmg').digest('hex');
  const result = run('v1.0.10');
  assert.equal(result.status, 0);
  assert.equal(result.cask, CASK.replace('"1.0.2"', '"1.0.10"').replace('a'.repeat(64), sha));
});

test('no regresa a una versión anterior', () => {
  const cask = CASK.replace('1.0.2', '1.0.10');
  assert.deepEqual(run('v1.0.9', { cask }), { status: 0, cask });
});

test('falla sin tocar el cask si la versión o el .dmg no son válidos', () => {
  for (const [tag, options] of [['v1.1.0-beta', {}], ['v1.1.0"; x', {}], ['v1.1.0', { dmg: '' }]]) {
    assert.deepEqual(run(tag, options), { status: 1, cask: CASK });
  }
});

test('falla si el cask cambió de formato', () => {
  assert.equal(run('v1.1.0', { cask: 'cask "ocote" do\nend\n' }).status, 1);
});
