'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync, execFileSync } = require('child_process');
const configLib = require('../lib/config');
const renderLib = require('../lib/cli/render');

// CON-57: lib/config.js is the shared extraction (design.md Decision 2/3)
// both `bin/concertino` (cmdValidate/cmdUpdate) and the settings screen
// reach for. These tests exercise collectConfigIssues/flattenSchema/
// withDefaults directly as a library, independent of the CLI's own stdout
// formatting (covered separately by test/validate.test.js's byte-identical-
// output checks).

function baseConfig(over) {
  return Object.assign(
    {
      harnesses: ['claude-code'],
      project: { name: 'fixture-project', baseBranch: 'main' },
      ticketProvider: { kind: 'linear', idExample: 'ABC-123' },
      specProvider: { kind: 'none' },
      worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },
      gates: [{ name: 'test', when: 'always', command: 'true' }],
    },
    over,
  );
}

// --- collectConfigIssues is a pure function with no emit ------------------

test('collectConfigIssues with no emit produces no console output and no process.exit', () => {
  // If this threw or exited, the test process itself would abort — the
  // assertion is that it returns normally with a plain object.
  const result = configLib.collectConfigIssues(baseConfig({}), { out: __dirname });
  assert.ok(Array.isArray(result.errors));
  assert.ok(Array.isArray(result.warnings));
  assert.equal(result.errors.length, 0);
});

test('collectConfigIssues reports missing required fields by path', () => {
  const { errors } = configLib.collectConfigIssues({}, { out: __dirname });
  const paths = errors.map((e) => e.path);
  assert.ok(paths.includes('project'));
  assert.ok(paths.includes('ticketProvider'));
  assert.ok(paths.includes('specProvider'));
  assert.ok(paths.includes('worktree'));
  assert.ok(paths.includes('gates'));
});

// --- Budgets (tasks.md 1.2, skeptic round 1 change request 3) -------------

test('budgets.* left unset is not an error', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({}), { out: __dirname });
  assert.equal(errors.filter((e) => e.path.startsWith('budgets')).length, 0);
});

test('a non-numeric budgets.executionCycles is rejected', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ budgets: { executionCycles: 'abc' } }), { out: __dirname },
  );
  assert.ok(errors.some((e) => e.path === 'budgets.executionCycles'));
});

test('both skeptic gates default to two rounds, and no shipped speed changes them (CON-328)', () => {
  const { budgets } = configLib.withDefaults(baseConfig({}));
  assert.deepStrictEqual([budgets.skepticDesignRounds, budgets.skepticFinalRounds], [2, 2]);
  const dir = path.join(__dirname, '..', 'config', 'examples');
  for (const name of fs.readdirSync(dir)) {
    const example = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    assert.deepStrictEqual([example.budgets.skepticDesignRounds, example.budgets.skepticFinalRounds], [2, 2], name);
    for (const [speed, preset] of Object.entries(example.speeds || {})) {
      assert.deepStrictEqual(Object.keys(preset.budgets || {}).filter((k) => k.startsWith('skeptic')), [], `${name} ${speed}`);
    }
  }
});

test('every budgets.* key rejects a non-integer value', () => {
  for (const key of ['executionCycles', 'skepticDesignRounds', 'skepticFinalRounds', 'debugAttempts']) {
    const { errors } = configLib.collectConfigIssues(
      baseConfig({ budgets: { [key]: 1.5 } }), { out: __dirname },
    );
    assert.ok(errors.some((e) => e.path === 'budgets.' + key), key + ' should reject a non-integer');
  }
});

test('an integer budgets.executionCycles is accepted', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ budgets: { executionCycles: 5 } }), { out: __dirname },
  );
  assert.equal(errors.filter((e) => e.path === 'budgets.executionCycles').length, 0);
});

// --- Dashboard (tasks.md 1.3, skeptic round 1 change request 3) -----------
// Minimums mirror config/concertino.schema.json exactly: maxConcurrent >= 1,
// escalationTimeoutMinutes >= 0, retentionDays >= 1.

test('dashboard.maxConcurrent below its schema minimum (1) is rejected', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ dashboard: { maxConcurrent: 0 } }), { out: __dirname },
  );
  assert.ok(errors.some((e) => e.path === 'dashboard.maxConcurrent'));
});

test('dashboard.retentionDays below its schema minimum (1) is rejected', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ dashboard: { retentionDays: 0 } }), { out: __dirname },
  );
  assert.ok(errors.some((e) => e.path === 'dashboard.retentionDays'));
});

test('dashboard.escalationTimeoutMinutes at its schema minimum (0) is accepted', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ dashboard: { escalationTimeoutMinutes: 0 } }), { out: __dirname },
  );
  assert.equal(errors.filter((e) => e.path === 'dashboard.escalationTimeoutMinutes').length, 0);
});

test('a non-string dashboard.tmuxSession is rejected', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ dashboard: { tmuxSession: 42 } }), { out: __dirname },
  );
  assert.ok(errors.some((e) => e.path === 'dashboard.tmuxSession'));
});

test('a non-boolean dashboard.launchPad.enabled is rejected', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ dashboard: { launchPad: { enabled: 'yes' } } }), { out: __dirname },
  );
  assert.ok(errors.some((e) => e.path === 'dashboard.launchPad.enabled'));
});

test('a below-minimum dashboard value keeps the config otherwise valid — only that one field fails', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ dashboard: { maxConcurrent: -1 } }), { out: __dirname },
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].path, 'dashboard.maxConcurrent');
});

// --- flattenSchema / schemaSectionOrder -----------------------------------

test('schemaSectionOrder matches config/concertino.schema.json\'s own top-level declaration order', () => {
  const schema = configLib.loadSchema();
  const order = configLib.schemaSectionOrder(schema);
  assert.deepEqual(order, [
    'harnesses', 'project', 'ticketProvider', 'specProvider', 'worktree', 'devServers',
    'gates', 'gateReuse', 'canonicalDocs', 'ui', 'dashboard', 'budgets', 'models', 'modelTiers',
    'providers', 'speeds', 'agentMerge', 'ci', 'costTracking', 'agentGuard', 'yieldGuard', 'devData', 'commitTrailer',
  ]);
});

test('flattenSchema resolves $ref for models/modelTiers/devServers', () => {
  const schema = configLib.loadSchema();
  const flat = configLib.flattenSchema(schema, {});
  assert.ok(flat.has('models.claude-code.skeptic'));
  assert.ok(flat.has('modelTiers.claude-code.standard'));
  assert.ok(flat.has('devServers.frontend.health'));
});

test('flattenSchema carries description/type/enum/default through for a representative field', () => {
  const schema = configLib.loadSchema();
  const flat = configLib.flattenSchema(schema, {});
  const entry = flat.get('dashboard.maxConcurrent');
  assert.equal(entry.type, 'integer');
  assert.equal(entry.default, 2);
  assert.match(entry.description, /maxConcurrent/i);

  const enumEntry = flat.get('ui.tool');
  assert.deepEqual(enumEntry.enum, ['playwright', 'none']);
});

test('getAtPath reads a nested value and returns undefined for a missing path', () => {
  assert.equal(configLib.getAtPath({ a: { b: 1 } }, 'a.b'), 1);
  assert.equal(configLib.getAtPath({ a: {} }, 'a.b.c'), undefined);
  assert.equal(configLib.getAtPath({}, 'a.b'), undefined);
});

// --- CON-63: opencode harness + providers.ollama ---------------------------

test('opencode is accepted as a valid harness with no "unknown harnesses" error', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({ harnesses: ['opencode'] }), { out: __dirname });
  assert.equal(errors.filter((e) => e.path === 'harnesses').length, 0);
});

test('withDefaults leaves the default harnesses list unchanged (opencode not added)', () => {
  const c = configLib.withDefaults({
    project: { name: 'p' }, ticketProvider: { kind: 'github' }, specProvider: { kind: 'none' },
    worktree: { ports: { frontendBase: 1, backendBase: 2 } }, gates: [],
  });
  assert.deepEqual(c.harnesses, ['claude-code', 'codex']);
});

test('providers.ollama accepted with no errors attributable to the providers block', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['codex'],
    providers: { ollama: { baseUrl: 'http://localhost:11434', harnesses: ['codex'], models: { executor: 'llama3.1:70b' } } },
  }), { out: __dirname });
  assert.equal(errors.filter((e) => e.path.startsWith('providers.')).length, 0);
});

test('absent providers is a no-op: collectConfigIssues reports nothing for the Providers section', () => {
  const { errors, warnings } = configLib.collectConfigIssues(baseConfig({}), { out: __dirname });
  assert.equal(errors.filter((e) => e.path.startsWith('providers.')).length, 0);
  assert.equal(warnings.filter((w) => w.path.startsWith('providers.')).length, 0);
});

function ollamaBase(over) {
  const c = configLib.withDefaults({
    project: { name: 'p' }, ticketProvider: { kind: 'github' }, specProvider: { kind: 'none' },
    worktree: { ports: { frontendBase: 1, backendBase: 2 } }, gates: [],
    harnesses: ['codex'],
  });
  c.providers = { ollama: Object.assign({ baseUrl: 'http://localhost:11434', harnesses: ['codex'] }, over) };
  return c;
}

test('resolveModel: provider model map used when harness is Ollama-routed and no explicit override', () => {
  const c = ollamaBase({ models: { executor: 'llama3.1:70b' } });
  assert.equal(configLib.resolveModel(c, 'codex', 'executor'), 'llama3.1:70b');
});

test('resolveModel: explicit models.<harness>.<role> override wins over the provider model map', () => {
  const c = ollamaBase({ models: { executor: 'llama3.1:70b' } });
  c.models.codex.executor = 'codex-mini-latest';
  assert.equal(configLib.resolveModel(c, 'codex', 'executor'), 'codex-mini-latest');
});

test('resolveModel: claude-code is NOT routed through the provider model map on the gateway route', () => {
  const c = ollamaBase({ harnesses: ['claude-code'], models: { executor: 'llama3.1:70b' }, gateway: { baseUrl: 'http://gw' } });
  const model = configLib.resolveModel(c, 'claude-code', 'executor');
  assert.notEqual(model, 'llama3.1:70b');
  assert.equal(model, 'sonnet');
});

test('resolveModel: claude-code IS routed through the provider model map on the direct route (CON-75, no gateway configured)', () => {
  const c = ollamaBase({ harnesses: ['claude-code'], models: { executor: 'qwen3:8b' } });
  assert.equal(configLib.resolveModel(c, 'claude-code', 'executor'), 'qwen3:8b');
});

test('resolveModel: a fourth/unknown harness falls back to FALLBACK_MODEL[\'claude-code\'], never a bare ternary default', () => {
  const c = configLib.withDefaults({
    project: { name: 'p' }, ticketProvider: { kind: 'github' }, specProvider: { kind: 'none' },
    worktree: { ports: { frontendBase: 1, backendBase: 2 } }, gates: [],
  });
  assert.equal(configLib.resolveModel(c, 'some-future-harness', 'executor'), configLib.FALLBACK_MODEL['claude-code']);
});

test('isOllamaRouted: true only when harness is in providers.ollama.harnesses and no explicit override', () => {
  const c = ollamaBase({});
  assert.equal(configLib.isOllamaRouted(c, 'codex', 'executor'), true);
  c.models.codex.executor = 'gpt-5.1-codex';
  assert.equal(configLib.isOllamaRouted(c, 'codex', 'executor'), false);
});

// --- CON-75: claude-code direct route (no gateway) ---------------------

test('isOllamaRouted: claude-code IS routed on the direct route (no gateway configured)', () => {
  const c = ollamaBase({ harnesses: ['claude-code'] });
  assert.equal(configLib.isOllamaRouted(c, 'claude-code', 'executor'), true);
});

test('isOllamaRouted: claude-code is excluded on the gateway route', () => {
  const c = ollamaBase({ harnesses: ['claude-code'], gateway: { baseUrl: 'http://gw' } });
  assert.equal(configLib.isOllamaRouted(c, 'claude-code', 'executor'), false);
});

test('isOllamaRouted: claude-code with an explicit override is excluded on either route', () => {
  const direct = ollamaBase({ harnesses: ['claude-code'] });
  direct.models['claude-code'].executor = 'sonnet';
  assert.equal(configLib.isOllamaRouted(direct, 'claude-code', 'executor'), false);

  const gateway = ollamaBase({ harnesses: ['claude-code'], gateway: { baseUrl: 'http://gw' } });
  gateway.models['claude-code'].executor = 'sonnet';
  assert.equal(configLib.isOllamaRouted(gateway, 'claude-code', 'executor'), false);
});

test('isOllamaRouted: non-claude-code harnesses are unaffected by the gateway key', () => {
  const c = ollamaBase({ harnesses: ['codex'], gateway: { baseUrl: 'http://gw' } });
  assert.equal(configLib.isOllamaRouted(c, 'codex', 'executor'), true);
});

// Regression: the Models section's alias check pre-dates CON-75 and assumed
// claude-code ALWAYS resolves to a hosted alias (opus/sonnet/haiku or a
// claude-* string) — true unconditionally back when isOllamaRouted excluded
// claude-code entirely. On the direct route resolveModel can now legitimately
// return a real Ollama model id (e.g. "qwen3:8b"), which must not be flagged
// as an "unrecognized alias".
test('validation: a real Ollama model id for claude-code on the direct route is not warned as an unrecognized alias', () => {
  const { warnings } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['claude-code'],
    providers: {
      ollama: {
        baseUrl: 'http://localhost:11434',
        harnesses: ['claude-code'],
        models: { orchestrator: 'qwen3:8b', executor: 'qwen3:8b', evaluator: 'qwen3:8b', skeptic: 'qwen3:8b', auditor: 'qwen3:8b' },
      },
    },
  }), { out: __dirname });
  assert.equal(warnings.filter((w) => w.path.startsWith('models.claude-code')).length, 0);
});

test('validation: a genuinely bad claude-code model still warns on the gateway route (baseline unchanged)', () => {
  const { warnings } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['claude-code'],
    models: { 'claude-code': { executor: 'not-a-real-alias' } },
  }), { out: __dirname });
  assert.ok(warnings.some((w) => w.path === 'models.claude-code.executor'));
});

test('validation passes on the direct route: claude-code + baseUrl + no gateway (CON-75)', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['claude-code'],
    providers: { ollama: { baseUrl: 'http://localhost:11434', harnesses: ['claude-code'] } },
  }), { out: __dirname });
  assert.equal(errors.filter((e) => e.path.startsWith('providers.ollama.gateway')).length, 0);
});

test('validation fails when providers.ollama.gateway is configured but incomplete (no baseUrl)', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['claude-code'],
    providers: { ollama: { baseUrl: 'http://localhost:11434', harnesses: ['claude-code'], gateway: {} } },
  }), { out: __dirname });
  const err = errors.find((e) => e.path === 'providers.ollama.gateway.baseUrl');
  assert.ok(err, 'expected an error at providers.ollama.gateway.baseUrl');
});

test('validation passes with a complete gateway configured (unchanged)', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['claude-code'],
    providers: { ollama: { baseUrl: 'http://localhost:11434', harnesses: ['claude-code'], gateway: { baseUrl: 'http://localhost:4000' } } },
  }), { out: __dirname });
  assert.equal(errors.filter((e) => e.path.startsWith('providers.ollama.gateway')).length, 0);
});

test('providers.ollama.harnesses naming a harness this project has not configured is rejected', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['claude-code'],
    providers: { ollama: { baseUrl: 'http://localhost:11434', harnesses: ['codex'] } },
  }), { out: __dirname });
  assert.ok(errors.some((e) => e.path === 'providers.ollama.harnesses'));
});

test('providers.ollama.baseUrl must be a non-empty string when providers.ollama is present', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({
    harnesses: ['codex'],
    providers: { ollama: { baseUrl: '', harnesses: ['codex'] } },
  }), { out: __dirname });
  assert.ok(errors.some((e) => e.path === 'providers.ollama.baseUrl'));
});

// --- CON-62: VALID_HARNESSES / per-ticket harness override --------------

test('VALID_HARNESSES is the exact implemented-adapter set, in order', () => {
  assert.deepEqual(configLib.VALID_HARNESSES, ['claude-code', 'codex', 'opencode']);
});

test('parseHarnessOverrideLabels: no matching label -> null', () => {
  assert.equal(configLib.parseHarnessOverrideLabels([]), null);
  assert.equal(configLib.parseHarnessOverrideLabels(['bug', 'p1']), null);
  assert.equal(configLib.parseHarnessOverrideLabels(undefined), null);
});

test('parseHarnessOverrideLabels: one matching label -> its value', () => {
  assert.deepEqual(configLib.parseHarnessOverrideLabels(['bug', 'harness:codex']), ['codex']);
});

test('parseHarnessOverrideLabels: more than one matching label -> every value (caller decides ambiguous)', () => {
  assert.deepEqual(
    configLib.parseHarnessOverrideLabels(['harness:codex', 'harness:claude-code']),
    ['codex', 'claude-code'],
  );
});

test('classifyHarnessOverride: no label -> no-override', () => {
  assert.deepEqual(configLib.classifyHarnessOverride([]), { kind: 'no-override' });
});

test('classifyHarnessOverride: implemented value -> valid', () => {
  assert.deepEqual(configLib.classifyHarnessOverride(['harness:codex']), { kind: 'valid', value: 'codex' });
});

test('classifyHarnessOverride: opencode (CON-63) is an implemented value -> valid', () => {
  // The new combination this merge creates: CON-62's per-ticket override
  // mechanism must recognize CON-63's third harness as implemented, not
  // just claude-code/codex.
  assert.deepEqual(configLib.classifyHarnessOverride(['harness:opencode']), { kind: 'valid', value: 'opencode' });
});

test('classifyHarnessOverride: unimplemented value -> invalid', () => {
  assert.deepEqual(
    configLib.classifyHarnessOverride(['harness:local-llm']),
    { kind: 'invalid', value: 'local-llm' },
  );
});

test('classifyHarnessOverride: two harness: labels -> ambiguous', () => {
  assert.deepEqual(
    configLib.classifyHarnessOverride(['harness:codex', 'harness:claude-code']),
    { kind: 'ambiguous', values: ['codex', 'claude-code'] },
  );
});

// --- CON-62: collectConfigIssues renders opts.ticketHarnessCheck ----------
// (design.md Decision 6 / tasks.md 4.4 option (a)) — the network fetch
// itself lives in bin/concertino (untestable here without mocking the
// network); these tests exercise the already-classified shape it hands in.

test('ticketHarnessCheck omitted -> no ticket-harness line, no new errors (tasks.md 4.5 no-op)', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({}), { out: __dirname });
  assert.equal(errors.filter((e) => e.path === 'ticket.harness').length, 0);
});

test('ticketHarnessCheck kind=no-override -> informational, no error', () => {
  const emitted = [];
  const { errors } = configLib.collectConfigIssues(baseConfig({}), {
    out: __dirname,
    ticketHarnessCheck: { ticketId: 'CON-1', kind: 'no-override' },
    emit: { ok: (label, val) => emitted.push([label, val]) },
  });
  assert.equal(errors.length, 0);
  assert.ok(emitted.some(([, val]) => /CON-1 has no harness override/.test(String(val))));
});

test('ticketHarnessCheck kind=valid -> informational, names ticket + value, no error', () => {
  const emitted = [];
  const { errors } = configLib.collectConfigIssues(baseConfig({}), {
    out: __dirname,
    ticketHarnessCheck: { ticketId: 'CON-1', kind: 'valid', value: 'codex' },
    emit: { ok: (label, val) => emitted.push([label, val]) },
  });
  assert.equal(errors.length, 0);
  assert.ok(emitted.some(([, val]) => /CON-1 declares harness:codex/.test(String(val))));
  assert.ok(emitted.some(([, val]) => /takes precedence/.test(String(val))));
});

test('ticketHarnessCheck kind=invalid -> validation error naming ticket + value', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({}), {
    out: __dirname,
    ticketHarnessCheck: { ticketId: 'CON-1', kind: 'invalid', value: 'local-llm' },
  });
  const e = errors.find((e) => e.path === 'ticket.harness');
  assert.ok(e, 'expected a ticket.harness error');
  assert.match(e.message, /CON-1/);
  assert.match(e.message, /local-llm/);
});

test('ticketHarnessCheck kind=ambiguous -> validation error naming every value', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({}), {
    out: __dirname,
    ticketHarnessCheck: { ticketId: 'CON-1', kind: 'ambiguous', values: ['codex', 'claude-code'] },
  });
  const e = errors.find((e) => e.path === 'ticket.harness');
  assert.ok(e, 'expected a ticket.harness error');
  assert.match(e.message, /CON-1/);
  assert.match(e.message, /codex/);
  assert.match(e.message, /claude-code/);
});

test('ticketHarnessCheck kind=unsupported-provider -> informational, no error', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({}), {
    out: __dirname,
    ticketHarnessCheck: { ticketId: 'CON-1', kind: 'unsupported-provider', providerKind: 'manual' },
  });
  assert.equal(errors.filter((e) => e.path === 'ticket.harness').length, 0);
});

// --- agentMerge.protectedPaths (CON-193) ------------------------------------

test('withDefaults normalizes agentMerge.protectedPaths to [] when omitted', () => {
  const cfg = configLib.withDefaults(baseConfig({ agentMerge: { enabled: true } }));
  assert.deepEqual(cfg.agentMerge.protectedPaths, []);
});

test('withDefaults preserves a configured agentMerge.protectedPaths array in order', () => {
  const cfg = configLib.withDefaults(
    baseConfig({ agentMerge: { enabled: true, protectedPaths: ['record/**', 'CHARTER.md', 'scripts/check-*.sh'] } })
  );
  assert.deepEqual(cfg.agentMerge.protectedPaths, ['record/**', 'CHARTER.md', 'scripts/check-*.sh']);
});

test('collectConfigIssues rejects a non-array agentMerge.protectedPaths', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: 'record/**' } }),
    { out: __dirname }
  );
  const e = errors.find((e) => e.path === 'agentMerge.protectedPaths');
  assert.ok(e, 'expected an agentMerge.protectedPaths error');
  assert.match(e.message, /must be an array/);
});

test('collectConfigIssues rejects a non-string entry in agentMerge.protectedPaths, naming index and value', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: ['record/**', 42] } }),
    { out: __dirname }
  );
  const e = errors.find((e) => e.path === 'agentMerge.protectedPaths[1]');
  assert.ok(e, 'expected an agentMerge.protectedPaths[1] error');
  assert.match(e.message, /must be a string/);
  assert.match(e.message, /42/);
});

test('collectConfigIssues rejects an empty-string entry in agentMerge.protectedPaths, naming index', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: ['record/**', ''] } }),
    { out: __dirname }
  );
  const e = errors.find((e) => e.path === 'agentMerge.protectedPaths[1]');
  assert.ok(e, 'expected an agentMerge.protectedPaths[1] error');
  assert.match(e.message, /empty string/);
});

test('collectConfigIssues accepts a well-formed agentMerge.protectedPaths array', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: ['record/**', 'CHARTER.md'] } }),
    { out: __dirname }
  );
  assert.equal(errors.filter((e) => e.path.startsWith('agentMerge.protectedPaths')).length, 0);
});

test('collectConfigIssues is silent on agentMerge.protectedPaths when the key is absent', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false } }),
    { out: __dirname }
  );
  assert.equal(errors.filter((e) => e.path.startsWith('agentMerge.protectedPaths')).length, 0);
});

// --- agentMerge.protectedPaths: POSITIVE plain-glob allowlist (CON-193,
// skeptic-final-2.md, standing constraint C3 — the SECOND fail-open a
// denylist let through) --------------------------------------------------
// Round 1 shipped `entry.startsWith('!') || entry.startsWith(':')` — a
// denylist of the ONE shape a review demonstrated. Round 2's skeptic
// defeated it in under 15 minutes with a THIRD shape neither prefix check
// fires on: a leading space (`" !record/**"` starts with neither `!` nor
// `:`), which git still silently matches as nothing when handed
// `:(glob) !record/**`. isPlainRelativeGlob replaces the denylist with a
// POSITIVE accept pattern: reject anything that is NOT recognizably a
// plain relative glob, with no per-character knowledge of what `!`/`:`/
// whitespace individually "mean" to git.

test('isPlainRelativeGlob accepts a plain relative glob', () => {
  assert.equal(configLib.isPlainRelativeGlob('record/**'), true);
  assert.equal(configLib.isPlainRelativeGlob('CHARTER.md'), true);
  assert.equal(configLib.isPlainRelativeGlob('scripts/check-*.sh'), true);
});

test('isPlainRelativeGlob rejects a leading "!" (exclude short-form)', () => {
  assert.equal(configLib.isPlainRelativeGlob('!record/**'), false);
});

test('isPlainRelativeGlob rejects a leading ":" in any form', () => {
  assert.equal(configLib.isPlainRelativeGlob(':(exclude)record/**'), false);
  assert.equal(configLib.isPlainRelativeGlob(':(top,exclude)record/**'), false);
  assert.equal(configLib.isPlainRelativeGlob(':(icase)record/**'), false);
  assert.equal(configLib.isPlainRelativeGlob(':!record/**'), false);
  assert.equal(configLib.isPlainRelativeGlob(':^record/**'), false);
});

test('isPlainRelativeGlob rejects leading/trailing/embedded whitespace, never silently trims', () => {
  assert.equal(configLib.isPlainRelativeGlob(' !record/**'), false);
  assert.equal(configLib.isPlainRelativeGlob('record/** '), false);
  assert.equal(configLib.isPlainRelativeGlob('record/ **'), false);
  assert.equal(configLib.isPlainRelativeGlob('   '), false);
});

test('isPlainRelativeGlob rejects ".." (path escape), a leading "/", and a trailing "/"', () => {
  assert.equal(configLib.isPlainRelativeGlob('../etc/passwd'), false);
  assert.equal(configLib.isPlainRelativeGlob('/absolute/path'), false);
  assert.equal(configLib.isPlainRelativeGlob('record/'), false);
});

test('isPathspecMagic is the negation of isPlainRelativeGlob (back-compat wrapper)', () => {
  assert.equal(configLib.isPathspecMagic('!record/**'), true);
  assert.equal(configLib.isPathspecMagic(' !record/**'), true);
  assert.equal(configLib.isPathspecMagic('record/**'), false);
});

test('collectConfigIssues rejects a leading-"!" protectedPaths entry, naming index and value', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: ['record/**', '!record/**'] } }),
    { out: __dirname }
  );
  const e = errors.find((e) => e.path === 'agentMerge.protectedPaths[1]');
  assert.ok(e, 'expected an agentMerge.protectedPaths[1] error');
  assert.match(e.message, /plain relative glob/);
  assert.match(e.message, /!record\/\*\*/);
});

test('collectConfigIssues rejects a leading-":" protectedPaths entry (:(exclude) magic), naming index and value', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: [':(exclude)record/**'] } }),
    { out: __dirname }
  );
  const e = errors.find((e) => e.path === 'agentMerge.protectedPaths[0]');
  assert.ok(e, 'expected an agentMerge.protectedPaths[0] error');
  assert.match(e.message, /plain relative glob/);
});

test('collectConfigIssues accepts protectedPaths entries that are recognizably plain globs', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: ['record/**', 'CHARTER.md', 'scripts/check-*.sh'] } }),
    { out: __dirname }
  );
  assert.equal(errors.filter((e) => e.path.startsWith('agentMerge.protectedPaths')).length, 0);
});

// --- CON-193 regression tests (skeptic-final-2.md, C3): both shapes that
// have EVER defeated a prior version of this guard, committed so neither
// can silently regress again. Each test below is paired with a live
// demonstration (recorded in the delivery report, not re-run automatically
// here) that it goes RED against the specific prior predicate it regresses:
//
//   - "!record/**" (round-1 shape): red against a PRE-CON-193 baseline that
//     had no magic/allowlist check at all (only non-array/non-string/
//     empty-string validation) — that baseline reports zero errors for
//     this entry.
//   - " !record/**" (round-2 shape, leading space): red against the
//     CYCLE-2 denylist predicate specifically
//     (`entry.startsWith('!') || entry.startsWith(':')`), which returns
//     `false` (wrongly: "not magic") for this exact string since it starts
//     with a space, not `!` or `:`.
//
// Both are green against the CURRENT isPlainRelativeGlob allowlist, which
// this test file exercises directly below (not a reconstruction).

test('regression: "!record/**" (round-1 shape) is rejected by the current allowlist', () => {
  assert.equal(configLib.isPlainRelativeGlob('!record/**'), false);
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: ['!record/**'] } }),
    { out: __dirname }
  );
  assert.ok(errors.find((e) => e.path === 'agentMerge.protectedPaths[0]'), 'expected a rejection');
});

test('regression: " !record/**" (round-2 leading-space shape) is rejected by the current allowlist', () => {
  assert.equal(configLib.isPlainRelativeGlob(' !record/**'), false);
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ agentMerge: { enabled: false, protectedPaths: [' !record/**'] } }),
    { out: __dirname }
  );
  assert.ok(errors.find((e) => e.path === 'agentMerge.protectedPaths[0]'), 'expected a rejection');
});

// --- Agent-merge (CON-88 agent-merge-permission-preflight) -----------------
// collectConfigIssues' new "Agent-merge" section shells out to the real
// scripts/concertino/check-agent-merge-permission.sh against `opts.out` — a
// throwaway git repo with a real copy of the script is built per test
// (never this checkout's own .claude/), mirroring the isolation
// check-merge-readiness.test.sh already uses at the shell-test layer.
const REPO_SCRIPT = path.join(__dirname, '..', 'core', 'scripts', 'check-agent-merge-permission.sh');
const REPO_MERGE_SETTINGS = path.join(__dirname, '..', 'core', 'scripts', 'lib', 'merge-settings.cjs');
// CON-236: the check also reads the user's settings.json. These tests run it
// under a scratch HOME and no CLAUDE_CONFIG_DIR, so the real settings of
// whoever runs the suite are never read (each test file is its own process).
process.env.HOME = require('./support/tmp').mkTmpDir('concertino-home-');
delete process.env.CLAUDE_CONFIG_DIR;

function agentMergeProject({ settings, noScript } = {}) {
  const dir = mkTmpDir('concertino-agentmerge-');
  execSync('git init -q -b main', { cwd: dir });
  execSync('git -c user.email=t@t.test -c user.name=t commit -q --allow-empty -m init', { cwd: dir });
  // `noScript`: the actual first-touch state for this whole feature — a
  // project that turned `agentMerge.enabled: true` on but has never run
  // `concertino sync` yet, so `scripts/concertino/` doesn't exist at all.
  // Every OTHER helper call below (and every pre-existing test in this
  // file) pre-copies the script first — this is deliberately the one path
  // that does not (skeptic-final-1.md Change Request 1: none of the
  // pre-fix tests exercised "the script itself is missing", only "the
  // script runs and reports FAIL").
  if (!noScript) {
    fs.mkdirSync(path.join(dir, 'scripts', 'concertino'), { recursive: true });
    fs.copyFileSync(REPO_SCRIPT, path.join(dir, 'scripts', 'concertino', 'check-agent-merge-permission.sh'));
    fs.chmodSync(path.join(dir, 'scripts', 'concertino', 'check-agent-merge-permission.sh'), 0o755);
    fs.mkdirSync(path.join(dir, 'scripts', 'concertino', 'lib'), { recursive: true });
    fs.copyFileSync(REPO_MERGE_SETTINGS, path.join(dir, 'scripts', 'concertino', 'lib', 'merge-settings.cjs'));
  }
  // Agent-merge is on in the project config, as it is whenever this check runs
  // from doctor and validate. It decides whether `concertino sync` is the fix.
  fs.writeFileSync(path.join(dir, 'concertino.config.json'), JSON.stringify({ agentMerge: { enabled: true } }));
  if (settings !== undefined) {
    fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify(settings));
  }
  return dir;
}

const BOTH_RULES_SETTINGS = { permissions: { allow: ['Bash(gh pr merge:*)', 'Task(concertino-auditor)', 'Bash(scripts/concertino/merge-pr.sh:*)'] } };
const ONE_RULE_SETTINGS = { permissions: { allow: ['Bash(gh pr merge:*)'] } };

test('agentMergePermissionRules returns the three required Claude Code allow rules', () => {
  assert.deepEqual(configLib.agentMergePermissionRules(), ['Bash(gh pr merge:*)', 'Task(concertino-auditor)', 'Bash(scripts/concertino/merge-pr.sh:*)']);
});

test('Agent-merge section: enabled + claude-code + grant present -> ok, no warning', () => {
  const dir = agentMergeProject({ settings: BOTH_RULES_SETTINGS });
  try {
    const emitted = { ok: [], warn: [] };
    const { errors, warnings } = configLib.collectConfigIssues(
      baseConfig({ agentMerge: { enabled: true, mergeMethod: 'squash' }, costTracking: { tokens: false } }),
      { out: dir, emit: { section: () => {}, ok: (l, v) => emitted.ok.push([l, v]), warn: (m) => emitted.warn.push(m) } },
    );
    assert.equal(errors.length, 0);
    assert.equal(warnings.filter((w) => w.path === 'agentMerge.permissions').length, 0);
    assert.ok(emitted.ok.some(([label]) => label === 'agentMerge.permissions'));
    assert.equal(emitted.warn.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Agent-merge section: enabled + claude-code + grant missing one rule -> warning naming it', () => {
  const dir = agentMergeProject({ settings: ONE_RULE_SETTINGS });
  try {
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ agentMerge: { enabled: true, mergeMethod: 'squash' } }),
      { out: dir },
    );
    const w = warnings.find((w) => w.path === 'agentMerge.permissions');
    assert.ok(w, 'expected an agentMerge.permissions warning');
    assert.match(w.message, /Task\(concertino-auditor\)/);
    assert.match(w.message, /concertino sync/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Agent-merge section: enabled + claude-code + no settings.json -> warning', () => {
  const dir = agentMergeProject();
  try {
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ agentMerge: { enabled: true, mergeMethod: 'squash' } }),
      { out: dir },
    );
    const w = warnings.find((w) => w.path === 'agentMerge.permissions');
    assert.ok(w, 'expected an agentMerge.permissions warning');
    assert.match(w.message, /no \.claude\/settings\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Agent-merge section: disabled -> section entirely silent', () => {
  const dir = agentMergeProject();
  try {
    const emitted = { section: [] };
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ agentMerge: { enabled: false, mergeMethod: 'squash' } }),
      { out: dir, emit: { section: (t) => emitted.section.push(t) } },
    );
    assert.equal(warnings.filter((w) => w.path === 'agentMerge.permissions').length, 0);
    assert.ok(!emitted.section.includes('Agent-merge'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Agent-merge section: claude-code absent from harnesses -> section entirely silent', () => {
  const dir = agentMergeProject();
  try {
    const emitted = { section: [] };
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ harnesses: ['codex'], agentMerge: { enabled: true, mergeMethod: 'squash' } }),
      { out: dir, emit: { section: (t) => emitted.section.push(t) } },
    );
    assert.equal(warnings.filter((w) => w.path === 'agentMerge.permissions').length, 0);
    assert.ok(!emitted.section.includes('Agent-merge'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkAgentMergePermission returns null (not applicable) when agentMerge is disabled', () => {
  assert.equal(configLib.checkAgentMergePermission(baseConfig({ agentMerge: { enabled: false } }), __dirname), null);
});

test('checkAgentMergePermission returns null (not applicable) when claude-code is not configured', () => {
  assert.equal(
    configLib.checkAgentMergePermission(baseConfig({ harnesses: ['codex'], agentMerge: { enabled: true } }), __dirname),
    null,
  );
});

test('checkAgentMergePermission returns { ok: true } when the grant is present', () => {
  const dir = agentMergeProject({ settings: BOTH_RULES_SETTINGS });
  try {
    const result = configLib.checkAgentMergePermission(baseConfig({ agentMerge: { enabled: true } }), dir);
    assert.deepEqual(result, { ok: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- CON-88 skeptic-final-1.md Change Request 1 ----------------------------
// A project that turned agentMerge.enabled on but has never run
// `concertino sync` yet has no scripts/concertino/ at all — the check
// script itself is missing, not merely reporting FAIL. Before the fix,
// execFileSync's raw `spawnSync ... ENOENT` leaked into the reason text;
// the fix must return a clean, on-brand reason instead, naming what's
// missing (AC1's own wording) rather than an internal path/errno.

test('checkAgentMergePermission: the check script itself missing (never synced) returns a clean reason, not a raw ENOENT', () => {
  const dir = agentMergeProject({ noScript: true });
  try {
    const result = configLib.checkAgentMergePermission(baseConfig({ agentMerge: { enabled: true } }), dir);
    assert.equal(result.ok, false);
    assert.match(result.reason, /check-agent-merge-permission\.sh not found/);
    assert.doesNotMatch(result.reason, /ENOENT/);
    assert.doesNotMatch(result.reason, /spawnSync/);
    // The raw reason deliberately does NOT carry its own "run `concertino
    // sync`" clause any more (skeptic-final-2.md Change Request 2) — that's
    // withAgentMergeFixHint's job, exercised below and in the
    // "Agent-merge section" test, so it's said exactly once at render time.
    assert.doesNotMatch(result.reason, /concertino sync/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Agent-merge section: the check script itself missing (never synced) warns cleanly, not with a raw ENOENT', () => {
  const dir = agentMergeProject({ noScript: true });
  try {
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ agentMerge: { enabled: true, mergeMethod: 'squash' } }),
      { out: dir },
    );
    const w = warnings.find((w) => w.path === 'agentMerge.permissions');
    assert.ok(w, 'expected an agentMerge.permissions warning');
    assert.match(w.message, /check-agent-merge-permission\.sh not found/);
    assert.doesNotMatch(w.message, /ENOENT/);
    assert.doesNotMatch(w.message, /spawnSync/);
    // The rendered message carries exactly one "run `concertino sync`"
    // instruction, not zero and not two.
    const hits = (w.message.match(/concertino sync/g) || []).length;
    assert.equal(hits, 1, `expected exactly one "concertino sync" mention, got ${hits}: ${w.message}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- CON-88 skeptic-final-2.md Change Request 2 -----------------------------
// withAgentMergeFixHint must never double the "run `concertino sync`"
// instruction when the underlying reason already carries one of its own
// (e.g. the shell script's own "no .claude/settings.json found" message, if
// it or a future message ever embeds that phrase again).

test('withAgentMergeFixHint appends the sync instruction once to the one reason that has no fix of its own', () => {
  const msg = configLib.withAgentMergeFixHint('scripts/concertino/check-agent-merge-permission.sh not found');
  const hits = (msg.match(/concertino sync/g) || []).length;
  assert.equal(hits, 1);
});

// CON-236: the script names its own fix for every other failure, and sync is
// not always it (a deny rule, an unreadable file, agent-merge off in the config).
test('withAgentMergeFixHint adds nothing to a reason the script already explained', () => {
  const reason = 'missing permission rule: Bash(gh pr merge:*); fix: run `concertino sync` in the main checkout';
  assert.equal(configLib.withAgentMergeFixHint(reason), reason);
  const deny = '/x/.claude/settings.json has a deny rule that covers gh pr merge: Bash(gh pr merge:*); fix: the owner decides';
  assert.equal(configLib.withAgentMergeFixHint(deny), deny);
});

test('withAgentMergeFixHint does not double the instruction when reason already has one', () => {
  const msg = configLib.withAgentMergeFixHint('no .claude/settings.json found — run `concertino sync`');
  const hits = (msg.match(/concertino sync/g) || []).length;
  assert.equal(hits, 1);
});

// --- CON-88 skeptic-final-2.md Change Request 1 -----------------------------
// Both required permission rules missing at once (an empty/irrelevant
// permissions.allow) is at least as likely a first-touch scenario as either
// state the round-1 regression tests cover — the check script writes one
// "FAIL <msg>" line per missing rule, and the fix must collapse that into a
// single-line reason before it ever reaches a single-line warn() renderer.

test('checkAgentMergePermission: both rules missing collapses the two-line stderr into one clean, single-line reason', () => {
  const dir = agentMergeProject({ settings: { permissions: { allow: [] } } });
  try {
    const result = configLib.checkAgentMergePermission(baseConfig({ agentMerge: { enabled: true } }), dir);
    assert.equal(result.ok, false);
    assert.doesNotMatch(result.reason, /\n/, 'reason must not contain an embedded newline');
    assert.doesNotMatch(result.reason, /^FAIL /, 'reason must not carry a leading FAIL token');
    assert.match(result.reason, /Bash\(gh pr merge:\*\)/);
    assert.match(result.reason, /Task\(concertino-auditor\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Agent-merge section: both rules missing renders as one coherent single-line warning', () => {
  const dir = agentMergeProject({ settings: { permissions: { allow: [] } } });
  try {
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ agentMerge: { enabled: true, mergeMethod: 'squash' } }),
      { out: dir },
    );
    const w = warnings.find((w) => w.path === 'agentMerge.permissions');
    assert.ok(w, 'expected an agentMerge.permissions warning');
    assert.doesNotMatch(w.message, /\n/, 'rendered warning must not contain an embedded newline');
    assert.doesNotMatch(w.message, /^FAIL /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- CON-44: local ticket provider — withDefaults normalises manual -------
const { withDefaults } = require('../lib/config');
const { mkTmpDir } = require('./support/tmp');

test('withDefaults normalises the deprecated manual kind to local', () => {
  const c = withDefaults(baseConfig({ ticketProvider: { kind: 'manual', idExample: 'ABC-123' } }));
  assert.equal(c.ticketProvider.kind, 'local');
});

test('withDefaults leaves linear and github alone', () => {
  assert.equal(withDefaults(baseConfig({ ticketProvider: { kind: 'linear' } })).ticketProvider.kind, 'linear');
  assert.equal(withDefaults(baseConfig({ ticketProvider: { kind: 'github' } })).ticketProvider.kind, 'github');
});

// --- track-per-run-cost-spend: costTracking config + checkCostTrackingHook -
// Unlike Agent-merge's checkAgentMergePermission, this check is pure JS (no
// orchestrator.md consumer needs it outside Node — see checkCostTrackingHook's
// own header comment) — no shell-script fixture, just a throwaway dir with an
// optional .claude/settings.json.

function costTrackingProject({ settings } = {}) {
  const dir = mkTmpDir('concertino-costtracking-');
  if (settings !== undefined) {
    fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify(settings));
  }
  return dir;
}

const REPORT_COST_HOOK_ENTRY = { matcher: '', hooks: [{ type: 'command', command: 'scripts/concertino/report-cost.sh' }] };
const BOTH_COST_HOOKS_SETTINGS = { hooks: { Stop: [REPORT_COST_HOOK_ENTRY], SessionEnd: [REPORT_COST_HOOK_ENTRY], SubagentStop: [REPORT_COST_HOOK_ENTRY] } };
const ONE_COST_HOOK_SETTINGS = { hooks: { Stop: [REPORT_COST_HOOK_ENTRY], SessionEnd: [REPORT_COST_HOOK_ENTRY] } };

test('withDefaults gives costTracking.enabled=false and tokens=true by default', () => {
  const c = withDefaults(baseConfig({}));
  assert.deepEqual(c.costTracking, { enabled: false, tokens: true });
});

test('checkCostTrackingHook returns null (not applicable) when tracking is off', () => {
  assert.equal(configLib.checkCostTrackingHook(baseConfig({ costTracking: { enabled: false } }), __dirname), null);
});

test('checkCostTrackingHook returns null (not applicable) when claude-code is not configured', () => {
  assert.equal(
    configLib.checkCostTrackingHook(baseConfig({ harnesses: ['codex'], costTracking: { enabled: true } }), __dirname),
    null,
  );
});

test('checkCostTrackingHook returns { ok: true } when both hook entries are present', () => {
  const dir = costTrackingProject({ settings: BOTH_COST_HOOKS_SETTINGS });
  try {
    const result = configLib.checkCostTrackingHook(baseConfig({ costTracking: { enabled: true } }), dir);
    assert.deepEqual(result, { ok: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkCostTrackingHook: only SessionEnd present -> ok:false naming the missing SubagentStop entry', () => {
  const dir = costTrackingProject({ settings: ONE_COST_HOOK_SETTINGS });
  try {
    const result = configLib.checkCostTrackingHook(baseConfig({ costTracking: { enabled: true } }), dir);
    assert.equal(result.ok, false);
    assert.match(result.reason, /SubagentStop/);
    assert.doesNotMatch(result.reason, /SessionEnd/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkCostTrackingHook: no settings.json -> ok:false, clean reason', () => {
  const dir = costTrackingProject();
  try {
    const result = configLib.checkCostTrackingHook(baseConfig({ costTracking: { enabled: true } }), dir);
    assert.equal(result.ok, false);
    assert.match(result.reason, /no \.claude\/settings\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Cost tracking section: enabled + claude-code + both hooks present -> ok, no warning', () => {
  const dir = costTrackingProject({ settings: BOTH_COST_HOOKS_SETTINGS });
  try {
    const emitted = { ok: [], warn: [] };
    const { errors, warnings } = configLib.collectConfigIssues(
      baseConfig({ costTracking: { enabled: true } }),
      { out: dir, emit: { section: () => {}, ok: (l, v) => emitted.ok.push([l, v]), warn: (m) => emitted.warn.push(m) } },
    );
    assert.equal(errors.length, 0);
    assert.equal(warnings.filter((w) => w.path === 'costTracking.hooks').length, 0);
    assert.ok(emitted.ok.some(([label]) => label === 'costTracking.hooks'));
    assert.equal(emitted.warn.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Cost tracking section: disabled -> section entirely silent', () => {
  const dir = costTrackingProject();
  try {
    const emitted = { section: [] };
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ costTracking: { enabled: false } }),
      { out: dir, emit: { section: (t) => emitted.section.push(t) } },
    );
    assert.equal(warnings.filter((w) => w.path === 'costTracking.hooks').length, 0);
    assert.ok(!emitted.section.includes('Cost tracking'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Cost tracking section: claude-code absent from harnesses -> section entirely silent', () => {
  const dir = costTrackingProject();
  try {
    const emitted = { section: [] };
    const { warnings } = configLib.collectConfigIssues(
      baseConfig({ harnesses: ['codex'], costTracking: { enabled: true } }),
      { out: dir, emit: { section: (t) => emitted.section.push(t) } },
    );
    assert.equal(warnings.filter((w) => w.path === 'costTracking.hooks').length, 0);
    assert.ok(!emitted.section.includes('Cost tracking'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('withCostTrackingFixHint appends the instruction once when reason has none', () => {
  const msg = configLib.withCostTrackingFixHint('missing hook entries: SessionEnd, SubagentStop');
  const hits = (msg.match(/concertino sync/g) || []).length;
  assert.equal(hits, 1);
});

test('withCostTrackingFixHint does not double the instruction when reason already has one', () => {
  const msg = configLib.withCostTrackingFixHint('no .claude/settings.json found — run `concertino sync`');
  const hits = (msg.match(/concertino sync/g) || []).length;
  assert.equal(hits, 1);
});

// --- CON-157: devData -------------------------------------------------------

const devDataErrors = (devData) => configLib.collectConfigIssues(baseConfig({ devData }), { out: __dirname })
  .errors.filter((e) => e.path.startsWith('devData'));

test('devData: absent leaves .concertino.env without any DEVDATA line', () => {
  const c = configLib.withDefaults(baseConfig({}));
  assert.equal(c.devData, undefined);
  assert.ok(!renderLib.renderEnv(c).includes('DEVDATA'));
});

test('devData: the rendered values survive being sourced by bash', () => {
  const devData = {
    delete: "psql -c \"delete from t where id = '$CONCERTINO_FIXTURE_ID'\"",
    exists: './db/exists.sh "$CONCERTINO_FIXTURE_KIND"',
    probe: './db/probe.sh',
    timeoutSec: 30,
    exempt: [{ kind: 'audit', reason: "the log's append-only" }],
  };
  assert.deepEqual(devDataErrors(devData), []);
  const env = renderLib.renderEnv(configLib.withDefaults(baseConfig({ devData })));
  const read = (name) => execFileSync('bash', ['-c', 'eval "$1"; printf %s "${!2}"', 'bash', env, name], { encoding: 'utf8' });
  assert.equal(read('CONCERTINO_DEVDATA_DELETE'), devData.delete);
  assert.equal(read('CONCERTINO_DEVDATA_EXISTS'), devData.exists);
  assert.equal(read('CONCERTINO_DEVDATA_PROBE'), devData.probe);
  assert.equal(read('CONCERTINO_DEVDATA_TIMEOUT'), '30');
  assert.deepEqual(JSON.parse(read('CONCERTINO_DEVDATA_EXEMPT')), devData.exempt);
});

test('devData: delete and exists go together, exempt needs kind and reason', () => {
  assert.match(devDataErrors({ delete: 'x' })[0].message, /delete and exists together/);
  assert.match(devDataErrors({ exists: 'x' })[0].message, /delete and exists together/);
  assert.equal(devDataErrors({ probe: 'x' }).length, 0);
  assert.equal(devDataErrors({ exempt: [{ kind: 'audit' }] }).length, 1);
  assert.equal(devDataErrors({ exempt: [{ reason: 'r' }] }).length, 1);
  assert.equal(devDataErrors({ exempt: [{ kind: 'bad kind', reason: 'r' }] }).length, 1);
  assert.equal(devDataErrors({ delete: '', exists: 'x' }).length, 1);
  assert.equal(devDataErrors({ delete: 'a\nb', exists: 'x' }).length, 1);
  assert.equal(devDataErrors({ delete: 'a', exists: 'x', timeoutSec: 0 }).length, 1);
  assert.equal(devDataErrors('yes').length, 1);
});

// --- CON-148: cleanup.skipSync -------------------------------------------
// The point of routing this through config is that the rendered
// .concertino.env survives a re-render. These assert the two halves of that:
// the value reaches renderEnv's output, and omitting the section changes
// nothing at all.

test('cleanup.skipSync defaults to false and is not emitted when absent', () => {
  const c = configLib.withDefaults(baseConfig({}));
  assert.equal(c.cleanup.skipSync, false);

  const env = renderLib.renderEnv(c);
  assert.ok(
    !env.includes('CONCERTINO_CLEANUP_SKIP_SYNC'),
    'a project that omits `cleanup` must get a byte-identical .concertino.env',
  );
});

test('cleanup.skipSync true emits CONCERTINO_CLEANUP_SKIP_SYNC=1', () => {
  const c = configLib.withDefaults(baseConfig({ cleanup: { skipSync: true } }));
  const env = renderLib.renderEnv(c);
  assert.ok(env.includes('CONCERTINO_CLEANUP_SKIP_SYNC=1'));
});

test('cleanup.skipSync false is treated as opt-out, not opt-in', () => {
  // Guards against a truthiness bug: only `=== true` opts in, so an explicit
  // `false` must be indistinguishable from omitting the key.
  const c = configLib.withDefaults(baseConfig({ cleanup: { skipSync: false } }));
  assert.ok(!renderLib.renderEnv(c).includes('CONCERTINO_CLEANUP_SKIP_SYNC'));
});

test('a non-boolean cleanup.skipSync fails validation naming the field and value', () => {
  const { errors } = configLib.collectConfigIssues(
    baseConfig({ cleanup: { skipSync: 'yes' } }),
    { out: __dirname },
  );
  const hit = errors.find((e) => e.path === 'cleanup.skipSync');
  assert.ok(hit, 'expected a cleanup.skipSync error');
  assert.match(hit.message, /must be a boolean/);
  assert.match(hit.message, /"yes"/);
});

test('omitting cleanup entirely produces no cleanup.skipSync diagnostic', () => {
  const { errors } = configLib.collectConfigIssues(baseConfig({}), { out: __dirname });
  assert.equal(errors.filter((e) => e.path === 'cleanup.skipSync').length, 0);
});

// --- CON-195: canonicalDocs bound to auditor/orchestrator must actually
// render, and an unrenderable binding must be a hard validation error, not
// a silent no-op (see openspec/changes/bind-canonical-docs-all-roles). -----

test('docsPlaceholderName maps every role in ROLES to its docs placeholder name', () => {
  const expected = {
    orchestrator: 'docsOrchestrator',
    executor: 'docsExecutor',
    evaluator: 'docsEvaluator',
    skeptic: 'docsSkeptic',
    auditor: 'docsAuditor',
  };
  for (const role of configLib.ROLES) {
    assert.equal(configLib.docsPlaceholderName(role), expected[role]);
  }
});

test('a canonicalDocs entry bound to all five roles validates cleanly (every role template has a placeholder)', () => {
  const cfg = baseConfig({
    canonicalDocs: [{ path: 'CONTRIBUTING.md', bindTo: configLib.ROLES.slice() }],
  });
  // CONTRIBUTING.md exists at this repo's own root — `out` is the repo root
  // via __dirname/'..' so the exists() check on the path also passes.
  const { errors } = configLib.collectConfigIssues(cfg, { out: path.join(__dirname, '..') });
  const hits = errors.filter((e) => e.path.startsWith('canonicalDocs'));
  assert.deepEqual(hits, [], `expected no canonicalDocs errors, got: ${JSON.stringify(hits)}`);
});

test('a canonicalDocs entry bound to an unsupported role fails validation naming the entry and the role', () => {
  const cfg = baseConfig({
    canonicalDocs: [{ path: 'CONTRIBUTING.md', bindTo: ['not-a-real-role'] }],
  });
  const { errors } = configLib.collectConfigIssues(cfg, { out: path.join(__dirname, '..') });
  const hit = errors.find((e) => e.path === 'canonicalDocs[0].bindTo');
  assert.ok(hit, 'expected a canonicalDocs[0].bindTo error');
  assert.match(hit.message, /CONTRIBUTING\.md/);
  assert.match(hit.message, /not-a-real-role/);
});

// CON-261: the two mutation tests below used to rewrite or rename the REAL
// core/roles/auditor.md for the length of the test. Any test running in parallel
// that spawned `concertino sync` or `diff` in that window rendered an auditor
// with no body. They now mutate a temp copy of the pieces collectConfigIssues
// reads (lib/, config/, core/roles/), loaded from the copy so its own REPO
// constant points there.
function repoSubsetCopy() {
  const root = mkTmpDir('con195-repo-copy-');
  const src = path.join(__dirname, '..');
  fs.cpSync(path.join(src, 'lib'), path.join(root, 'lib'), { recursive: true });
  fs.cpSync(path.join(src, 'config'), path.join(root, 'config'), { recursive: true });
  fs.cpSync(path.join(src, 'core', 'roles'), path.join(root, 'core', 'roles'), { recursive: true });
  fs.mkdirSync(path.join(root, 'core', 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(src, 'core', 'scripts', 'lib', 'ci-rollup.cjs'), path.join(root, 'core', 'scripts', 'lib', 'ci-rollup.cjs'));
  fs.copyFileSync(path.join(src, 'core', 'scripts', 'lib', 'merge-settings.cjs'), path.join(root, 'core', 'scripts', 'lib', 'merge-settings.cjs'));
  fs.copyFileSync(path.join(src, 'core', 'scripts', 'lib', 'follow-up-rules.cjs'), path.join(root, 'core', 'scripts', 'lib', 'follow-up-rules.cjs'));
  fs.copyFileSync(path.join(src, 'core', 'scripts', 'lib', 'gate-records.cjs'), path.join(root, 'core', 'scripts', 'lib', 'gate-records.cjs'));
  return { root, lib: require(path.join(root, 'lib', 'config.js')) };
}

test('a canonicalDocs entry bound to a role whose template has no docs placeholder fails validation naming the entry and role (mutation-proven)', () => {
  // Real mutation, not a fixture that can only ever pass: temporarily strip
  // {{block:docsAuditor}} from the REAL core/roles/auditor.md that
  // collectConfigIssues actually reads (REPO/core/roles/<role>.md — design.md
  // Decision 3), confirm the check goes RED, then restore and confirm GREEN.
  const copy = repoSubsetCopy();
  const templatePath = path.join(copy.root, 'core', 'roles', 'auditor.md');
  const original = fs.readFileSync(templatePath, 'utf8');
  const placeholder = '{{block:' + configLib.docsPlaceholderName('auditor') + '}}';
  assert.ok(original.includes(placeholder), 'precondition: the real template must currently carry the placeholder');
  const cfg = baseConfig({ canonicalDocs: [{ path: 'CONTRIBUTING.md', bindTo: ['auditor'] }] });
  try {
    fs.writeFileSync(templatePath, original.split(placeholder).join(''));
    const { errors } = copy.lib.collectConfigIssues(cfg, { out: path.join(__dirname, '..') });
    const hit = errors.find((e) => e.path === 'canonicalDocs[0].bindTo');
    assert.ok(hit, 'RED: expected a canonicalDocs[0].bindTo error once the placeholder is removed');
    assert.match(hit.message, /CONTRIBUTING\.md/);
    assert.match(hit.message, /auditor/);
    assert.match(hit.message, /docsAuditor/);
    // GREEN: the restored template validates clean again.
    fs.writeFileSync(templatePath, original);
    const fresh = repoSubsetCopy();
    try {
      const { errors: errors2 } = fresh.lib.collectConfigIssues(cfg, { out: path.join(__dirname, '..') });
      assert.equal(errors2.filter((e) => e.path === 'canonicalDocs[0].bindTo').length, 0);
    } finally {
      fs.rmSync(fresh.root, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(copy.root, { recursive: true, force: true });
  }
});

test('an unreadable role template degrades to no error (the deliberate "cannot tell" arm), not a false positive (mutation-proven)', () => {
  // Real mutation: temporarily rename core/roles/auditor.md out of the way
  // so REPO/core/roles/auditor.md is unreadable, and confirm the check does
  // NOT fail the entry (design.md Decision 3's deliberate fail-silent arm —
  // an unreadable template is an environment fact, not a config defect).
  const copy = repoSubsetCopy();
  const templatePath = path.join(copy.root, 'core', 'roles', 'auditor.md');
  assert.ok(fs.existsSync(templatePath), 'precondition: the template must exist before hiding it');
  fs.rmSync(templatePath);
  try {
    const cfg = baseConfig({ canonicalDocs: [{ path: 'CONTRIBUTING.md', bindTo: ['auditor'] }] });
    const { errors } = copy.lib.collectConfigIssues(cfg, { out: path.join(__dirname, '..') });
    assert.equal(
      errors.filter((e) => e.path === 'canonicalDocs[0].bindTo').length,
      0,
      'an unreadable template must not itself produce a canonicalDocs bindTo error',
    );
  } finally {
    fs.rmSync(copy.root, { recursive: true, force: true });
  }
  // Sanity: the real template is untouched and readable.
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'core', 'roles', 'auditor.md')));
});

test('a canonicalDocs entry bound to all five roles renders into all five role files, and role-scoped bindings render only where bound', () => {
  const c = configLib.withDefaults(baseConfig({
    canonicalDocs: [
      { path: 'CONTRIBUTING.md', bindTo: ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'] },
      { path: 'DESIGN.md', bindTo: ['executor', 'evaluator', 'skeptic'] },
    ],
  }));
  for (const role of configLib.ROLES) {
    const templatePath = path.join(__dirname, '..', 'core', 'roles', role + '.md');
    const template = fs.readFileSync(templatePath, 'utf8');
    const rendered = renderLib.renderBody(template, c, 'claude-code');
    assert.ok(rendered.includes('CONTRIBUTING.md'), `${role}: expected CONTRIBUTING.md (bound to all 5) to render`);
    assert.ok(!/\{\{block:docs[A-Za-z]+\}\}/.test(rendered), `${role}: no unsubstituted {{block:docs...}} placeholder should remain`);
    if (['executor', 'evaluator', 'skeptic'].includes(role)) {
      assert.ok(rendered.includes('DESIGN.md'), `${role}: expected DESIGN.md (bound to executor/evaluator/skeptic) to render`);
    } else {
      assert.ok(!rendered.includes('DESIGN.md'), `${role}: DESIGN.md is NOT bound to ${role} and must not appear`);
    }
  }
});

test('a role with no bound docs renders "(none configured)" rather than a leaked {{block:...}} placeholder', () => {
  const c = configLib.withDefaults(baseConfig({ canonicalDocs: [] }));
  for (const role of configLib.ROLES) {
    const templatePath = path.join(__dirname, '..', 'core', 'roles', role + '.md');
    const template = fs.readFileSync(templatePath, 'utf8');
    const rendered = renderLib.renderBody(template, c, 'claude-code');
    assert.ok(!/\{\{block:docs[A-Za-z]+\}\}/.test(rendered), `${role}: no unsubstituted docs placeholder should remain`);
    assert.ok(rendered.includes('(none configured)'), `${role}: expected the "(none configured)" marker`);
  }
});

test('render coverage is load-bearing (mutation-proven): removing the docsAuditor case from render.js\'s switch leaks the literal placeholder', () => {
  // Real mutation of lib/cli/render.js's docList switch, run in a child
  // process so this test file's own cached require of render.js is never
  // disturbed. Confirms RED (leaked placeholder) then restores and confirms
  // GREEN (rendered normally) — task 5.4.
  // CON-261: the mutation is made on a temp copy of lib/ and config/, never on the
  // real render.js. It used to rewrite the real file in place, and while it was
  // rewritten any test running in parallel that spawned `concertino diff` or
  // `sync` rendered a role with the placeholder leaked. More parallel tests made
  // that race likely enough to fail the suite.
  const realRenderPath = path.join(__dirname, '..', 'lib', 'cli', 'render.js');
  const original = fs.readFileSync(realRenderPath, 'utf8');
  const caseLine = "case docsPlaceholderName('auditor'): return docList('auditor');";
  assert.ok(original.includes(caseLine), 'precondition: the real switch must currently carry the auditor case');
  const copyRoot = mkTmpDir('con195-render-copy-');
  fs.cpSync(path.join(__dirname, '..', 'lib'), path.join(copyRoot, 'lib'), { recursive: true });
  fs.cpSync(path.join(__dirname, '..', 'config'), path.join(copyRoot, 'config'), { recursive: true });
  fs.mkdirSync(path.join(copyRoot, 'core', 'scripts', 'lib'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, '..', 'core', 'scripts', 'lib', 'ci-rollup.cjs'), path.join(copyRoot, 'core', 'scripts', 'lib', 'ci-rollup.cjs'));
  fs.copyFileSync(path.join(__dirname, '..', 'core', 'scripts', 'lib', 'merge-settings.cjs'), path.join(copyRoot, 'core', 'scripts', 'lib', 'merge-settings.cjs'));
  fs.copyFileSync(path.join(__dirname, '..', 'core', 'scripts', 'lib', 'follow-up-rules.cjs'), path.join(copyRoot, 'core', 'scripts', 'lib', 'follow-up-rules.cjs'));
  fs.copyFileSync(path.join(__dirname, '..', 'core', 'scripts', 'lib', 'linear-tools.cjs'), path.join(copyRoot, 'core', 'scripts', 'lib', 'linear-tools.cjs'));
  fs.copyFileSync(path.join(__dirname, '..', 'core', 'scripts', 'lib', 'gate-records.cjs'), path.join(copyRoot, 'core', 'scripts', 'lib', 'gate-records.cjs'));
  const renderPath = path.join(copyRoot, 'lib', 'cli', 'render.js');
  fs.writeFileSync(renderPath, original.split(caseLine).join(''));
  const probeScriptPath = path.join(copyRoot, 'probe.js');
  const probe = [
    "const configLib = require(" + JSON.stringify(path.join(copyRoot, 'lib', 'config.js')) + ");",
    "const renderLib = require(" + JSON.stringify(renderPath) + ");",
    "const fs = require('fs');",
    "const c = configLib.withDefaults({",
    "  harnesses: ['claude-code'],",
    "  project: { name: 'fixture-project', baseBranch: 'main' },",
    "  ticketProvider: { kind: 'linear', idExample: 'ABC-123' },",
    "  specProvider: { kind: 'none' },",
    "  worktree: { ports: { frontendBase: 5173, backendBase: 8080 } },",
    "  gates: [{ name: 'test', when: 'always', command: 'true' }],",
    "  canonicalDocs: [{ path: 'CONTRIBUTING.md', bindTo: ['auditor'] }],",
    "});",
    "const template = fs.readFileSync(" + JSON.stringify(path.join(__dirname, '..', 'core', 'roles', 'auditor.md')) + ", 'utf8');",
    "const rendered = renderLib.renderBody(template, c, 'claude-code');",
    "console.log(rendered.includes('{{block:docsAuditor}}') ? 'LEAKED' : 'NOT_LEAKED');",
  ].join('\n');
  fs.writeFileSync(probeScriptPath, probe);
  try {
    const result = execFileSync('node', [probeScriptPath], { encoding: 'utf8' }).trim();
    assert.equal(result, 'LEAKED', 'RED: removing the switch case must leak the literal {{block:docsAuditor}} placeholder');
  } finally {
    fs.rmSync(copyRoot, { recursive: true, force: true });
  }
  // GREEN: restored switch renders normally again.
  const c2 = configLib.withDefaults(baseConfig({ canonicalDocs: [{ path: 'CONTRIBUTING.md', bindTo: ['auditor'] }] }));
  const template2 = fs.readFileSync(path.join(__dirname, '..', 'core', 'roles', 'auditor.md'), 'utf8');
  const rendered2 = renderLib.renderBody(template2, c2, 'claude-code');
  assert.ok(!rendered2.includes('{{block:docsAuditor}}'));
  assert.ok(rendered2.includes('CONTRIBUTING.md'));
});

// --- agentGuard (CON-261) ---------------------------------------------------

test('withDefaults turns the agent guard on, with in-place edits refused', () => {
  const cfg = configLib.withDefaults(baseConfig());
  assert.deepEqual(cfg.agentGuard, { enabled: true, refuseInPlaceEdits: true });
});

test('withDefaults keeps a configured agentGuard and fills the other key', () => {
  const cfg = configLib.withDefaults(baseConfig({ agentGuard: { enabled: false } }));
  assert.deepEqual(cfg.agentGuard, { enabled: false, refuseInPlaceEdits: true });
  const cfg2 = configLib.withDefaults(baseConfig({ agentGuard: { refuseInPlaceEdits: false } }));
  assert.deepEqual(cfg2.agentGuard, { enabled: true, refuseInPlaceEdits: false });
});

test('collectConfigIssues rejects a non-boolean agentGuard key and a non-object agentGuard', () => {
  for (const bad of [{ enabled: 'yes' }, { refuseInPlaceEdits: 1 }]) {
    const { errors } = configLib.collectConfigIssues(baseConfig({ agentGuard: bad }), { out: __dirname });
    assert.ok(errors.some((e) => e.path.startsWith('agentGuard.')), JSON.stringify(bad));
  }
  const { errors } = configLib.collectConfigIssues(baseConfig({ agentGuard: 'on' }), { out: __dirname });
  assert.ok(errors.some((e) => e.path === 'agentGuard'));
});

test('the schema documents both agentGuard keys with their defaults', () => {
  const flat = configLib.flattenSchema(configLib.loadSchema(), {});
  assert.equal(flat.get('agentGuard.enabled').default, true);
  assert.equal(flat.get('agentGuard.refuseInPlaceEdits').default, true);
});

// --- ci (CON-207) -------------------------------------------------------------

test('withDefaults gives ci the defaults that never pass on zero checks', () => {
  const cfg = configLib.withDefaults(baseConfig({}));
  assert.deepEqual(cfg.ci, { requiredChecks: [], hasChecks: true });
});

test('withDefaults keeps a configured ci block', () => {
  const cfg = configLib.withDefaults(baseConfig({ ci: { requiredChecks: ['test (16)'] } }));
  assert.deepEqual(cfg.ci, { requiredChecks: ['test (16)'], hasChecks: true });
});

test('withDefaults tolerates a malformed ci value (collectConfigIssues reports it)', () => {
  assert.doesNotThrow(() => configLib.withDefaults(baseConfig({ ci: 'x' })));
});

test('collectConfigIssues accepts a valid ci block and an absent one', () => {
  const a = configLib.collectConfigIssues(baseConfig({ ci: { requiredChecks: ['test (16)'], hasChecks: true } }), { out: __dirname });
  assert.equal(a.errors.filter((e) => e.path === 'ci').length, 0);
  const b = configLib.collectConfigIssues(baseConfig({}), { out: __dirname });
  assert.equal(b.errors.filter((e) => e.path === 'ci').length, 0);
});

test('collectConfigIssues reports every invalid ci shape through the shared validator', () => {
  [
    'x',
    { extra: 1 },
    { requiredChecks: [''] },
    { requiredChecks: [' test'] },
    { hasChecks: 'no' },
    { hasChecks: false, requiredChecks: ['test (16)'] },
  ].forEach((ci) => {
    const { errors } = configLib.collectConfigIssues(baseConfig({ ci }), { out: __dirname });
    assert.ok(errors.some((e) => e.path === 'ci'), 'expected a ci error for ' + JSON.stringify(ci));
  });
});

test('the schema declares ci with the same keys the validator accepts', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'concertino.schema.json'), 'utf8'));
  assert.deepEqual(Object.keys(schema.properties.ci.properties).sort(), ['hasChecks', 'requiredChecks']);
  assert.equal(schema.properties.ci.additionalProperties, false);
});

// CON-232: pushing ticket-state commits is opt-in.
test('ticketProvider.pushStateChanges renders false unless it is exactly true', () => {
  const rendered = (tp) => renderLib.renderEnv(configLib.withDefaults(baseConfig({
    ticketProvider: Object.assign({ kind: 'local', idExample: 'ABC-123' }, tp),
  })));
  for (const tp of [{}, { pushStateChanges: false }, { pushStateChanges: 'true' }]) {
    const env = rendered(tp);
    assert.ok(env.includes('\nCONCERTINO_TICKET_STATE_PUSH=false\n'), JSON.stringify(tp));
  }
  assert.ok(rendered({ pushStateChanges: true }).includes('\nCONCERTINO_TICKET_STATE_PUSH=true\n'));
});

test('ticketProvider.pushStateChanges must be a boolean', () => {
  const issues = (v) => configLib.collectConfigIssues(baseConfig({
    ticketProvider: { kind: 'local', idExample: 'ABC-123', pushStateChanges: v },
  }), { out: __dirname }).errors.filter((e) => e.path === 'ticketProvider.pushStateChanges');
  for (const v of ['true', 'false', 1, 0, null]) assert.equal(issues(v).length, 1, JSON.stringify(v));
  for (const v of [true, false, undefined]) assert.equal(issues(v).length, 0, String(v));
});

test('the schema declares ticketProvider.pushStateChanges as a boolean defaulting to false', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'concertino.schema.json'), 'utf8'));
  const prop = schema.properties.ticketProvider.properties.pushStateChanges;
  assert.equal(prop.type, 'boolean');
  assert.equal(prop.default, false);
});

// --- PR stacks (CON-323) -----------------------------------------------------

test('agentMerge.stacks defaults to false and stackLowerChecks to unset', () => {
  const cfg = configLib.withDefaults(baseConfig());
  assert.equal(cfg.agentMerge.stacks, false);
  assert.equal(cfg.agentMerge.stackLowerChecks, undefined);
});

test('validate reports a stacks value that is not a boolean, and lists that cannot be told apart', () => {
  const paths = (agentMerge, ci) => configLib.collectConfigIssues(baseConfig({ agentMerge, ci }), { out: __dirname })
    .errors.map((e) => e.path).filter((p) => p.startsWith('agentMerge.stack'));
  assert.deepEqual(paths({ stacks: 'yes' }), ['agentMerge.stacks']);
  assert.deepEqual(paths({ stackLowerChecks: ['ci-complete'] }, { requiredChecks: ['ci-complete'] }), ['agentMerge.stackLowerChecks']);
  assert.deepEqual(paths({ stacks: true, stackLowerChecks: ['ci-complete'] }, { requiredChecks: ['ci-complete', 'ci-full'] }), []);
});

test('the schema declares the two stack keys', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'concertino.schema.json'), 'utf8'));
  assert.equal(schema.properties.agentMerge.properties.stacks.default, false);
  assert.equal(schema.properties.agentMerge.properties.stackLowerChecks.type, 'array');
});
