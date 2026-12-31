// mock-backend.js — Backend simulado de Ocote. Corre DENTRO de la página, antes
// que cualquier script del frontend, y reemplaza window.__TAURI__.
//
// Imita solo lo que el frontend observa del backend real:
//   - comandos de Tauri (invoke) sobre un sistema de archivos en memoria
//   - un shell mínimo que emite las mismas secuencias OSC que prompt.zsh
//   - la regla de seguridad de fs_explorer.rs: nada fuera del cwd del shell ni de la
//     carpeta abierta en el panel
//
// NO es un shell real. Si una función depende del PTY, de zsh o de la ventana
// nativa, esta simulación no la demuestra.

(() => {
  const HOME = '/home/demo';
  const ESC = '\x1b';
  const BEL = '\x07';

  // Directorio = objeto; archivo = string con su contenido.
  const tree = {
    'Café Divergente': { 'menú.md': '# Menú\n\nCafé de olla\n' },
    proyecto: {
      src: { 'main.rs': 'fn main() {\n    println!("hola");\n}\n' },
      informes: {
        'Monitoreo_de_medios_2026_enero.xlsx': '', 'Monitoreo_de_medios_2026_febrero.xlsx': '',
        'script.py': 'print("hola")\n',
      },
      'Cargo.toml': '[package]\nname = "demo"\n',
      'README.md': '# Demo\n',
    },
    'notas.md': '# Notas\n\nProbar Ocote.\n',
  };

  const ckb = [
    ['git', 'Control de versiones'],
    ['grep', 'Busca texto en archivos'],
    ['ls', 'Lista archivos y carpetas'],
    ['cd', 'Cambia de carpeta'],
  ].map(([name, description]) => ({
    name, description, category: 'demo', flags: [], examples: [], related: [],
  }));

  const listeners = {};
  const shells = new Map();   // id → { cwd, registeredCwd, line, branch }
  let nextShell = 1;

  // Lo que las pruebas y la CLI consultan desde afuera.
  const state = { calls: [], writes: [], silentCds: [], rejected: [], unknown: [] };
  // Historial con fechas y nada registrado por Ocote: el primer uso de quien ya
  // tenía EXTENDED_HISTORY. Las pruebas cambian lo que necesiten.
  state.stats = {
    history_total: 1840, history_unique: 412, shell: 'zsh',
    history_dated: 1520, history_since: '2026-03-02',
    top_programs: [{ name: 'git', count: 640 }, { name: 'cd', count: 310 }, { name: 'ls', count: 205 }],
    top_commands: [{ name: 'git status', count: 280 }, { name: 'ls', count: 150 }],
    log_total: 0, log_success: 0, log_error: 0, slowest: null,
    by_hour: [12, 0, 0, 0, 0, 0, 0, 20, 65, 130, 180, 210, 150, 60, 90, 170, 195, 120, 60, 30, 14, 8, 4, 2],
    active_days: 143,
  };

  const emit = (event, payload) =>
    (listeners[event] || []).forEach((cb) => cb({ event, payload }));
  const out = (id, data) => emit('pty-output', { shell_id: id, data });

  function lookup(path) {
    if (path === HOME) return tree;
    if (!path.startsWith(HOME + '/')) return undefined;
    return path.slice(HOME.length + 1).split('/')
      .reduce((n, part) => (n && typeof n === 'object' ? n[part] : undefined), tree);
  }
  const isDir = (node) => node !== null && typeof node === 'object';
  const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
  const nameOf = (path) => path.slice(path.lastIndexOf('/') + 1);

  // Misma regla que validate_path_in_roots en fs_explorer.rs.
  function guard(command, path, shellId) {
    const sh = shells.get(shellId);
    const root = sh?.registeredCwd || HOME;
    if ([root, sh?.explorerDir].some((r) => r && (path === r || path.startsWith(r + '/')))) return;
    const error = `Operación fuera del directorio permitido: '${path}' no está dentro de '${root}'`;
    state.rejected.push({ command, path, root });
    throw error;
  }

  // Prompt redibujado en su lugar, como hacen los hooks al abrir una carpeta
  // desde el panel: sin 133 D y conservando lo escrito.
  function repaint(id) {
    const sh = shells.get(id);
    const cwd = sh.cwd.replace(HOME, '~');
    const meta = JSON.stringify({ cwd, branch: sh.branch, dirty: 0, time: '12:00', exit: 0 });
    out(id, `${ESC}]6731;prompt;${meta}${BEL}${ESC}[A\r${ESC}[J${cwd} ${sh.branch}\r\n❯ ${ESC}]133;A${BEL}${sh.line}`);
  }

  function prompt(id, exit = 0) {
    const sh = shells.get(id);
    if (!sh) return;
    const cwd = sh.cwd.replace(HOME, '~');
    const meta = JSON.stringify({ cwd, branch: sh.branch, dirty: 0, time: '12:00', exit });
    out(id, `${ESC}]133;D;${exit}${BEL}${ESC}]6731;prompt;${meta}${BEL}`
      + `${cwd} ${sh.branch}\r\n❯ ${ESC}]133;A${BEL}`);
  }

  function unquote(arg) {
    if (/^'.*'$/s.test(arg)) return arg.slice(1, -1).replace(/'\\(['\\])'/g, '$1');
    if (/^".*"$/s.test(arg)) return arg.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
    return arg.replace(/\\(.)/g, '$1');
  }

  function run(id, line) {
    const sh = shells.get(id);
    const [cmd] = line.split(/\s+/);
    const arg = line.slice(cmd.length).trim();
    if (!line) return prompt(id);
    if (cmd === 'cd') {
      let target = unquote(arg || '~');
      if (target === '..') target = parentOf(sh.cwd);
      else if (target === '~' || target.startsWith('~/')) target = HOME + target.slice(1);
      else if (!target.startsWith('/')) target = `${sh.cwd}/${target}`;
      if (!isDir(lookup(target))) {
        out(id, `cd: no existe: ${target}\r\n`);
        return prompt(id, 1);
      }
      sh.cwd = target;
      return prompt(id);
    }
    if (cmd === 'ls') {
      out(id, `${Object.keys(lookup(sh.cwd)).join('  ')}\r\n`);
      return prompt(id);
    }
    if (cmd === 'echo') { out(id, `${unquote(arg)}\r\n`); return prompt(id); }
    if (cmd === 'false') return prompt(id, 1);
    if (cmd === 'lines') {
      for (let i = 1; i <= Number(arg || 100); i++) out(id, `línea ${i}\r\n`);
      return prompt(id);
    }
    if (cmd === 'clear') { out(id, `${ESC}[2J${ESC}[H`); return prompt(id); }
    // `tui` entra al buffer alternativo, como vim. Se sale con la tecla q.
    if (cmd === 'tui') { sh.tui = true; return out(id, `${ESC}[?1049h${ESC}[HTUI simulada`); }
    out(id, `${cmd}: comando no simulado\r\n`);
    return prompt(id, 127);
  }

  function type(id, input) {
    const sh = shells.get(id);
    for (const ch of input) {
      if (sh.tui) {
        if (ch === 'q') { sh.tui = false; out(id, `${ESC}[?1049l`); prompt(id); }
        continue;
      }
      if (ch === '\r') { const line = sh.line.trim(); sh.line = ''; out(id, '\r\n'); run(id, line); }
      else if (ch === '\x15') { out(id, '\b \b'.repeat(sh.line.length)); sh.line = ''; }
      else if (ch === '\x08' || ch === '\x7f') { if (sh.line) { sh.line = sh.line.slice(0, -1); out(id, '\b \b'); } }
      else if (ch >= ' ') { sh.line += ch; out(id, ch); }
    }
  }

  function search(base, query) {
    const found = [];
    const walk = (node, path) => {
      for (const [name, child] of Object.entries(node)) {
        const full = `${path}/${name}`;
        if (name.toLowerCase().includes(query.toLowerCase())) {
          found.push({ name, path: full, relative_path: full.slice(base.length + 1), is_dir: isDir(child) });
        }
        if (isDir(child)) walk(child, full);
      }
    };
    walk(lookup(base), base);
    return found;
  }

  const commands = {
    create_shell: ({ rows, cols, prompt: preset, shell }) => {
      const id = `mock-${nextShell++}`;
      shells.set(id, { cwd: HOME, registeredCwd: null, line: '', branch: 'main', rows, cols, preset, shell });
      // El shell real tarda en pintar su primer prompt; el frontend necesita
      // ese margen para registrar el pane.
      if (window.__realShell) window.__realShell.start(id, rows, cols, preset);
      else setTimeout(() => prompt(id), 100);
      return id;
    },
    cd_shell: ({ shellId, path }) => {
      const sh = shells.get(shellId);
      if (sh.tui || sh.noSilentCd) return false;
      state.silentCds.push(path);
      if (window.__realShell) window.__realShell.cd(shellId, path);
      else setTimeout(() => { if (isDir(lookup(path))) sh.cwd = path; repaint(shellId); }, 50);
      return true;
    },
    write_to_shell: ({ shellId, input }) => { state.writes.push({ shellId, input });
      if (window.__realShell) window.__realShell.write(shellId, input);
      else type(shellId, input);
    },
    resize_pty: ({ shellId, rows, cols }) => { Object.assign(shells.get(shellId) || {}, { rows, cols }); },
    get_shell_cwd: ({ shellId }) => {
      if (!shells.has(shellId)) throw `Shell ${shellId} no encontrado`;
      return shells.get(shellId).cwd;
    },
    // La espera hace visible la carrera `cd` → explorador si alguien cambia el orden.
    set_shell_cwd: async ({ shellId, cwd }) => {
      await new Promise((r) => setTimeout(r, 30));
      if (shells.has(shellId)) shells.get(shellId).registeredCwd = cwd.replace(/^~/, HOME);
    },
    set_explorer_dir: async ({ shellId, path }) => {
      await new Promise((r) => setTimeout(r, 30));
      if (shells.has(shellId)) shells.get(shellId).explorerDir = path;
    },
    close_shell: ({ shellId }) => { shells.delete(shellId); },
    get_home_directory: () => HOME,
    list_directory: ({ path, shellId }) => {
      guard('list_directory', path, shellId);
      const node = lookup(path);
      if (!isDir(node)) throw `No es un directorio: ${path}`;
      return Object.entries(node)
        .map(([name, child]) => ({ name, path: `${path}/${name}`, is_dir: isDir(child), size: 0 }))
        .sort((a, b) => b.is_dir - a.is_dir || a.name.localeCompare(b.name));
    },
    git_status: () => ({}),
    // El contenido de un archivo binario se agrega ya en base64.
    read_file_base64: ({ path, shellId }) => { guard('read_file_base64', path, shellId); return lookup(path); },
    // Una hoja de cálculo se agrega como el JSON de sus hojas ya leídas.
    read_spreadsheet: ({ path, sheet, shellId }) => { guard('read_spreadsheet', path, shellId); return JSON.parse(lookup(path))[sheet]; },
    read_text_file: ({ path, shellId }) => { guard('read_text_file', path, shellId); return lookup(path); },
    create_file: ({ path, shellId }) => { guard('create_file', path, shellId); lookup(parentOf(path))[nameOf(path)] = ''; },
    create_directory: ({ path, shellId }) => { guard('create_directory', path, shellId); lookup(parentOf(path))[nameOf(path)] = {}; },
    delete_item: ({ path, shellId }) => { guard('delete_item', path, shellId); delete lookup(parentOf(path))[nameOf(path)]; },
    delete_item_recursive: ({ path, shellId }) => { guard('delete_item_recursive', path, shellId); delete lookup(parentOf(path))[nameOf(path)]; },
    count_dir_entries: ({ path }) => Object.keys(lookup(path)).length,
    search_files: ({ base, query, shellId }) => { guard('search_files', base, shellId); return search(base, query); },
    get_suggestions: ({ prefix }) => ckb.filter((c) => c.name.startsWith(prefix)),
    get_command_info: ({ name }) => ckb.find((c) => c.name === name) || null,
    detect_context: () => ({ label: '', suggestions: [] }),
    detect_shells: () => [
      { id: 'zsh', name: 'zsh', path: '/bin/zsh', available: true, is_login_shell: true },
      { id: 'bash', name: 'bash', path: '/bin/bash', available: true, is_login_shell: false },
    ],
    get_aliases: () => [],
    get_workspaces: () => [],
    get_shell_config: () => ({
      env_vars: [], path_dirs: [],
      prefs: { history_size: 0, no_duplicate_history: false, autocd: false, share_history: false, timestamps_history: false },
      init: { sh: '', fish: '', ps1: '' },
    }),
    preview_shell_config: () => ({ sh: '', fish: '', ps1: '' }),
    log_command: () => null,
    get_stats: () => state.stats,
    save_aliases: () => null,
    save_shell_config: () => null,
    save_workspaces: () => null,
    send_notification: () => null,
    set_app_icon: () => null,
  };

  // Un comando sin simular falla en voz alta: así una función nueva obliga a
  // decidir qué debe responder el backend.
  async function invoke(command, args = {}) {
    state.calls.push({ command, args });
    if (!commands[command]) {
      state.unknown.push(command);
      throw `[mock] comando sin simular: ${command}`;
    }
    return commands[command](args);
  }

  window.__TAURI__ = {
    invoke,
    tauri: { invoke },
    event: {
      listen: async (event, cb) => {
        (listeners[event] ||= []).push(cb);
        return () => { listeners[event] = listeners[event].filter((x) => x !== cb); };
      },
    },
    window: { appWindow: {} },
  };

  window.__mock = {
    state,
    out,
    prompt,
    // El shell deja de aceptar carpetas en silencio, como con un programa corriendo.
    blockCd: (id, blocked) => { shells.get(id).noSilentCd = blocked; },
    setBranch: (id, branch) => { shells.get(id).branch = branch; },
    addDir: (name, content = {}) => { tree[name] = content; },
  };
})();
