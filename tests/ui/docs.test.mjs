// CLAUDE.md se carga en cada tarea: debe seguir corto y llevar a guías que existan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from './harness.mjs';

const guidesDir = path.join(repoRoot, 'docs/guias');
const claude = fs.readFileSync(path.join(repoRoot, 'CLAUDE.md'), 'utf8');
const guides = fs.readdirSync(guidesDir);

test('CLAUDE.md no pasa de 120 líneas', () => {
  const lines = claude.trimEnd().split('\n').length;
  assert.ok(lines <= 120, `tiene ${lines}: mueve el detalle a docs/guias/`);
});

test('CLAUDE.md enlaza todas las guías', () => {
  const missing = guides.filter((file) => !claude.includes(`(docs/guias/${file})`));
  assert.deepEqual(missing, []);
});

test('los enlaces de CLAUDE.md y las guías existen', () => {
  const files = ['CLAUDE.md', ...guides.map((file) => `docs/guias/${file}`)];
  const broken = files.flatMap((file) => {
    const full = path.join(repoRoot, file);
    return [...fs.readFileSync(full, 'utf8').matchAll(/\]\(([^)#:\s]+)(?:#[^)]*)?\)/g)]
      .filter(([, target]) => !fs.existsSync(path.resolve(path.dirname(full), target)))
      .map(([, target]) => `${file}: ${target}`);
  });
  assert.deepEqual(broken, []);
});
