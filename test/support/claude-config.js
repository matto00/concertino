'use strict';

// CON-335: a Claude Code config directory with this checkout installed and
// enabled as the concertino plugin, so that `doctor` under test never reads the
// real one. `node claude-config.js <parent>` prints the directory (for shell
// tests).

const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');

function writeClaudeConfig(parent, opts = {}) {
  const dir = fs.mkdtempSync(path.join(parent, 'claude-config-'));
  const key = 'concertino@concertino';
  fs.mkdirSync(path.join(dir, 'plugins'));
  fs.writeFileSync(path.join(dir, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: { [key]: [{ scope: 'user', installPath: opts.installPath || REPO, version: '0.1.2' }] },
  }));
  // CON-354: a github marketplace is always copied, so `doctor` checks the
  // installed copy without asking `claude`.
  fs.writeFileSync(path.join(dir, 'plugins', 'known_marketplaces.json'), JSON.stringify({
    concertino: { source: { source: 'github', repo: 'matto00/concertino' } },
  }));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(
    Object.assign({ enabledPlugins: { [key]: opts.enabled !== false } }, opts.settings)));
  return dir;
}

module.exports = { writeClaudeConfig };

if (require.main === module) process.stdout.write(writeClaudeConfig(process.argv[2]));
