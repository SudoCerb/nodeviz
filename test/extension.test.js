'use strict';
// Loads extension.js with a fake `vscode` module and drives the webview message
// handler, to catch wiring mistakes that the pure model tests cannot see.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

function makeVscode(wsRoot, answers) {
  const posted = [];
  const warnings = [];
  const handlers = { panels: [], configuration: [] };
  const settings = { projectPath: '', confirmFileEdits: true, openCreatedFile: true, openOnStartup: true };
  const commands = {};
  const emitter = () => () => ({ dispose() {} });
  const vscode = {
    Uri: {
      file: (p) => ({ fsPath: p, toString: () => 'file://' + p }),
      joinPath: (u, ...parts) => ({ fsPath: path.join(u.fsPath, ...parts) }),
    },
    ViewColumn: { One: 1, Two: 2, Beside: -2 },
    StatusBarAlignment: { Left: 1, Right: 2 },
    ConfigurationTarget: { Global: 1 },
    workspace: {
      workspaceFolders: [{ uri: { fsPath: wsRoot } }],
      textDocuments: [],
      getConfiguration: () => ({
        get: (k, fallback) => settings[k] === undefined ? fallback : settings[k],
        update: async () => {},
      }),
      createFileSystemWatcher: (glob) => {
        const w = {
          onDidCreate(fn) { w.create = fn; },
          onDidChange(fn) { w.change = fn; },
          onDidDelete(fn) { w.delete = fn; },
          dispose() {},
        };
        handlers.watchers = { ...(handlers.watchers || {}), [glob]: w };
        return w;
      },
      onDidChangeWorkspaceFolders: emitter(),
      onDidRenameFiles: (fn) => {
        handlers.rename = fn;
        return { dispose() {} };
      },
      onDidChangeConfiguration: (fn) => { handlers.configuration.push(fn); return { dispose() {} }; },
    },
    window: {
      activeTextEditor: null,
      createStatusBarItem: () => {
        handlers.status = { shown: false, show() { handlers.status.shown = true; }, dispose() {} };
        return handlers.status;
      },
      onDidChangeActiveTextEditor: emitter(),
      showInputBox: async (opts) => {
        const v = answers.shift();
        if (opts.validateInput && v) {
          const err = opts.validateInput(v);
          if (err) throw new Error('validation: ' + err);
        }
        return v;
      },
      showQuickPick: async (items) => items[0],
      showInformationMessage: async (msg, opts, ...buttons) => (typeof opts === 'object' ? buttons[0] : undefined),
      showWarningMessage: (m, ...buttons) => {
        warnings.push(m);
        return Promise.resolve(buttons.includes('Update refs') ? 'Update refs' : undefined);
      },
      showErrorMessage: (m) => warnings.push('ERR ' + m),
      setStatusBarMessage: () => {},
      onDidChangeWindowState: (fn) => {
        handlers.windowState = fn;
        return { dispose() {} };
      },
      createTerminal: (opts) => {
        const term = { opts, sent: [], shown: 0, exitStatus: undefined, sendText(t) { term.sent.push(t); }, show() { term.shown += 1; } };
        handlers.terminals = (handlers.terminals || []).concat(term);
        return term;
      },
      showTextDocument: async (uri, opts = {}) => posted.push({ opened: uri.fsPath, viewColumn: opts.viewColumn }),
      tabGroups: { all: [{}, {}] },
      createWebviewPanel: (type, title, showOptions, options) => {
        const panel = {
          type, title, showOptions, options, viewColumn: showOptions.viewColumn,
          webview: handlers.webview,
          reveal() { panel.revealed = (panel.revealed || 0) + 1; },
          onDidChangeViewState(fn) { panel.viewState = fn; },
          onDidDispose() {},
        };
        handlers.panels.push(panel);
        return panel;
      },
    },
    commands: {
      executeCommand: async (id) => posted.push({ command: id }),
      registerCommand: (id, fn) => {
        commands[id] = fn;
        return { dispose() {} };
      },
    },
  };
  return { vscode, posted, warnings, handlers, commands, settings };
}

test('extension activates, renders HTML and handles canvas messages', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeviz-ext-'));
  fs.writeFileSync(path.join(root, 'dbt_project.yml'), 'name: demo\n');
  fs.mkdirSync(path.join(root, 'models', 'staging'), { recursive: true });
  fs.writeFileSync(path.join(root, 'models', 'staging', 'stg_a.sql'), 'select 1 as id\n');

  const answers = ['stg_b', 'fct_c'];
  const fake = makeVscode(root, answers);
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'vscode') return fake.vscode;
    return origLoad.call(this, request, ...rest);
  };
  delete require.cache[require.resolve('../extension')];
  const ext = require('../extension');
  Module._load = origLoad;

  const context = {
    subscriptions: [],
    extensionUri: { fsPath: path.join(__dirname, '..') },
    workspaceState: { get: () => undefined, update: async () => {} },
  };
  let onMessage;
  const graphs = [];
  const traceSettings = [];
  const lineageSettings = [];
  const focusedModels = [];
  const webview = {
    cspSource: 'vscode-resource:',
    asWebviewUri: (u) => 'vscode-resource:' + u.fsPath,
    postMessage: (m) => {
      if (m.type === 'graph') graphs.push(m.view);
      if (m.type === 'dagtracer/settings') traceSettings.push(m);
      if (m.type === 'lineageSettings') lineageSettings.push(m);
      if (m.type === 'focusModel') focusedModels.push(m.id);
      return Promise.resolve(true);
    },
    onDidReceiveMessage: (fn) => {
      onMessage = fn;
      return { dispose() {} };
    },
  };
  fake.handlers.webview = webview;
  ext.activate(context);
  assert.ok(fake.commands['nodeviz.openPanel']);

  // On startup the canvas opens by itself as an editor tab to the right, without stealing focus.
  assert.equal(fake.handlers.panels.length, 0);
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(fake.handlers.panels.length, 1);
  const panel = fake.handlers.panels[0];
  assert.equal(panel.type, 'nodeviz.panel');
  assert.deepEqual(panel.showOptions, { viewColumn: 2, preserveFocus: true });
  assert.equal(panel.options.retainContextWhenHidden, true);
  // The command focuses the existing tab instead of opening a second one.
  fake.commands['nodeviz.openPanel'](fake.vscode.Uri.file(path.join(root, 'models', 'staging', 'stg_a.sql')));
  assert.deepEqual(focusedModels, [], 'focus waits for the canvas ready message');
  assert.equal(fake.handlers.panels.length, 1);
  assert.equal(panel.revealed, 1);
  assert.match(webview.html, /Content-Security-Policy/);
  assert.match(webview.html, /media[\\/]main\.js/);
  // Coming back to the canvas or the window looks for missing tools again, quietly.
  assert.equal(typeof panel.viewState, 'function');
  assert.equal(typeof fake.handlers.windowState, 'function');
  panel.viewState({ webviewPanel: { active: true } });
  fake.handlers.windowState({ focused: true });
  panel.viewState({ webviewPanel: { active: false } });
  await new Promise((r) => setTimeout(r, 20));

  const send = async (m) => {
    onMessage(m);
    await new Promise((r) => setTimeout(r, 20));
  };
  await send({ type: 'ready' });
  assert.equal(graphs.at(-1).nodes.length, 1);
  assert.deepEqual(lineageSettings.at(-1), { type: 'lineageSettings', upstreamDepth: 2, downstreamDepth: 1 });
  fake.settings['lineage.upstreamDepth'] = 0;
  fake.settings['lineage.downstreamDepth'] = null;
  for (const fn of fake.handlers.configuration) fn({ affectsConfiguration: key => key === 'nodeviz.lineage' });
  assert.deepEqual(lineageSettings.at(-1), { type: 'lineageSettings', upstreamDepth: 0, downstreamDepth: null });
  assert.deepEqual(focusedModels, ['stg_a']);
  fake.vscode.window.activeTextEditor = { document: { uri: fake.vscode.Uri.file(path.join(root, 'models', 'staging', 'stg_a.sql')) } };
  fake.commands['nodeviz.openPanel']();
  assert.deepEqual(focusedModels, ['stg_a', 'stg_a'], 'an existing canvas focuses immediately using the active editor');
  fake.commands['nodeviz.openPanel'](fake.vscode.Uri.file(path.join(root, 'unrelated.sql')));
  assert.equal(focusedModels.length, 2, 'an explicit unrelated file does not focus another editor model');
  fake.vscode.window.activeTextEditor = null;
  assert.deepEqual(traceSettings.at(-1), { type: 'dagtracer/settings', textSize: 12, wordWrap: true });
  fake.settings['dagtracer.panel.textSize'] = 18;
  fake.settings['dagtracer.panel.wordWrap'] = false;
  for (const fn of fake.handlers.configuration) fn({ affectsConfiguration: key => key === 'nodeviz.dagtracer.panel' });
  assert.deepEqual(traceSettings.at(-1), { type: 'dagtracer/settings', textSize: 18, wordWrap: false });
  await send({ type: 'ready' });
  assert.equal(focusedModels.length, 2, 'pending focus is consumed once');
  assert.deepEqual(traceSettings.at(-1), { type: 'dagtracer/settings', textSize: 18, wordWrap: false });

  await send({ type: 'createBoxAt', x: 0, y: 200 });
  await send({ type: 'createBoxAt', x: 300, y: 100 });
  await send({ type: 'connect', from: 'stg_a', to: 'fct_c' });
  await send({ type: 'connect', from: 'stg_b', to: 'fct_c' });
  assert.equal(graphs.at(-1).plannedCount, 2);
  await send({ type: 'createAll' });
  const fct = fs.readFileSync(path.join(root, 'models', 'fct_c.sql'), 'utf8');
  assert.match(fct, /ref\('stg_a'\)/);
  assert.match(fct, /ref\('stg_b'\)/);

  // Connecting two real files asks first (fake says yes) and edits the file.
  await send({ type: 'connect', from: 'stg_b', to: 'stg_a' });
  assert.match(fs.readFileSync(path.join(root, 'models', 'staging', 'stg_a.sql'), 'utf8'), /ref\('stg_b'\)/);
  // ...which would loop back: stg_a -> fct_c already, fct_c -> stg_a must be refused.
  await send({ type: 'connect', from: 'fct_c', to: 'stg_b' });
  assert.ok(fake.warnings.some((w) => /loop/.test(w)), fake.warnings.join('\n'));

  await send({ type: 'undo' });
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'models', 'staging', 'stg_a.sql'), 'utf8'), /ref\('stg_b'\)/);
  // Renaming a file in Explorer: the box keeps its place and refs are updated on request.
  const before = graphs.at(-1).nodes.find((n) => n.id === 'stg_b');
  const oldUri = fake.vscode.Uri.file(path.join(root, 'models', 'staging', 'stg_b.sql'));
  const newUri = fake.vscode.Uri.file(path.join(root, 'models', 'staging', 'stg_bb.sql'));
  fs.renameSync(oldUri.fsPath, newUri.fsPath);
  fake.handlers.rename({ files: [{ oldUri, newUri }] });
  await new Promise((r) => setTimeout(r, 50));
  assert.match(fs.readFileSync(path.join(root, 'models', 'fct_c.sql'), 'utf8'), /ref\('stg_bb'\)/);
  const after = graphs.at(-1);
  assert.ok(!after.nodes.some((n) => n.id === 'stg_b'), 'old box is gone');
  const moved = after.nodes.find((n) => n.id === 'stg_bb');
  assert.deepEqual([moved.x, moved.y], [before.x, before.y]);

  // Files open to the left of the canvas, which stays on the right.
  await send({ type: 'open', id: 'stg_a' });
  assert.deepEqual(fake.posted.at(-1), { opened: path.join(root, 'models', 'staging', 'stg_a.sql'), viewColumn: 1 });
  // Canvas alone on screen (all files closed): open beside it, then move that group to the left.
  panel.viewColumn = 1;
  fake.vscode.window.tabGroups.all = [{}];
  await send({ type: 'open', id: 'stg_a' });
  assert.deepEqual(fake.posted.slice(-2), [
    { opened: path.join(root, 'models', 'staging', 'stg_a.sql'), viewColumn: 2 },
    { command: 'workbench.action.moveActiveEditorGroupLeft' },
  ]);

  // dbt from a box: typed into one "NodeViz" terminal in the project folder, box + upstream.
  await send({ type: 'dbt', command: 'build', id: 'fct_c' });
  await send({ type: 'dbt', command: 'docs generate' });
  assert.equal(fake.handlers.terminals.length, 1, 'one terminal, reused');
  const term = fake.handlers.terminals[0];
  assert.deepEqual(term.opts, { name: 'NodeViz', cwd: root });
  assert.deepEqual(term.sent, ['dbt build --select +fct_c', 'dbt docs generate']);
  // Unknown commands and unknown boxes never reach the terminal (planned boxes: test/dbtrun.test.js).
  await send({ type: 'dbt', command: 'run-operation' });
  await send({ type: 'dbt', command: 'build', id: 'stg_b' });
  assert.equal(term.sent.length, 2);
  assert.equal(fake.warnings.filter((w) => w.startsWith('ERR')).length, 0, fake.warnings.join('\n'));
});

test('dbt on Windows PowerShell: waits for the shell, then types PowerShell lines in click order', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeviz-ps-'));
  fs.writeFileSync(path.join(root, 'dbt_project.yml'), 'name: demo\n');
  fs.mkdirSync(path.join(root, 'models'), { recursive: true });
  fs.writeFileSync(path.join(root, 'models', 'fct_orders.sql'), 'select 1 as id\n');
  const fake = makeVscode(root, []);
  const values = {
    openOnStartup: true,
    'dbt.executable': 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe',
    'dbt.envFile': 'C:\\creds\\db.env',
  };
  fake.vscode.workspace.getConfiguration = () => ({ get: (k) => values[k], update: async () => {} });
  fake.vscode.env = { shell: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' };
  let integrationListener = null;
  fake.vscode.window.onDidChangeTerminalShellIntegration = (fn) => {
    integrationListener = fn;
    return { dispose: () => (integrationListener = null) };
  };
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'vscode') return fake.vscode;
    return origLoad.call(this, request, ...rest);
  };
  delete require.cache[require.resolve('../extension')];
  const ext = require('../extension');
  Module._load = origLoad;
  let onMessage = null;
  fake.handlers.webview = {
    cspSource: 'vscode-resource:',
    asWebviewUri: (u) => 'vscode-resource:' + u.fsPath,
    postMessage: () => Promise.resolve(true),
    onDidReceiveMessage: (fn) => ((onMessage = fn), { dispose() {} }),
  };
  const context = {
    subscriptions: [],
    extensionUri: { fsPath: path.join(__dirname, '..') },
    workspaceState: { get: () => undefined, update: async () => {} },
  };
  ext.activate(context);
  await new Promise((r) => setTimeout(r, 700));
  onMessage({ type: 'ready' });
  await new Promise((r) => setTimeout(r, 20));

  // Two quick clicks while the new terminal's shell is still starting.
  onMessage({ type: 'dbt', command: 'build', id: 'fct_orders' });
  onMessage({ type: 'dbt', command: 'docs generate' });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(fake.handlers.terminals.length, 1);
  const term = fake.handlers.terminals[0];
  assert.equal(term.shown > 0, true, 'the terminal is shown at once');
  assert.deepEqual(term.sent, [], 'nothing is typed before the shell is ready');
  assert.equal(typeof integrationListener, 'function');

  // Another terminal getting ready does not count.
  integrationListener({ terminal: {} });
  await new Promise((r) => setTimeout(r, 600));
  assert.deepEqual(term.sent, []);

  integrationListener({ terminal: term });
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(integrationListener, null, 'the listener is removed');
  assert.equal(term.sent.length, 3, term.sent.join('\n'));
  assert.match(term.sent[0], /^Get-Content -LiteralPath C:\\creds\\db\.env \| ForEach-Object/);
  assert.equal(term.sent[1], "& 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe' build --select +fct_orders");
  assert.equal(term.sent[2], "& 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe' docs generate");

  // The terminal is ready now: the next click is typed straight away.
  onMessage({ type: 'dbt', command: 'run', id: 'fct_orders' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(term.sent.at(-1), "& 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe' run --select +fct_orders");
  assert.equal(fake.warnings.length, 0, fake.warnings.join('\n'));
  for (const s of context.subscriptions) s.dispose && s.dispose();
});

test('a dbt project added after the folder was opened is picked up without a reload', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeviz-late-'));
  fs.writeFileSync(path.join(root, 'README.md'), '# empty repo\n');
  const fake = makeVscode(root, []);
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'vscode') return fake.vscode;
    return origLoad.call(this, request, ...rest);
  };
  delete require.cache[require.resolve('../extension')];
  const ext = require('../extension');
  Module._load = origLoad;
  const graphs = [];
  let onMessage = null;
  fake.handlers.webview = {
    cspSource: 'vscode-resource:',
    asWebviewUri: (u) => 'vscode-resource:' + u.fsPath,
    postMessage: (m) => (m.type === 'graph' && graphs.push(m.view), Promise.resolve(true)),
    onDidReceiveMessage: (fn) => ((onMessage = fn), { dispose() {} }),
  };
  const context = {
    subscriptions: [],
    extensionUri: { fsPath: path.join(__dirname, '..') },
    workspaceState: { get: () => undefined, update: async () => {} },
  };
  ext.activate(context);
  await new Promise((r) => setTimeout(r, 700));
  // No project yet: nothing on screen.
  assert.equal(fake.handlers.panels.length, 0);
  assert.equal(fake.handlers.status.shown, false);
  // Unrelated files do not start anything either.
  fake.handlers.watchers['**/*.{sql,py,csv,yml,yaml}'].create();
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(fake.handlers.panels.length, 0);

  // The project is copied into a subfolder.
  fs.mkdirSync(path.join(root, 'dbt', 'models'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dbt', 'dbt_project.yml'), 'name: late\n');
  fs.writeFileSync(path.join(root, 'dbt', 'models', 'stg_a.sql'), 'select 1 as id\n');
  fake.handlers.watchers['**/dbt_project.yml'].create();
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(fake.handlers.panels.length, 1, 'canvas opens');
  assert.equal(fake.handlers.status.shown, true);
  onMessage({ type: 'ready' });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(graphs.at(-1).nodes.some((n) => n.id === 'stg_a'), 'the new project is drawn');
  for (const s of context.subscriptions) s.dispose && s.dispose();
});

test('settings: nodeviz.* wins, then an old dbtFlow.* value, then the default', () => {
  const user = {
    nodeviz: { 'dbt.target': { workspaceValue: 'prod' } },
    dbtFlow: { 'dbt.target': { workspaceValue: 'old' }, 'dbt.executable': { globalValue: '/old/dbt' } },
  };
  const defaults = { 'dbt.target': '', 'dbt.executable': 'dbt', openOnStartup: true };
  const fake = makeVscode(os.tmpdir(), []);
  fake.vscode.workspace.getConfiguration = (section) => ({
    inspect: (k) => ({ defaultValue: defaults[k], ...((user[section] || {})[k] || {}) }),
    get: (k) => {
      const i = (user[section] || {})[k] || {};
      return i.workspaceValue ?? i.globalValue ?? defaults[k];
    },
  });
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'vscode') return fake.vscode;
    return origLoad.call(this, request, ...rest);
  };
  delete require.cache[require.resolve('../extension')];
  const ext = require('../extension');
  Module._load = origLoad;
  const s = ext.settings();
  assert.equal(s.get('dbt.target'), 'prod');
  assert.equal(s.get('dbt.executable'), '/old/dbt');
  assert.equal(s.get('openOnStartup'), true);
});
