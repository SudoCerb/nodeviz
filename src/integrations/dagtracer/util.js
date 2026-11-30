'use strict';

const path = require('path');

/**
 * Folders where `uv tool install` and `pipx install` put commands, in the order
 * to look: their own overrides first, then the default ~/.local/bin (the same on
 * Linux, macOS and Windows). VS Code often starts without these on PATH.
 */
function toolBinDirs({ env = {}, home = '' } = {}) {
  const dirs = [env.UV_TOOL_BIN_DIR, env.PIPX_BIN_DIR, env.XDG_BIN_HOME, home ? path.join(home, '.local', 'bin') : null];
  return [...new Set(dirs.filter((d) => typeof d === 'string' && d.trim()).map((d) => d.trim()))];
}

/** The dgt file name on this platform. */
function exeName(platform) {
  return platform === 'win32' ? 'dgt.exe' : 'dgt';
}

/** Parses tool stdout as JSON. Returns { ok: true, value } or { ok: false, message }. */
function parseJson(text) {
  if (!text || !String(text).trim()) return { ok: false, message: 'dgt wrote nothing to stdout.' };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return { ok: false, message: `dgt did not write valid JSON (${e.message}).` };
  }
}

module.exports = { parseJson, toolBinDirs, exeName };
