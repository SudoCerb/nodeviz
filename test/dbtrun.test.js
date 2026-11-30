'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  planDbt, selectorFor, boxCommands, envFileLine, envFileSupported, cdLine, shellKind, shellWord, psWord, cmdWord, PROJECT_COMMANDS,
} = require('../src/dbtrun');

const mart = { id: 'mart', name: 'mart', kind: 'model' };

test('a box runs with everything upstream of it', () => {
  assert.equal(planDbt({ command: 'build', node: mart }).line, 'dbt build --select +mart');
  assert.equal(planDbt({ command: 'run', node: { id: 'prep1', name: 'prep1', kind: 'model' } }).line, 'dbt run --select +prep1');
  assert.equal(planDbt({ command: 'snapshot', node: { id: 'snap', name: 'snap', kind: 'snapshot' } }).line, 'dbt snapshot --select +snap');
});

test('seeds have nothing upstream; sources are selected by source:<source>.<table>', () => {
  assert.equal(planDbt({ command: 'seed', node: { id: 'raw_orders', name: 'raw_orders', kind: 'seed' } }).line, 'dbt seed --select raw_orders');
  const src = { id: 'source:shop.orders', name: 'orders', kind: 'source' };
  assert.equal(planDbt({ command: 'test', node: src }).line, 'dbt test --select source:shop.orders');
  assert.deepEqual(boxCommands(src), ['test']);
  assert.equal(planDbt({ command: 'build', node: src }).ok, false);
});

test('boxes without a file get no dbt commands', () => {
  for (const kind of ['planned', 'missing']) {
    const n = { id: 'x', name: 'x', kind };
    assert.equal(selectorFor(n), null);
    assert.deepEqual(boxCommands(n), []);
    assert.equal(planDbt({ command: 'build', node: n }).ok, false);
  }
});

test('whole project, executable and target', () => {
  assert.equal(planDbt({ command: 'build' }).line, 'dbt build');
  assert.equal(planDbt({ command: 'docs generate', target: 'databricks' }).line, 'dbt docs generate --target databricks');
  assert.equal(
    planDbt({ command: 'build', node: mart, executable: '~/.venvs/dbt-databricks/bin/dbt', target: 'databricks' }).line,
    '~/.venvs/dbt-databricks/bin/dbt build --select +mart --target databricks'
  );
  // deps and clean take no --target.
  assert.equal(planDbt({ command: 'deps', target: 'databricks' }).line, 'dbt deps');
  assert.equal(planDbt({ command: 'clean', target: 'databricks' }).line, 'dbt clean');
  // clean is for the whole project only, never on a box's menu.
  assert.equal(planDbt({ command: 'clean', node: mart }).ok, false);
  // Blank settings fall back to plain dbt and no target.
  assert.equal(planDbt({ command: 'run', executable: '  ', target: '' }).line, 'dbt run');
});

test('only listed commands run, and every part is quoted', () => {
  assert.equal(planDbt({ command: 'rm -rf /' }).ok, false);
  assert.equal(planDbt({ command: 'run-operation' }).ok, false);
  assert.equal(planDbt({}).ok, false);
  assert.equal(shellWord("it's; rm x"), `'it'\\''s; rm x'`);
  assert.equal(shellWord('~/my venv/bin/dbt'), `"$HOME"/'my venv/bin/dbt'`);
  assert.equal(shellWord('-x'), `'-x'`);
  assert.equal(
    planDbt({ command: 'run', node: { id: 'a$b', name: 'a$(b)', kind: 'model' }, target: 'dev; rm' }).line,
    `dbt run --select '+a$(b)' --target 'dev; rm'`
  );
  for (const c of PROJECT_COMMANDS) if (c !== '-') assert.equal(planDbt({ command: c.command }).ok, true, c.command);
});

test('env file is loaded into the terminal once, exporting plain KEY=VALUE lines too', () => {
  assert.equal(envFileLine('~/.databricks.env'), 'set -a; . ~/.databricks.env; set +a');
  assert.equal(envFileLine(''), null);
  assert.equal(envFileLine(undefined), null);
});

// ---------------------------------------------------------------- shells

test('shellKind: from the terminal shell path, the platform when unknown', () => {
  assert.equal(shellKind('/bin/bash'), 'posix');
  assert.equal(shellKind('/usr/bin/zsh'), 'posix');
  assert.equal(shellKind('C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'powershell');
  assert.equal(shellKind('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), 'powershell');
  assert.equal(shellKind('C:\\Windows\\System32\\cmd.exe'), 'cmd');
  assert.equal(shellKind('C:\\Program Files\\Git\\bin\\bash.exe', 'win32'), 'posix', 'Git Bash on Windows');
  assert.equal(shellKind('', 'win32'), 'powershell');
  assert.equal(shellKind(undefined, 'linux'), 'posix');
});

test('posix is the default and unchanged (Linux, macOS, WSL)', () => {
  const cases = [
    { command: 'build', node: mart },
    { command: 'build', node: mart, executable: '~/.venvs/dbt-databricks/bin/dbt', target: 'databricks' },
    { command: 'run', node: { id: 'a$b', name: 'a$(b)', kind: 'model' }, target: 'dev; rm' },
    { command: 'docs generate', executable: '/home/me/my venv/bin/dbt' },
  ];
  for (const c of cases) assert.equal(planDbt({ ...c, shell: 'posix' }).line, planDbt(c).line);
  assert.equal(planDbt({ command: 'build', executable: '/home/me/my venv/bin/dbt' }).line, `'/home/me/my venv/bin/dbt' build`);
  assert.equal(cdLine('/home/me/my project'), `cd '/home/me/my project'`);
});

test('PowerShell: plain paths as they are, a quoted path runs with &', () => {
  const ps = (o) => planDbt({ shell: 'powershell', ...o }).line;
  assert.equal(ps({ command: 'build', node: mart }), 'dbt build --select +mart');
  // The path from the Windows test: no quotes needed, PowerShell runs it as it is.
  assert.equal(
    ps({ command: 'build', node: { id: 'fct_orders', name: 'fct_orders', kind: 'model' }, executable: 'C:\\Users\\alex1\\nodeviz-testing\\.venv\\Scripts\\dbt.exe' }),
    'C:\\Users\\alex1\\nodeviz-testing\\.venv\\Scripts\\dbt.exe build --select +fct_orders'
  );
  assert.equal(
    ps({ command: 'docs generate', executable: 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe', target: 'dev' }),
    "& 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe' docs generate --target dev"
  );
  assert.equal(ps({ command: 'run', executable: '~\\venvs\\dbt\\Scripts\\dbt.exe' }), '& "$HOME\\venvs\\dbt\\Scripts\\dbt.exe" run');
  assert.equal(ps({ command: 'test', node: { id: 'source:shop.orders', name: 'orders', kind: 'source' } }), 'dbt test --select source:shop.orders');
  // Anything else is single-quoted, with ' doubled, so nothing runs as a command.
  assert.equal(
    ps({ command: 'run', node: { id: 'a$b', name: 'a$(b)', kind: 'model' }, target: "dev'; rm" }),
    `dbt run --select '+a$(b)' --target 'dev''; rm'`
  );
  assert.equal(psWord('~/a"b$c'), '"$HOME/a`"b`$c"');
  assert.equal(psWord('-x'), `'-x'`);
  assert.equal(cdLine('C:\\Users\\Ola Nordmann\\proj', 'powershell'), "Set-Location -LiteralPath 'C:\\Users\\Ola Nordmann\\proj'");
});

test('cmd: double quotes, ~ as %USERPROFILE%, and refuses what it cannot quote', () => {
  const cmd = (o) => planDbt({ shell: 'cmd', ...o });
  assert.equal(cmd({ command: 'build', node: mart }).line, 'dbt build --select +mart');
  assert.equal(
    cmd({ command: 'build', node: mart, executable: 'C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe' }).line,
    '"C:\\Users\\Ola Nordmann\\venv\\Scripts\\dbt.exe" build --select +mart'
  );
  assert.equal(cmd({ command: 'run', executable: '~\\venvs\\dbt\\Scripts\\dbt.exe' }).line, '"%USERPROFILE%\\venvs\\dbt\\Scripts\\dbt.exe" run');
  assert.equal(cmdWord('dev%PATH%'), null);
  assert.equal(cmd({ command: 'run', target: 'dev%PATH%' }).ok, false);
  assert.match(cmd({ command: 'run', target: 'a"b' }).message, /PowerShell/);
  assert.equal(cdLine('C:\\Users\\Ola Nordmann\\proj', 'cmd'), 'cd /d "C:\\Users\\Ola Nordmann\\proj"');
});

test('env file: PowerShell reads it into $env:, cmd says it cannot', () => {
  const line = envFileLine('~\\.databricks.env', 'powershell');
  assert.match(line, /^Get-Content -LiteralPath "\$HOME\\\.databricks\.env" \| ForEach-Object \{/);
  assert.match(line, /Set-Item -LiteralPath \('Env:' \+ \$Matches\[1\]\)/);
  assert.match(envFileLine('C:\\creds\\db.env', 'powershell'), /^Get-Content -LiteralPath C:\\creds\\db\.env \|/);
  assert.equal(envFileLine('C:\\creds\\db.env', 'cmd'), null);
  assert.equal(envFileLine('', 'powershell'), null);
  assert.equal(envFileSupported('cmd'), false);
  assert.equal(envFileSupported('powershell'), true);
  assert.equal(envFileSupported('posix'), true);
});
