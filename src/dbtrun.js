'use strict';

/**
 * dbt commands run from the canvas, as plain lines in a terminal: the same thing
 * you would type yourself. The tool bar runs a command on the whole project; a
 * box's menu runs it on that box and everything upstream of it (`--select +mart`).
 *
 * Only the commands listed here can run. The canvas sends a command name and a
 * box id, never a command line; this file builds the line and quotes every part.
 * No VS Code imports, so it is tested on its own (test/dbtrun.test.js).
 *
 * The line follows the terminal's shell (see shellKind): 'posix' (bash, zsh, sh:
 * Linux, macOS, WSL), 'powershell' (the default on Windows) or 'cmd'. Each quotes
 * differently, and PowerShell only runs a quoted path with the call operator `&`.
 */

/** Whole-project commands, in menu order. `hint` is shown next to the command. */
const PROJECT_COMMANDS = [
  { command: 'build', hint: 'seeds, models, snapshots, tests' },
  { command: 'run', hint: 'models' },
  { command: 'test', hint: 'data tests' },
  { command: 'seed', hint: 'load CSV seeds' },
  { command: 'snapshot', hint: 'snapshots' },
  { command: 'compile', hint: 'writes SQL to target/' },
  '-',
  { command: 'docs generate', hint: 'updates catalog.json' },
  { command: 'deps', hint: 'installs packages' },
  { command: 'debug', hint: 'checks the connection' },
  // Clears a stale target/partial_parse.msgpack ("unable to infer all dependencies").
  { command: 'clean', hint: 'deletes target/ and dbt_packages/; run deps after' },
];

/** Commands on a box's right-click menu, by box kind. Planned and red boxes get none. */
const BOX_COMMANDS = {
  model: ['build', 'run', 'test', 'compile'],
  snapshot: ['build', 'snapshot', 'test'],
  seed: ['build', 'seed', 'test'],
  source: ['test'],
};

/** Commands that do not take --target. */
const NO_TARGET = new Set(['deps', 'clean']);

const KNOWN = new Set(PROJECT_COMMANDS.filter((c) => c !== '-').map((c) => c.command));

// A word the shell leaves alone. Anything else is single-quoted.
const SAFE_WORD = /^[A-Za-z0-9_@%+=:,./~-]+$/;

const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

/** One shell word. A leading ~/ still points at the home folder when the rest needs quotes. */
function shellWord(value) {
  const s = String(value);
  if (s && SAFE_WORD.test(s) && !s.startsWith('-')) return s;
  if (s.startsWith('~/')) return `"$HOME"/${quote(s.slice(2))}`;
  return quote(s);
}

// PowerShell and cmd: Windows paths (C:\..., backslashes) are fine without quotes.
const WIN_SAFE_WORD = /^[A-Za-z0-9_+=:./\\-]+$/;
const HOME_PREFIX = /^~[\\/]/;

/** One PowerShell word: '...' with ' doubled; ~\ or ~/ becomes "$HOME\...". */
function psWord(value) {
  const s = String(value);
  if (s && WIN_SAFE_WORD.test(s) && !s.startsWith('-')) return s;
  if (HOME_PREFIX.test(s)) return `"$HOME${s.slice(1).replace(/[`"$]/g, '`$&')}"`;
  return `'${s.replace(/'/g, "''")}'`;
}

/**
 * One cmd.exe word: "..." when needed; ~\ or ~/ becomes "%USERPROFILE%\...".
 * Returns null for text cmd cannot quote safely (", %, !, ^ or a line break).
 */
function cmdWord(value) {
  const s = String(value);
  if (s && WIN_SAFE_WORD.test(s)) return s;
  if (/["%!^\r\n]/.test(s)) return null;
  if (HOME_PREFIX.test(s)) return `"%USERPROFILE%${s.slice(1)}"`;
  return `"${s}"`;
}

const WORD = { posix: shellWord, powershell: psWord, cmd: cmdWord };

/**
 * Which shell a terminal runs, from its path (vscode.env.shell), e.g.
 * /bin/bash → 'posix', C:\...\pwsh.exe → 'powershell', C:\Windows\System32\cmd.exe → 'cmd'.
 * Unknown: PowerShell on Windows (VS Code's default there), POSIX elsewhere.
 */
function shellKind(shellPath, platform = process.platform) {
  const name = String(shellPath || '').trim().split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
  if (name === 'pwsh' || name === 'powershell' || name.startsWith('pwsh-')) return 'powershell';
  if (name === 'cmd') return 'cmd';
  if (name) return 'posix';
  return platform === 'win32' ? 'powershell' : 'posix';
}

/**
 * The --select value for a box: the box and everything upstream of it, like
 * `dbt build --select +mart`. A seed has nothing upstream, so it is just its name;
 * a source is selected as source:<source>.<table> (its box id).
 * node: { id, name, kind }. Returns null for boxes dbt cannot run.
 */
function selectorFor(node) {
  if (!node || !BOX_COMMANDS[node.kind]) return null;
  if (node.kind === 'source') return /^source:[^.]+\..+/.test(String(node.id)) ? String(node.id) : null;
  const name = String(node.name || node.id || '');
  if (!name) return null;
  return node.kind === 'seed' ? name : `+${name}`;
}

/** Commands for a box's menu, or [] when dbt cannot run it. */
function boxCommands(node) {
  return selectorFor(node) ? BOX_COMMANDS[node.kind].slice() : [];
}

/**
 * The line to type into the terminal.
 * { command, node?, executable?, target?, shell? } → { ok: true, line, select } or { ok: false, message }.
 * node null = the whole project. shell: 'posix' (default), 'powershell' or 'cmd'.
 */
function planDbt({ command, node = null, executable, target, shell = 'posix' } = {}) {
  if (!KNOWN.has(command)) return { ok: false, message: `"${command}" is not a dbt command NodeViz runs.` };
  let select = null;
  if (node) {
    select = selectorFor(node);
    if (!select) return { ok: false, message: `dbt cannot run ${node.name || node.id}: it has no file yet.` };
    if (!BOX_COMMANDS[node.kind].includes(command)) {
      return { ok: false, message: `dbt ${command} does not apply to ${node.kind} ${node.name || node.id}.` };
    }
  }
  const word = WORD[shell] || shellWord;
  const exe = String(executable || '').trim() || 'dbt';
  const parts = [word(exe), ...command.split(' ')];
  if (select) parts.push('--select', word(select));
  const t = String(target || '').trim();
  if (t && !NO_TARGET.has(command)) parts.push('--target', word(t));
  if (parts.includes(null)) {
    return { ok: false, message: 'cmd cannot run this safely (a name or setting contains ", %, ! or ^). Use PowerShell or another terminal.' };
  }
  // PowerShell reads a quoted path as text; & runs it.
  if (shell === 'powershell' && /^["']/.test(parts[0])) parts[0] = `& ${parts[0]}`;
  return { ok: true, line: parts.join(' '), select };
}

/** Moves the terminal to dir, in that shell's words. */
function cdLine(dir, shell = 'posix') {
  if (shell === 'powershell') return `Set-Location -LiteralPath ${psWord(dir)}`;
  if (shell === 'cmd') return `cd /d ${cmdWord(dir) || `"${String(dir).replace(/"/g, '')}"`}`;
  return `cd ${shellWord(dir)}`;
}

// PowerShell: read KEY=VALUE or export KEY=VALUE lines into $env:KEY, dropping
// matching quotes around the value, like `set -a; . file` does in a POSIX shell.
const PS_LOAD_ENV = String.raw`ForEach-Object { if ($_ -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') { Set-Item -LiteralPath ('Env:' + $Matches[1]) -Value ($Matches[2] -replace '^([''"])(.*)\1$', '$2') } }`;

/**
 * Typed once when NodeViz opens its terminal: loads the env file (for example
 * the Databricks host and token) into that shell, the same as `source` by hand.
 * set -a exports plain KEY=VALUE lines too. Returns null without a file, and in
 * cmd, which cannot do this in one line (see envFileSupported).
 */
function envFileLine(envFile, shell = 'posix') {
  const f = String(envFile || '').trim();
  if (!f) return null;
  if (shell === 'powershell') return `Get-Content -LiteralPath ${psWord(f)} | ${PS_LOAD_ENV}`;
  if (shell === 'cmd') return null;
  return `set -a; . ${shellWord(f)}; set +a`;
}

/** Whether envFileLine can load an env file in this shell. */
function envFileSupported(shell) {
  return shell !== 'cmd';
}

module.exports = {
  PROJECT_COMMANDS, BOX_COMMANDS, selectorFor, boxCommands, planDbt, envFileLine, envFileSupported,
  cdLine, shellKind, shellWord, psWord, cmdWord,
};
