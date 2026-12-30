// Reglas que antes dependían de acordarse: textos, recursos, versión e historial de zsh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { repoRoot } from './harness.mjs';

const read = (file) => fs.readFileSync(path.join(repoRoot, file), 'utf8');
const tauri = (file) => JSON.parse(read(`src-tauri/${file}`));

function loadStrings() {
  const source = read('frontend/ui-i18n.js');
  const exposed = source.replace('window.I18N =', 'window.STRINGS = STRINGS; window.I18N =');
  assert.notEqual(exposed, source, 'cambió la forma en que ui-i18n.js expone I18N');
  const window = {};
  vm.runInNewContext(exposed, { window });
  return window.STRINGS;
}

test('los cinco idiomas tienen los mismos textos', () => {
  const strings = loadStrings();
  assert.deepEqual(Object.keys(strings).sort(), ['de', 'en', 'es', 'fr', 'pt']);
  const expected = Object.keys(strings.es).sort();
  for (const [lang, texts] of Object.entries(strings)) {
    const missing = expected.filter((key) => !(key in texts));
    const extra = Object.keys(texts).filter((key) => !(key in strings.es));
    assert.deepEqual({ lang, missing, extra }, { lang, missing: [], extra: [] });
  }
});

test('todo texto usado en index.html existe', () => {
  const { es } = loadStrings();
  const html = read('frontend/index.html');
  const used = [
    ...[...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/data-i18n-attr="([^"]+)"/g)]
      .flatMap((m) => m[1].split(';').map((rule) => rule.split(':')[1].trim())),
  ];
  assert.ok(used.length > 50);
  assert.deepEqual(used.filter((key) => !(key in es)), []);
});

test('pty.rs y los hooks usan la misma secuencia para abrir una carpeta', () => {
  const rust = read('src-tauri/src/pty.rs');
  const hook = (file) => read(`src-tauri/resources/shell/${file}`);
  assert.ok(rust.includes('"\\x1b[6731~"') && rust.includes('"\\x1b[24;2~"'));
  for (const file of ['prompt.zsh', 'bash-hook.bash', 'prompt.fish']) assert.match(hook(file), /\[6731~/, file);
  assert.match(hook('prompt.ps1'), /'Shift\+F12'/);
});

// Tauri REEMPLAZA la lista de recursos por plataforma, no la combina.
test('cada plataforma incluye todos los recursos comunes, y existen', () => {
  const common = tauri('tauri.conf.json').tauri.bundle.resources;
  for (const os_ of ['macos', 'linux', 'windows']) {
    const resources = tauri(`tauri.${os_}.conf.json`).tauri.bundle.resources;
    assert.deepEqual(common.filter((r) => !resources.includes(r)), [], os_);
    for (const resource of resources) {
      const target = path.join(repoRoot, 'src-tauri', resource.replace(/\/\*.*$/, ''));
      assert.ok(fs.existsSync(target), `${os_}: falta ${resource}`);
    }
  }
});

test('la versión coincide en Cargo.toml, Cargo.lock y tauri.conf.json', () => {
  const version = tauri('tauri.conf.json').package.version;
  assert.equal(read('src-tauri/Cargo.toml').match(/^version = "(.+)"/m)[1], version);
  assert.equal(read('src-tauri/Cargo.lock').match(/name = "ocote"\r?\nversion = "(.+)"/)[1], version);
});

// v0.5.6 y v0.5.7: zsh escribía .zsh_history dentro del .app y rompía la firma.
const hasZsh = spawnSync('zsh', ['--version']).status === 0;
test('zsh guarda el historial fuera de la app', {
  skip: !hasZsh && !process.env.CI && 'zsh no está instalado',
}, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocote-zsh-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const bundle = path.join(tmp, 'Ocote.app');
  const home = path.join(tmp, 'home');
  fs.cpSync(path.join(repoRoot, 'src-tauri/resources/shell'), bundle, { recursive: true });
  fs.mkdirSync(home);
  const before = fs.readdirSync(bundle).sort();
  const historyWith = (zshrc) => {
    fs.writeFileSync(path.join(home, '.zshrc'), zshrc);
    const result = spawnSync('zsh', ['-i', '-c', 'print -r -- "HISTFILE=$HISTFILE"; HISTSIZE=10 SAVEHIST=10; print -s prueba; fc -W'], {
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH, TERM: 'xterm-256color', HOME: home, ZDOTDIR: bundle, _OCOTE_ZDOTDIR: home,
        OCOTE_PROMPT_PRESET: 'pill', OCOTE_PROMPT_HOOK: path.join(bundle, 'prompt.zsh'),
        // macOS define HISTFILE en /etc/zshrc a partir de ZDOTDIR; Linux no.
        HISTFILE: path.join(bundle, '.zsh_history'),
      },
    });
    return result.stdout.match(/HISTFILE=(.*)/)?.[1];
  };
  assert.equal(historyWith(''), path.join(home, '.zsh_history'));
  const custom = path.join(home, 'mi_historial');
  assert.equal(historyWith(`HISTFILE="${custom}"\n`), custom, 'respeta el HISTFILE del usuario');
  assert.deepEqual(fs.readdirSync(bundle).sort(), before, 'zsh escribió dentro de la app');
});
