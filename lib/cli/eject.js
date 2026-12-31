'use strict';

const path = require('path');

const { withDefaults, resolveModel } = require('../config');
const {
  REPO, ADAPTERS, VERSION, dim, red,
  read, exists, readRoleFile, resolveOut, resolveConfigPath, hasHelpFlag, harnessFlagError,
} = require('./shared');
const { resolveCore } = require('./resolve-core');
const { renderBody } = require('./render');
const { claudeTools } = require('./emit');
const { refuseRemovedConfig } = require('./refuse');
const { printUsage } = require('./help');

// `role` is assumed already validated against the 5-role set by the caller.
function renderRole(role, c, out, core, meta) {
  const r = meta.roles[role];
  const tools = claudeTools(c, role, meta);
  const overridePath = path.join(out, '.concertino', 'roles', role + '.md');
  if (exists(overridePath)) process.stderr.write(dim('note: using local override .concertino/roles/' + role + '.md\n'));
  const body = renderBody(readRoleFile(role, out, core), c);
  const desc  = r.description.split('{{project}}').join(c.project.name);
  const model = resolveModel(c, 'claude-code', role);
  const fm = ['---', '# concertino:sync v' + VERSION, 'name: concertino-' + role, 'description: >-', '  ' + desc, 'model: ' + model, 'color: ' + r.color, 'tools:', ...tools.map((t) => '  - ' + t), '---', ''].join('\n');
  return fm + body;
}

function cmdEject(args) {
  if (hasHelpFlag(args)) { printUsage('eject'); return; }
  const role    = args.role;
  const out     = resolveOut(args);
  const cfgPath = resolveConfigPath(args, out);

  if (!role) {
    console.error(red('error: ') + '--role is required  (orchestrator | executor | evaluator | skeptic | auditor)');
    process.exit(1);
  }

  const flagError = harnessFlagError(args.harness);
  if (flagError) { console.error(red('error: ') + flagError); process.exit(1); }

  if (!exists(cfgPath)) {
    console.error(red('error: ') + 'no config at ' + cfgPath);
    process.exit(1);
  }

  refuseRemovedConfig(cfgPath);
  const c = withDefaults(JSON.parse(read(cfgPath)));
  const core = resolveCore(REPO, out, args.core);

  const meta = JSON.parse(read(path.join(ADAPTERS, 'claude-code', 'agents.json')));
  if (!meta.roles[role]) {
    console.error(red('error: ') + 'unknown role "' + role + '" — valid: ' + Object.keys(meta.roles).join(', '));
    process.exit(1);
  }

  process.stdout.write(renderRole(role, c, out, core, meta));
}

module.exports = { cmdEject };
