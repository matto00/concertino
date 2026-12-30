'use strict';

// Shared config-domain logic — the one place `bin/concertino` (the CLI) and
// `lib/ui/screens/settings.js` (the in-TUI settings screen, CON-57) both
// reach for reading/defaulting/validating `concertino.config.json` against
// `config/concertino.schema.json`, rather than each re-implementing it.
//
// Extracted from `bin/concertino` (design.md's Open Question, resolved in
// favour of a shared module): `bin/concertino` itself is a CLI entrypoint
// that runs its own top-level IIFE the instant it is loaded (no
// `module.exports`, no `require.main === module` guard — see its own bottom
// section), so it is not safe for `lib/ui/screens/settings.js` to
// `require()` directly. Everything here is a plain, side-effect-free (at
// require time) function/constant module instead — `bin/concertino` now
// requires THIS file, not the other way around.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
// One validator for the `ci` block, shared with the gate scripts (CON-207).
// It lives under core/scripts/lib/ because that is what a consuming repo gets.
const ciRollup = require('../core/scripts/lib/ci-rollup.cjs');
const mergeSettings = require('../core/scripts/lib/merge-settings.cjs');
const followUpRules = require('../core/scripts/lib/follow-up-rules.cjs');
const gateRecords = require('../core/scripts/lib/gate-records.cjs');

const REPO = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(REPO, 'config', 'concertino.schema.json');

// ---------- ANSI colors ----------------------------------------------------
// A deliberate, verbatim duplicate of bin/concertino's own tiny color
// helpers (not a require of lib/ui/format.js, whose cyan/etc. dispatch to
// 256-colour codes when the terminal supports them) — collectConfigIssues'
// message text must stay byte-for-byte identical to what `cmdValidate`
// printed before this extraction (tasks.md 1.4), and that only holds if the
// exact same 3-bit escape codes are used to build it.
const TTY = !!process.stdout.isTTY;
const dim  = (s) => TTY ? `\x1b[2m${s}\x1b[22m` : s;
const cyan = (s) => TTY ? `\x1b[36m${s}\x1b[39m` : s;
const red  = (s) => TTY ? `\x1b[31m${s}\x1b[39m` : s;

const read = (p) => fs.readFileSync(p, 'utf8');
const exists = (p) => fs.existsSync(p);

// ---------- constants (moved verbatim from bin/concertino) ----------------
// The set of harnesses with an actual implemented adapter — the single
// source of truth `collectConfigIssues` below, `withModelDefaults`'s
// per-harness defaulting loop, and the per-ticket `harness:<value>` override
// validation (CON-62, both `cmdValidate --ticket` and `concertino sync`'s
// CONCERTINO_IMPLEMENTED_HARNESSES env var) all check against. Adding a
// fourth adapter means updating this list only (CON-63 added `'opencode'`
// here when its own adapter landed).
const VALID_HARNESSES = ['claude-code', 'codex', 'opencode'];
const CODEX_MODEL_FALLBACK = 'codex-mini-latest'; // used only if config has no models.codex.<role> or modelTiers.codex.standard

// ---------- per-ticket harness override (CON-62) ---------------------------
// Parses a ticket's `labels` array for the `harness:<value>` override
// convention — exactly one match is the supported case; more than one is
// ambiguous. Returns `null` when no matching label is present, otherwise
// every matching label's `<value>` (design.md Decision 1: "the orchestrator
// treats [more than one match] the same as an unsupported value"). Pure/sync
// so both `cmdValidate --ticket` (bin/concertino) and this module's own
// tests can exercise it without touching the network — the actual ticket
// fetch (lib/ui/linear.js's fetchOneTicket) is a separate, async step.
function parseHarnessOverrideLabels(labels) {
  const values = (labels || [])
    .map((l) => /^harness:(.+)$/.exec(String(l)))
    .filter(Boolean)
    .map((m) => m[1]);
  return values.length ? values : null;
}

// Classifies an already-fetched ticket's labels into the shape
// `collectConfigIssues` renders in the Integrations section (see
// `opts.ticketHarnessCheck` below) — `{ kind: 'no-override' }`,
// `{ kind: 'valid', value }`, `{ kind: 'invalid', value }`, or
// `{ kind: 'ambiguous', values }`. Does not itself know about
// `ticketProvider.kind` — the caller (`cmdValidate`) handles the
// `!== 'linear'` case before ever calling this, since that case has no
// labels to classify in the first place.
function classifyHarnessOverride(labels) {
  const values = parseHarnessOverrideLabels(labels);
  if (!values) return { kind: 'no-override' };
  if (values.length > 1) return { kind: 'ambiguous', values };
  const value = values[0];
  return VALID_HARNESSES.includes(value) ? { kind: 'valid', value } : { kind: 'invalid', value };
}

// CON-65: the `provider:<value>` ticket label — per-ticket subscription-vs-
// local routing, mirroring the `harness:<value>` convention above exactly
// (same parse shape, same classification kinds, same "ambiguous means two
// labels" rule). The canonical values are the two routing targets the
// runtime actually distinguishes: 'ollama' (the local provider) and
// 'default' (whatever the project's rendered config would do anyway —
// subscription for an un-routed project, explicit either way). Human-
// friendly aliases fold into those two so a label author never has to know
// the canonical spelling: local -> ollama; subscription/cloud -> default.
const PROVIDER_OVERRIDE_ALIASES = {
  ollama: 'ollama',
  local: 'ollama',
  default: 'default',
  subscription: 'default',
  cloud: 'default',
};
function parseProviderOverrideLabels(labels) {
  const values = (labels || [])
    .map((l) => /^provider:(.+)$/.exec(String(l)))
    .filter(Boolean)
    .map((m) => m[1]);
  return values.length ? values : null;
}
function classifyProviderOverride(labels) {
  const values = parseProviderOverrideLabels(labels);
  if (!values) return { kind: 'no-override' };
  if (values.length > 1) return { kind: 'ambiguous', values };
  const canonical = PROVIDER_OVERRIDE_ALIASES[String(values[0]).toLowerCase()];
  return canonical ? { kind: 'valid', value: canonical } : { kind: 'invalid', value: values[0] };
}
const DEFAULT_MODEL_TIERS = {
  'claude-code': { cheap: 'haiku', standard: 'sonnet', capable: 'opus' },
  codex: { cheap: 'codex-mini-latest', standard: 'codex-mini-latest', capable: 'gpt-5.1-codex' },
  opencode: { cheap: 'anthropic/claude-haiku-4-5', standard: 'anthropic/claude-sonnet-4-5', capable: 'anthropic/claude-opus-4-1' },
};
const IMPLICIT_DEFAULT_SPEED = {
  budgets: {},
  roleTiers: { orchestrator: 'standard', executor: 'standard', evaluator: 'standard', skeptic: 'standard', auditor: 'standard' },
};
const ROLES = ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor'];
// CON-195: the single pure mapping from a role name to the `{{block:...}}`
// docs-list placeholder name its role template is expected to carry
// (`auditor` -> `docsAuditor`). Consumed by BOTH `lib/cli/render.js`'s
// `docList` switch and `collectConfigIssues`' placeholder-coverage check
// below, so the two can never disagree about what placeholder a role
// expects (design.md Decision 2) — a mapping duplicated in two files is
// exactly the class of drift CON-52 already cost this repo once.
function docsPlaceholderName(role) {
  return 'docs' + role.charAt(0).toUpperCase() + role.slice(1);
}
// resolveModel's last-resort fallback, keyed by harness — restructured off a
// map (design.md Decision 2 / tasks.md 2.4) so a fourth harness never
// silently inherits 'sonnet' the way a bare ternary would.
const FALLBACK_MODEL = {
  'claude-code': 'sonnet',
  codex: CODEX_MODEL_FALLBACK,
  opencode: DEFAULT_MODEL_TIERS.opencode.standard,
};

// ---------- config defaults (moved verbatim from bin/concertino) ----------
function withModelDefaults(c) {
  c.models = c.models || {};
  c.models['claude-code'] = c.models['claude-code'] || {};
  c.models.codex = c.models.codex || {};
  c.models.opencode = c.models.opencode || {};
  c.modelTiers = c.modelTiers || {};
  for (const h of VALID_HARNESSES) {
    c.modelTiers[h] = Object.assign({}, DEFAULT_MODEL_TIERS[h], c.modelTiers[h] || {});
  }
  c.speeds = c.speeds || {};
  if (!c.speeds.default) c.speeds.default = JSON.parse(JSON.stringify(IMPLICIT_DEFAULT_SPEED));
  return c;
}

// CON-364: the text of `project.branchNaming` (a string, or an array of lines),
// or null when it is unset or not usable. `validate` reports the unusable case.
function branchNamingRule(value) {
  const lines = Array.isArray(value) ? value : [value];
  if (!lines.every((l) => typeof l === 'string')) return null;
  const text = lines.join('\n').replace(/\s+$/, '');
  return text === '' ? null : text;
}

function withDefaults(c) {
  c.harnesses = c.harnesses || ['claude-code', 'codex'];
  c.project.baseBranch = c.project.baseBranch || 'main';
  c.project.baseRemote = c.project.baseRemote || 'origin';
  c.ticketProvider.idExample = c.ticketProvider.idExample || 'TICKET-123';
  // CON-44: `manual` is the pre-local name for "no remote ticket provider".
  // Normalised here rather than migrated, because `concertino migrate` is
  // purely additive (it writes back findAdded()'s missing defaults and has no
  // value-rewrite path). `collectConfigIssues` sees the RAW config and is the
  // one place that tells the human to update the file.
  if (c.ticketProvider.kind === 'manual') c.ticketProvider.kind = 'local';
  const sp = c.specProvider || (c.specProvider = { kind: 'none' });
  if (!sp.changeDir) sp.changeDir = mergeSettings.defaultChangeDir(sp.kind);
  // CON-166: the planning-artifact ROOT (e.g. `openspec`), distinct from
  // `changeDir` (the per-change directory, e.g. `openspec/changes/<name>`).
  // check-merge-readiness.sh's archive-prefix exclusion needs the root — the
  // archive step also writes under `<root>/specs/**` and
  // `<root>/changes/archive/**`, both siblings of `changeDir`, not under it.
  // CON-236: derived by core/scripts/lib/merge-settings.cjs, which merge-pr.sh
  // reads too, so the two cannot disagree. An explicit changeRoot wins.
  if (!sp.changeRoot) sp.changeRoot = mergeSettings.deriveChangeRoot(sp);
  c.worktree.base = c.worktree.base || '.concertino/worktrees';
  c.worktree.envFiles = c.worktree.envFiles || [];
  c.worktree.linkModules = c.worktree.linkModules || [];
  c.worktree.hooks = c.worktree.hooks || [];
  c.canonicalDocs = c.canonicalDocs || [];
  c.ui = c.ui || { enabled: false, tool: 'none' };
  c.budgets = Object.assign(
    { executionCycles: 3, skepticDesignRounds: 3, skepticFinalRounds: 2, debugAttempts: 2 },
    c.budgets || {}
  );
  withModelDefaults(c);
  // providers defaults to {} — a project with no providers key behaves
  // identically to today (design.md Decision 7 / tasks.md 2.3). Deliberately
  // does NOT synthesize a fake `ollama` block when absent: presence of
  // c.providers.ollama is itself the "opted in" signal every downstream
  // check (resolveModel, collectConfigIssues, the harness emitters) reads.
  c.providers = c.providers || {};
  // CON-323: stacks is off until it is turned on. stackLowerChecks has no
  // default: unset means a stack's lower PRs are judged like any PR.
  c.agentMerge = Object.assign(
    { enabled: false, mergeMethod: 'squash', protectedPaths: [], stacks: false },
    c.agentMerge || {}
  );
  // CON-207: the CI gate's settings. Defaults never pass on zero checks.
  c.ci = Object.assign(
    ciRollup.defaultCi(),
    c.ci && typeof c.ci === 'object' && !Array.isArray(c.ci) ? c.ci : {}
  );
  // track-per-run-cost-spend, design.md Decision 3: dollars (`enabled`) are off
  // by default — the self-maintained pricing table needs upkeep a project owner
  // must opt into. CON-265: token counts need no table, so `tokens` is on,
  // unless the project already wrote `enabled`, which then decides both.
  const ct = c.costTracking || {};
  c.costTracking = Object.assign(
    { enabled: false, tokens: typeof ct.enabled === 'boolean' ? ct.enabled : true },
    ct
  );
  // CON-261: on by default, unlike agentMerge and costTracking. Those are a
  // grant and telemetry; this changes what every agent session in the project
  // may do, and the point is that every consuming project gets it. Turning it
  // off removes what sync added.
  c.agentGuard = Object.assign(
    { enabled: true, refuseInPlaceEdits: true },
    c.agentGuard || {}
  );
  // CON-146: off by default. It changes when an orchestrator may end its turn,
  // so a project opts in. The script ships either way; only the hooks do not.
  c.yieldGuard = Object.assign(
    { enabled: false, maxWaitMinutes: 240 },
    c.yieldGuard || {}
  );
  // CON-148: off by default — `cleanup.sh`'s end-of-run `concertino sync` is
  // the right behavior for a project that gitignores its rendered scripts.
  // A project that TRACKS them needs the opposite: an auto-render at the end
  // of every ticket leaves uncommitted changes in the working tree, and the
  // next ticket's `git add -A` sweeps them into an unrelated PR. That failure
  // is silent and crosses ticket boundaries, so the setting has to live
  // somewhere a re-render cannot erase — which is exactly what routing it
  // through config and `renderEnv` provides.
  c.cleanup = Object.assign(
    { skipSync: false },
    c.cleanup || {}
  );
  // CON-264: on by default; the script itself runs the gate whenever unsure.
  c.gateReuse = Object.assign(
    {
      enabled: true,
      ignorePaths: gateRecords.defaultIgnorePaths(sp.changeDir),
      env: [],
      maxAgeHours: gateRecords.DEFAULT_MAX_AGE_HOURS,
    },
    c.gateReuse || {}
  );
  c.commitTrailer = c.commitTrailer || '';
  return c;
}

// Is this harness+role's model provided directly by Ollama? True iff the
// harness is listed in providers.ollama.harnesses, no explicit
// models.<harness>.<role> override is set (the same presence check
// resolveModel's own first line performs — design.md Decision 2's
// "role-level Ollama-routed" definition), AND the harness is not claude-code
// on the **gateway** route (CON-75 design.md Decision 2). claude-code is
// excluded only when `providers.ollama.gateway` is configured: the gateway
// is what remaps a hosted-looking model id to the local Ollama model, so on
// that route claude-code's own `model:` frontmatter must stay an ordinary
// hosted alias/string, never an Ollama model id. On the **direct** route
// (claude-code in providers.ollama.harnesses, no gateway configured) —
// Ollama now serves a native Anthropic-compatible endpoint — claude-code
// falls through to the same explicit-override -> provider-map -> tier
// resolution every other Ollama-routed harness already gets. Exported so
// render call sites (emitCodex/emitOpencode/cmdDiff/cmdEject) can
// independently decide whether to render provider wiring for a given role
// without resolveModel itself returning a second value.
function isOllamaRouted(c, harness, role) {
  const ollama = c.providers && c.providers.ollama;
  if (!ollama) return false;
  if (harness === 'claude-code' && ollama.gateway) return false; // gateway remaps
  const explicit = c.models && c.models[harness] && c.models[harness][role];
  if (explicit) return false;
  return !!(ollama.harnesses || []).includes(harness);
}

function resolveModel(c, harness, role) {
  const explicit = c.models && c.models[harness] && c.models[harness][role];
  if (explicit) return explicit;
  // Provider-model-map fallback tier (design.md Decision 2) — skipped for
  // claude-code only on the gateway route; see isOllamaRouted's comment
  // above for why.
  if (isOllamaRouted(c, harness, role)) {
    const ollama = c.providers.ollama;
    if (ollama.models && ollama.models[role]) return ollama.models[role];
  }
  const defaultSpeed = (c.speeds && c.speeds.default) || IMPLICIT_DEFAULT_SPEED;
  const tier = (defaultSpeed.roleTiers && defaultSpeed.roleTiers[role]) || 'standard';
  const tiers = c.modelTiers && c.modelTiers[harness];
  if (tiers && tiers[tier]) return tiers[tier];
  return FALLBACK_MODEL[harness] || FALLBACK_MODEL['claude-code'];
}

function deepSet(obj, dotKey, value) {
  const parts = dotKey.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function coerce(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  return v;
}

// Read-only counterpart to deepSet — tolerant of missing intermediate
// objects (returns `undefined` rather than throwing), used by the settings
// screen's current-value resolver (design.md Decision 3) to read a raw,
// pre-withDefaults() config at an arbitrary dotted schema path.
function getAtPath(obj, dotKey) {
  const parts = dotKey.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function loadConfig(args, out) {
  const p = args.config ? path.resolve(args.config) : path.join(out, 'concertino.config.json');
  if (!exists(p)) {
    console.error(red('error: ') + 'no config at ' + p + ' — run `concertino init` first.');
    process.exit(1);
  }
  return withDefaults(JSON.parse(read(p)));
}

// ---------- agent-merge permission grant (CON-88, CON-236) -----------------
// The Claude Code permission-rule strings `agentMerge.enabled: true` requires
// in `.claude/settings.json`'s `permissions.allow` array:
//   - `Bash(gh pr merge:*)`  the owner's grant: agents in this repo may merge.
//   - `Task(concertino-auditor)`  the auditor spawn.
//   - `Bash(scripts/concertino/merge-pr.sh:*)`  the one command the auditor
//     types to merge (CON-236). Rules match the command an agent types, not
//     what a script runs, so the script needs its own rule.
// One pure function so `emitClaude` (writer, lib/cli/emit.js) and
// `collectConfigIssues` (checker, below) can never drift against each other
// in JS. `scripts/concertino/check-agent-merge-permission.sh` necessarily
// hardcodes the same strings in shell (no shared runtime between Node and
// this suite's shell scripts) — keep all three in sync by hand.
// The one rule sync adds with agent-merge on and removes with it off (P1, P4).
const MERGE_SCRIPT_RULE = 'Bash(scripts/concertino/merge-pr.sh:*)';
// CON-323: added only when agentMerge.enabled AND agentMerge.stacks are true,
// removed when either is off. check-agent-merge-permission.sh --stack wants it.
const STACK_SCRIPT_RULE = 'Bash(scripts/concertino/merge-stack.sh:*)';
function agentMergePermissionRules() {
  return [
    'Bash(gh pr merge:*)',
    'Task(concertino-auditor)',
    MERGE_SCRIPT_RULE,
  ];
}
// Shared by collectConfigIssues' "Agent-merge" section (below, used by
// `concertino validate`) and `lib/cli/doctor.js`'s own "Agent-merge" section
// (`concertino doctor`) — both need the exact same PASS/FAIL interpretation
// of `scripts/concertino/check-agent-merge-permission.sh`, so the shell-out
// + result-parsing lives here once rather than twice. Returns `null` when
// the check does not apply (agentMerge disabled, or claude-code not
// configured) — the two callers both treat `null` as "say nothing", per
// design.md Decision 5 / spec.md's "silent no-op" requirement. Otherwise
// returns `{ ok: true }` on PASS or `{ ok: false, reason }` on FAIL, `reason`
// being the script's stderr (one line per missing rule) joined for display.
function checkAgentMergePermission(cfg, out) {
  const enabled = !!(cfg.agentMerge && cfg.agentMerge.enabled);
  const harnesses = Array.isArray(cfg.harnesses) ? cfg.harnesses : [];
  if (!enabled || !harnesses.includes('claude-code')) return null;
  const script = path.join(out, 'scripts', 'concertino', 'check-agent-merge-permission.sh');
  // Guard the script's own existence before ever invoking it — a project
  // that has never run `concertino sync` yet (the actual first-touch state
  // for this whole feature: `agentMerge.enabled: true` set before the very
  // first sync) has no `scripts/concertino/` at all. Without this check,
  // execFileSync throws Node's raw `spawnSync ... ENOENT`, which then leaks
  // into the doctor/validate warning text verbatim — an internal path/errno
  // instead of a clean, on-brand diagnostic, directly undermining this
  // check's whole purpose of "naming what is missing" (design.md/spec.md's
  // AC1; caught live at the final gate, skeptic-final-1.md Change Request 1).
  // Deliberately NOT phrased with its own "run `concertino sync`" clause —
  // both call sites (collectConfigIssues below, lib/cli/doctor.js's
  // checkAgentMerge) are the single place that instruction is ever appended
  // (see the callers), so this reason never risks saying it twice.
  if (!exists(script)) {
    return { ok: false, reason: 'scripts/concertino/check-agent-merge-permission.sh not found' };
  }
  try {
    const args = cfg.agentMerge.stacks === true ? [out, '--stack'] : [out];
    execFileSync(script, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true };
  } catch (e) {
    const stderr = (e.stderr || '').toString().trim();
    // The script may write one "FAIL <msg>" line per missing rule (e.g. both
    // required permission rules absent at once) — collapse into a single,
    // cleanly-joined reason (stripping each line's own "FAIL " token) before
    // ever handing it to a caller. Both collectConfigIssues' warn() below and
    // doctor.js's r.warn() do a bare single-line console.log with no
    // newline-collapsing of their own, so an unjoined multi-line reason
    // rendered as a dangling, unindented continuation line detached from the
    // warning marker — skeptic-final-2.md Change Request 1.
    const lines = stderr.split('\n').map((l) => l.replace(/^FAIL\s*/, '').trim()).filter(Boolean);
    const reason = lines.length ? lines.join('; ') : (e.message || 'check-agent-merge-permission.sh failed');
    return { ok: false, reason };
  }
}

// Appends the "how to fix it" clause when the reason has none. The script
// prints its own fix for every failure it can tell apart (a missing rule, a
// deny or ask rule, an unreadable file), and that fix depends on the case:
// `concertino sync` only helps where sync adds the rule, so it is never added
// here to those. The one reason with no fix of its own is the script itself
// being absent, where sync is the fix. Shared by both call sites (below, and
// lib/cli/doctor.js) so they cannot drift.
function withAgentMergeFixHint(reason) {
  if (/check-agent-merge-permission\.sh not found/.test(reason) && !/concertino sync/.test(reason)) {
    return `${reason} — run \`concertino sync\` to add the missing script`;
  }
  return reason;
}

// ---------- cost-tracking hook wiring (track-per-run-cost-spend) -----------
// CON-265: whether the usage hooks are wanted, for a raw or a defaulted config.
function usageTrackingOn(cfg) {
  const ct = (cfg && cfg.costTracking) || {};
  if (ct.enabled === true) return true;
  return typeof ct.tokens === 'boolean' ? ct.tokens : ct.enabled !== false;
}

// Runtime counterpart to `mergeCostHookSettings` (lib/cli/emit.js): confirms
// `.claude/settings.json` actually carries the `Stop`, `SessionEnd` AND
// `SubagentStop` hook entries usage tracking requires — all three, since
// `SessionEnd` alone only ever reports a session that closes. Pure JS, unlike
// `checkAgentMergePermission` — that check shells out to a script because
// `core/roles/orchestrator.md` ALSO needs it, pre-auditor-spawn; nothing in
// this change's scope needs the cost-tracking check outside Node, so there is
// no equivalent shared shell script to keep in sync. Returns `null` when the
// check does not apply (tracking off, or claude-code not
// configured) — mirrored by both callers (collectConfigIssues below,
// lib/cli/doctor.js) as "say nothing", the same silent-no-op convention
// checkAgentMergePermission's own callers already follow.
function checkCostTrackingHook(cfg, out) {
  const harnesses = Array.isArray(cfg.harnesses) ? cfg.harnesses : [];
  if (!usageTrackingOn(cfg) || !harnesses.includes('claude-code')) return null;

  const settingsPath = path.join(out, '.claude', 'settings.json');
  if (!exists(settingsPath)) {
    return { ok: false, reason: 'no .claude/settings.json found' };
  }
  let settings;
  try {
    settings = JSON.parse(read(settingsPath));
  } catch (e) {
    return { ok: false, reason: '.claude/settings.json is not valid JSON' };
  }
  if (settings == null || typeof settings !== 'object') settings = {};

  const hookPresent = (eventName) => {
    const arr = settings.hooks && settings.hooks[eventName];
    if (!Array.isArray(arr)) return false;
    return arr.some((entry) =>
      entry && Array.isArray(entry.hooks) &&
      entry.hooks.some((h) => h && typeof h.command === 'string' && h.command.includes('report-cost.sh')));
  };

  const missing = ['Stop', 'SessionEnd', 'SubagentStop'].filter((name) => !hookPresent(name));
  if (missing.length) {
    return { ok: false, reason: `missing hook entr${missing.length > 1 ? 'ies' : 'y'}: ${missing.join(', ')}` };
  }
  return { ok: true };
}

// Same "already mentions it" defense-in-depth `withAgentMergeFixHint` uses,
// for the sibling hint this check needs.
function withCostTrackingFixHint(reason) {
  return /concertino sync/.test(reason) ? reason : `${reason} — run \`concertino sync\` to add the missing hook(s)`;
}

// ---------- collectConfigIssues --------------------------------------------
// Extracted from `cmdValidate` (bin/concertino) — design.md Decision 2,
// tasks.md 1.1-1.4. A pure function of `cfg` (plus `opts.out`, the project
// root two of the pre-existing checks need to stat files against, and
// `opts.ticketHarnessCheck`, an optional pre-computed `--ticket <ID>` result
// — CON-62, tasks.md 4.4 — see its use in the Integrations section below):
// no console.log, no process.exit. Returns
// `{ errors: [{ path, message }], warnings: [{ path, message }] }`.
//
// `opts.emit` is optional: `{ section(title), ok(label, val), warn(msg),
// fail(msg) }`. When supplied (only `cmdValidate` supplies it), each of
// this function's checks ALSO calls straight through to it, in the exact
// same order cmdValidate's own inline checks used to run in — which is what
// keeps `concertino validate`'s printed output byte-identical to
// pre-refactor (tasks.md 1.4) while still letting this function run
// silently, as a pure validator, when `lib/ui/screens/settings.js` calls it
// against a candidate config before writing (design.md Decision 2/6).
//
// `opts.out` (default `process.cwd()`) is the project root — needed only by
// the two checks that stat real files on disk (worktree.envFiles,
// canonicalDocs paths). This is a deliberate, narrow extension of design.md's
// single-argument `collectConfigIssues(cfg)` sketch: those two checks
// already existed in `cmdValidate` before this ticket and read files
// relative to `out`/`args.out`, so dropping that parameter would silently
// disable them rather than truly "moving the existing checks verbatim".
//
// Two sections are newly added here (NOT present in `cmdValidate` before
// this ticket) — Budgets and Dashboard — closing the gap the skeptic's
// design-gate round 1 flagged: this ticket's free-text edit prompt
// (settings.js, Decision 5) is the first thing that ever lets an operator
// type an arbitrary, uncoerced string into `budgets.*`/`dashboard.*`, and
// without these checks that string would save to disk unvalidated.

// CON-193 (skeptic-final-2.md, C3 — the SECOND fail-open a denylist let
// through): a `protectedPaths` entry is accepted ONLY if it matches this
// strict POSITIVE pattern for a plain relative glob; everything else is
// rejected BY CONSTRUCTION, with no knowledge of what `!`/`:`/whitespace
// individually "mean" to git. This replaces an earlier
// `entry.startsWith('!') || entry.startsWith(':')` denylist that round 1
// added for the literal shape a review demonstrated (`!record/**`) and
// that round 2's skeptic then defeated with a THIRD shape the denylist
// never enumerated (a leading space: `" !record/**"` starts with neither
// `!` nor `:`, so the denylist accepted it, and git silently matched
// nothing on `:(glob) !record/**` while the diff genuinely touched the
// path). A denylist must enumerate every evasion and is always one shape
// behind; this is why the fix is now a positive accept-pattern instead —
// a future reader who wants to add a new evasion would have to find a
// string this ACCEPT pattern matches (not merely a string some reject
// pattern fails to catch), which is the actual test of "is this really an
// allowlist."
//
// Accepted, and why each rule is here:
//   - first character: `[A-Za-z0-9._-]` only — this alone already excludes
//     every git pathspec magic sigil (`!`, `:`), a leading space, and a
//     leading `/` (absolute path), without this function needing to know
//     any of those are "magic" — they are simply not in the accepted set.
//   - every remaining character: `[A-Za-z0-9._\-/*?\[\]]` — alphanumerics
//     plus the glob/path punctuation `protectedPaths` entries actually
//     need (`.`, `_`, `-`, `/`, `*`, `?`, `[`, `]`). Whitespace, `!`, `:`,
//     and any other pathspec-magic character are simply absent from this
//     set, so a NEW magic shape cannot slip through without a change to
//     this accept pattern itself.
//   - the entry must equal its own `.trim()` — rejected OUTRIGHT (never
//     silently trimmed-and-accepted) if it has leading/trailing
//     whitespace at all, since the char-set rule above already excludes
//     an embedded space but a leading/trailing one is worth naming
//     explicitly in the rejection message, and silent normalization would
//     hide operator error in a safety guard.
//   - no `..` anywhere — blocks a path-escape sequence the char-set rule
//     alone would still allow (`.` and `/` are both accepted characters).
//   - no trailing `/` — the char-set rule alone would still allow a glob
//     ending in `/`; rejected explicitly since a directory-only pathspec
//     has different (and here, unintended) matching semantics.
function isPlainRelativeGlob(entry) {
  if (entry !== entry.trim()) return false;
  if (entry.trim() === '') return false;
  if (entry.includes('..')) return false;
  if (entry.endsWith('/')) return false;
  if (!/^[A-Za-z0-9._-][A-Za-z0-9._\-/*?[\]]*$/.test(entry)) return false;
  return true;
}

// Back-compat wrapper (skeptic-final-1.md's original name) — kept as the
// negation of the allowlist above so every existing caller/test written
// against "is this pathspec magic" keeps working unchanged; the actual
// rejection logic now lives in isPlainRelativeGlob, not here.
function isPathspecMagic(entry) {
  return !isPlainRelativeGlob(entry);
}

// CON-264: the gateReuse block. The path and name rules live with the script
// that applies them (core/scripts/lib/gate-records.cjs).
function collectGateReuseIssues(reuse, fail) {
  if (reuse === undefined) return;
  const bad = (key, message) => fail(key, `${key} ${message}`);
  if (!reuse || typeof reuse !== 'object' || Array.isArray(reuse)) { bad('gateReuse', 'must be an object'); return; }
  if (reuse.enabled !== undefined && typeof reuse.enabled !== 'boolean') bad('gateReuse.enabled', 'must be true or false');
  for (const [key, check] of [['ignorePaths', gateRecords.ignorePathError], ['env', gateRecords.envEntryError]]) {
    const list = reuse[key];
    if (list === undefined) continue;
    if (!Array.isArray(list)) { bad('gateReuse.' + key, 'must be an array'); continue; }
    list.forEach((entry, i) => {
      const why = check(entry);
      if (why) bad(`gateReuse.${key}[${i}]`, `${why} (got: ${JSON.stringify(entry)})`);
    });
  }
  if (reuse.versionCommand !== undefined && typeof reuse.versionCommand !== 'string') bad('gateReuse.versionCommand', 'must be a string');
  const age = reuse.maxAgeHours;
  if (age !== undefined && !(Number.isInteger(age) && age >= 1)) bad('gateReuse.maxAgeHours', 'must be a whole number of hours, at least 1');
}

function collectConfigIssues(cfg, opts) {
  const o = opts || {};
  const emit = o.emit || {};
  const out = o.out || process.cwd();

  const errors = [];
  const warnings = [];
  const sec  = (title)        => { if (emit.section) emit.section(title); };
  const ok   = (label, val)   => { if (emit.ok) emit.ok(label, val); };
  const warn = (p, msg)       => { warnings.push({ path: p, message: msg }); if (emit.warn) emit.warn(msg); };
  const fail = (p, msg)       => { errors.push({ path: p, message: msg }); if (emit.fail) emit.fail(msg); };

  // ── Structure ────────────────────────────────────────────────────────────
  // The section HEADER, the "no config at <path>" existence check, and the
  // "invalid JSON" parse check are `cmdValidate`'s own pre-checks (they run
  // before a `cfg` object even exists to pass in here) — see its own call
  // site. Only the "required fields present" check, below, is part of this
  // function.
  const REQUIRED = ['project', 'ticketProvider', 'specProvider', 'worktree', 'gates'];
  const missing = REQUIRED.filter((k) => cfg[k] == null);
  missing.length
    ? missing.forEach((k) => fail(k, `missing required field: ${cyan(k)}`))
    : ok('required fields', REQUIRED.join(', '));

  // ── Project ──────────────────────────────────────────────────────────────
  sec('Project');
  const p = cfg.project || {};
  p.name ? ok('name', p.name) : fail('project.name', 'project.name is required');
  ok('baseBranch', p.baseBranch || dim('(defaults to main)'));
  ok('baseRemote', p.baseRemote || dim('(defaults to origin)'));
  if (p.branchNaming !== undefined) {
    branchNamingRule(p.branchNaming) !== null
      ? ok('branchNaming', 'the project\'s own rule')
      : fail('project.branchNaming', `project.branchNaming must be a non-blank string or an array of strings with at least one non-blank line (got: ${JSON.stringify(p.branchNaming)})`);
  }

  // ── Integrations ─────────────────────────────────────────────────────────
  sec('Integrations');
  const harnesses = Array.isArray(cfg.harnesses) ? cfg.harnesses : [];
  const badHarnesses = harnesses.filter((h) => !VALID_HARNESSES.includes(h));
  if (!harnesses.length) fail('harnesses', 'harnesses must not be empty');
  else if (badHarnesses.length) fail('harnesses', `unknown harnesses: ${badHarnesses.join(', ')} (valid: ${VALID_HARNESSES.join(', ')})`);
  else ok('harnesses', harnesses.join(', '));

  if (harnesses.length === 1) {
    ok('harness telemetry', `static: ${harnesses[0]}`);
  } else if (harnesses.length > 1) {
    ok('harness telemetry', `runtime-detected (${harnesses.length} harnesses configured)`);
  }

  // `concertino validate --ticket <ID>` (CON-62, design.md Decision 6,
  // tasks.md 4.4 option (a)): `cmdValidate` live-fetches the ticket and
  // parses its labels (async — this function stays sync/pure), then hands
  // the outcome in here so it renders in this same Integrations section,
  // right after the static/runtime harness-telemetry lines above. Absent
  // `--ticket`, `opts.ticketHarnessCheck` is undefined and none of this
  // prints — byte-identical to pre-CON-62 output (tasks.md 4.5).
  const thc = o.ticketHarnessCheck;
  if (thc) {
    if (thc.kind === 'unsupported-provider') {
      ok('ticket harness', dim(`--ticket live-checking is not supported for ticketProvider.kind "${thc.providerKind}"`));
    } else if (thc.kind === 'no-override') {
      ok('ticket harness', `${thc.ticketId} has no harness override — resolves via the existing runtime/static chain`);
    } else if (thc.kind === 'valid') {
      ok('ticket harness', `${thc.ticketId} declares harness:${thc.value} — takes precedence over the project default and runtime detection`);
    } else if (thc.kind === 'invalid') {
      fail('ticket.harness', `${thc.ticketId} declares unsupported harness "${thc.value}" (implemented: ${VALID_HARNESSES.join(', ')})`);
    } else if (thc.kind === 'ambiguous') {
      fail('ticket.harness', `${thc.ticketId} declares more than one harness override label (${thc.values.join(', ')}) — ambiguous, treated as unsupported`);
    }
  }

  const tp = cfg.ticketProvider || {};
  if (tp.kind === 'manual') {
    ok('ticketProvider', 'local' + (tp.idExample ? dim('  e.g. ' + tp.idExample) : ''));
    warn('ticketProvider.kind', 'ticketProvider.kind "manual" is deprecated and reads as "local" — update ' +
      'concertino.config.json. A project with no tickets/ directory keeps today\'s behaviour exactly.');
  } else {
    ['linear', 'github', 'local'].includes(tp.kind)
      ? ok('ticketProvider', tp.kind + (tp.idExample ? dim('  e.g. ' + tp.idExample) : ''))
      : fail('ticketProvider.kind', `ticketProvider.kind must be linear|github|local (got: ${JSON.stringify(tp.kind)})`);
  }
  // CON-232: opts in to pushing local ticket-state commits. A string "true"
  // would be read as off, so anything but a boolean is refused.
  if (tp.pushStateChanges !== undefined && typeof tp.pushStateChanges !== 'boolean') {
    fail('ticketProvider.pushStateChanges', `ticketProvider.pushStateChanges must be true or false (got: ${JSON.stringify(tp.pushStateChanges)})`);
  }
  // The label the orchestrator applies when it files a standalone follow-up
  // (see the `standaloneTicket` render block). Optional: absent means the
  // rendered wording is unchanged and provenance lives only in the
  // description's `origin_kind:` / `origin_ticket:` lines.
  if (tp.followUpLabel !== undefined) {
    typeof tp.followUpLabel === 'string' && tp.followUpLabel.trim() !== ''
      ? ok('ticketProvider.followUpLabel', tp.followUpLabel.trim())
      : fail('ticketProvider.followUpLabel', `ticketProvider.followUpLabel must be a non-empty string (got: ${JSON.stringify(tp.followUpLabel)})`);
  }
  // CON-295: the follow-up policy. Optional; unset keeps every behaviour as it was.
  // The rules and their errors live in core/scripts/lib/follow-up-rules.cjs, which
  // the rendered scripts and the agent guard load too.
  if (tp.followUpPolicy !== undefined) {
    const fp = followUpRules.normalizePolicy(tp);
    for (const e of fp.errors) fail(e.path, e.message);
    if (fp.policy) {
      ok('ticketProvider.followUpPolicy', 'parked label "' + fp.policy.parkedLabel + '" for priority ' + fp.policy.parkPriorities.join(', ') +
        '; never parked: ' + (fp.policy.neverParkLabels.length ? fp.policy.neverParkLabels.map((l) => '"' + l + '"').join(', ') : dim('(none)')));
    }
  }
  if (cfg.dashboard && cfg.dashboard.launchPad && cfg.dashboard.launchPad.enabled === true && !tp.teamKey) {
    warn('ticketProvider.teamKey', 'ticketProvider.teamKey not set — dashboard.launchPad.enabled is true, so the launch pad will fall back ' +
      'to a guess derived from ticketProvider.idExample, which is a sample id, not a real team key');
  }

  const sp = cfg.specProvider || {};
  if (!['openspec', 'none'].includes(sp.kind)) {
    fail('specProvider.kind', `specProvider.kind must be openspec|none (got: ${JSON.stringify(sp.kind)})`);
  } else {
    ok('specProvider', sp.kind);
    if (sp.kind === 'openspec') {
      for (const k of ['scaffoldCmd', 'applyCmd', 'validateCmd', 'archiveCmd']) {
        if (!sp[k]) warn(`specProvider.${k}`, `specProvider.${k} not set — agents will fall back to prose instructions`);
      }
    }
  }

  // ── Worktree ─────────────────────────────────────────────────────────────
  sec('Worktree');
  const wt = cfg.worktree || {};
  const ports = wt.ports || {};
  (Number.isInteger(ports.frontendBase) && Number.isInteger(ports.backendBase))
    ? ok('ports', `frontend ${ports.frontendBase}+N  ·  backend ${ports.backendBase}+N`)
    : fail('worktree.ports', 'worktree.ports.frontendBase and backendBase must be integers');
  if (wt.envFiles && wt.envFiles.length) {
    const notFound = wt.envFiles.filter((f) => !exists(path.join(out, f)));
    notFound.length
      ? warn('worktree.envFiles', `envFiles not found: ${notFound.join(', ')} — worktree setup will warn at runtime`)
      : ok('envFiles', wt.envFiles.join(', '));
  }

  // ── Gates ────────────────────────────────────────────────────────────────
  sec('Gates');
  const gates = cfg.gates || [];
  if (!gates.length) {
    fail('gates', 'no gates configured — executor will skip all verification');
  } else {
    ok('count', `${gates.length} gate${gates.length !== 1 ? 's' : ''}: ` + gates.map((g) => g.name).join(', '));
    gates.forEach((g, i) => {
      if (!g.name || !g.when || !g.command) fail(`gates[${i}]`, `gate missing name/when/command: ${JSON.stringify(g)}`);
      else if (/^echo "TODO/.test(g.command)) warn(`gates[${i}]`, `gate ${cyan(g.name)}: placeholder — update gates in concertino.config.json`);
      if (g.reuse !== undefined && typeof g.reuse !== 'boolean') fail(`gates[${i}].reuse`, `gates[${i}].reuse must be true or false`);
    });
  }
  collectGateReuseIssues(cfg.gateReuse, fail);

  // ── Models ───────────────────────────────────────────────────────────────
  sec('Models');
  const rawModels = cfg.models;
  const oldFlatKeys = (rawModels && typeof rawModels === 'object')
    ? Object.keys(rawModels).filter((k) => typeof rawModels[k] === 'string')
    : [];
  if (oldFlatKeys.length) {
    fail('models',
      `models is the pre-delivery-speed-presets flat shape (bare string value(s) for: ${oldFlatKeys.join(', ')}). ` +
      `models is now per-harness, per-role: models.orchestrator="sonnet" -> models["claude-code"].orchestrator="sonnet"; ` +
      `models.codex="codex-mini-latest" -> models.codex.<role>="codex-mini-latest" per role, or omit entirely to use ` +
      `modelTiers.codex.standard. See CHANGELOG for the full migration.`
    );
  } else {
    const c2 = withModelDefaults(JSON.parse(JSON.stringify(cfg)));
    const ALIASES = ['opus', 'sonnet', 'haiku'];
    for (const role of ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor']) {
      const m = resolveModel(c2, 'claude-code', role);
      if (isOllamaRouted(c2, 'claude-code', role)) {
        // CON-75 direct route: this resolved through providers.ollama.models,
        // a real Ollama model id (e.g. "qwen3:8b"), not a hosted alias — the
        // alias/`claude-`-prefix check below does not apply to it.
        ok('claude-code.' + role, m);
        continue;
      }
      (ALIASES.includes(m) || /^claude-/.test(m))
        ? ok('claude-code.' + role, m)
        : warn(`models.claude-code.${role}`, `models["claude-code"].${role}: unrecognized alias "${m}" — check Claude Code docs for valid model aliases`);
    }
    if ((cfg.harnesses || []).includes('codex')) {
      for (const role of ['executor', 'evaluator', 'auditor']) {
        ok('codex.' + role, resolveModel(c2, 'codex', role));
      }
    }
    if ((cfg.harnesses || []).includes('opencode')) {
      for (const role of ['orchestrator', 'executor', 'evaluator', 'skeptic', 'auditor']) {
        ok('opencode.' + role, resolveModel(c2, 'opencode', role));
      }
    }
  }

  // ── UI & dev servers ─────────────────────────────────────────────────────
  sec('UI & dev servers');
  const ui = cfg.ui || {};
  if (ui.enabled) {
    ['playwright', 'none'].includes(ui.tool)
      ? ok('ui.tool', ui.tool)
      : fail('ui.tool', `ui.tool must be playwright|none (got: ${JSON.stringify(ui.tool)})`);
    (ui.triggers && ui.triggers.length)
      ? ok('ui.triggers', ui.triggers.join(', '))
      : warn('ui.triggers', 'ui.triggers is empty — UI review will never activate');
    const hasDev = cfg.devServers && (cfg.devServers.backend || cfg.devServers.frontend);
    if (!hasDev) warn('devServers', 'ui.enabled is true but no devServers configured — start-servers.sh will be a no-op');
  } else {
    ok('ui', dim('disabled') + '  (Phase 3 N/A for all tickets)');
  }
  const ds = cfg.devServers || {};
  for (const side of ['backend', 'frontend']) {
    const s = ds[side];
    if (s) {
      if (!s.start)  fail(`devServers.${side}.start`, `devServers.${side}.start is required`);
      if (!s.health) fail(`devServers.${side}.health`, `devServers.${side}.health is required`);
      if (s.start && s.health) ok(side, s.health);
    }
  }

  // ── Canonical docs ───────────────────────────────────────────────────────
  sec('Canonical docs');
  const docs = cfg.canonicalDocs || [];
  // CON-195: role-template cache for the placeholder-coverage check below —
  // read once per role, from the PACKAGE's own core (REPO, not a resolved
  // worktree core — lib/config.js must not require lib/cli/resolve-core, see
  // design.md Decision 3 / tasks.md 3.3). `undefined` means "could not read
  // this role's template", which is the deliberate fail-silent arm: an
  // unreadable template is an environment fact, not a config defect.
  const roleTemplateCache = new Map();
  const readRoleTemplate = (role) => {
    if (roleTemplateCache.has(role)) return roleTemplateCache.get(role);
    let content;
    try {
      content = read(path.join(REPO, 'core', 'roles', role + '.md'));
    } catch (e) {
      content = undefined;
    }
    roleTemplateCache.set(role, content);
    return content;
  };
  if (!docs.length) {
    ok('canonicalDocs', dim('none configured'));
  } else {
    docs.forEach((d, i) => {
      if (!d.path || !d.bindTo || !d.bindTo.length) {
        fail(`canonicalDocs[${i}]`, `canonicalDoc missing path or bindTo: ${JSON.stringify(d)}`);
        return;
      }
      // CON-195 (design.md Decision 1 / tasks.md 3.1-3.2): every `bindTo`
      // target must (a) be a role this repo actually supports, and (b) have
      // a docs placeholder in its role template to render into — derived
      // from ROLES, not a hardcoded pair, so a future sixth role cannot
      // silently reintroduce this gap. A binding that fails either check is
      // reported here and skipped by the exists()/ok() path below so it is
      // never ALSO reported as successfully configured.
      let bindToOk = true;
      for (const role of d.bindTo) {
        // CON-332: `ticket` is the ticket definition, rendered for Claude Code only.
        if (role === 'ticket') {
          if (!(cfg.harnesses || ['claude-code']).includes('claude-code')) {
            warn(`canonicalDocs[${i}].bindTo`,
              `canonicalDocs "${d.path}" is bound to "ticket", which renders nowhere without the claude-code harness`);
          }
          continue;
        }
        if (!ROLES.includes(role)) {
          fail(`canonicalDocs[${i}].bindTo`,
            `canonicalDocs "${d.path}" binds to unsupported role "${role}" (supported: ${ROLES.concat('ticket').join(', ')})`);
          bindToOk = false;
          continue;
        }
        const template = readRoleTemplate(role);
        if (template === undefined) continue; // cannot tell — not a config defect
        const placeholder = '{{block:' + docsPlaceholderName(role) + '}}';
        if (!template.includes(placeholder)) {
          fail(`canonicalDocs[${i}].bindTo`,
            `canonicalDocs "${d.path}" is bound to role "${role}", but core/roles/${role}.md has no ${placeholder} placeholder to render into`);
          bindToOk = false;
        }
      }
      if (!bindToOk) return;
      if (!exists(path.join(out, d.path))) {
        warn(`canonicalDocs[${i}].path`, `canonicalDocs "${d.path}" not found in project root — agents will fail to read it`);
      } else {
        ok(d.path, dim('→') + ' ' + d.bindTo.join(', '));
      }
    });
  }

  // ── Budgets (NEW — tasks.md 1.2, design.md Decision 2) ──────────────────
  // Every field here is `type: integer` with no schema `minimum` — so "is an
  // integer" (Number.isInteger) is the whole check; nothing below invents a
  // lower bound the schema itself does not declare.
  sec('Budgets');
  const budgets = cfg.budgets || {};
  const BUDGET_KEYS = ['executionCycles', 'skepticDesignRounds', 'skepticFinalRounds', 'debugAttempts'];
  const setBudgetKeys = BUDGET_KEYS.filter((k) => budgets[k] !== undefined);
  if (!setBudgetKeys.length) {
    ok('budgets', dim('unset — using schema defaults'));
  } else {
    for (const k of setBudgetKeys) {
      Number.isInteger(budgets[k])
        ? ok('budgets.' + k, budgets[k])
        : fail(`budgets.${k}`, `budgets.${k} must be an integer (got: ${JSON.stringify(budgets[k])})`);
    }
  }

  // ── Dashboard (NEW — tasks.md 1.3, design.md Decision 2) ────────────────
  // `maxConcurrent`/`escalationTimeoutMinutes`/`retentionDays` minimums
  // mirror config/concertino.schema.json's own `minimum` values exactly
  // (1/0/1 respectively, schema.json lines ~123-133) — not invented here.
  sec('Dashboard');
  const dash = cfg.dashboard || {};
  if (dash.tmuxSession !== undefined) {
    typeof dash.tmuxSession === 'string'
      ? ok('dashboard.tmuxSession', dash.tmuxSession)
      : fail('dashboard.tmuxSession', `dashboard.tmuxSession must be a string (got: ${JSON.stringify(dash.tmuxSession)})`);
  }
  if (dash.launchCommand !== undefined) {
    typeof dash.launchCommand === 'string'
      ? ok('dashboard.launchCommand', dash.launchCommand)
      : fail('dashboard.launchCommand', `dashboard.launchCommand must be a string (got: ${JSON.stringify(dash.launchCommand)})`);
  }
  const DASHBOARD_MINIMUMS = { maxConcurrent: 1, escalationTimeoutMinutes: 0, retentionDays: 1 };
  for (const k of Object.keys(DASHBOARD_MINIMUMS)) {
    if (dash[k] === undefined) continue;
    const min = DASHBOARD_MINIMUMS[k];
    (Number.isInteger(dash[k]) && dash[k] >= min)
      ? ok('dashboard.' + k, dash[k])
      : fail(`dashboard.${k}`, `dashboard.${k} must be an integer >= ${min} (got: ${JSON.stringify(dash[k])})`);
  }
  const lpConf = dash.launchPad || {};
  if (lpConf.enabled !== undefined) {
    typeof lpConf.enabled === 'boolean'
      ? ok('dashboard.launchPad.enabled', lpConf.enabled)
      : fail('dashboard.launchPad.enabled', `dashboard.launchPad.enabled must be a boolean (got: ${JSON.stringify(lpConf.enabled)})`);
  }
  if (lpConf.backlog !== undefined) {
    typeof lpConf.backlog === 'boolean'
      ? ok('dashboard.launchPad.backlog', lpConf.backlog)
      : fail('dashboard.launchPad.backlog', `dashboard.launchPad.backlog must be a boolean (got: ${JSON.stringify(lpConf.backlog)})`);
  }

  // CON-148. Checked against the RAW config, not withDefaults()'s output, so a
  // mistyped value is reported rather than masked by the default merge.
  const cleanupConf = cfg.cleanup || {};
  if (cleanupConf.skipSync !== undefined) {
    typeof cleanupConf.skipSync === 'boolean'
      ? ok('cleanup.skipSync', cleanupConf.skipSync)
      : fail('cleanup.skipSync', `cleanup.skipSync must be a boolean (got: ${JSON.stringify(cleanupConf.skipSync)})`);
  }

  // CON-157. Checked against the RAW config; absent means no output at all.
  if (cfg.devData !== undefined) {
    const dd = cfg.devData;
    const oneLine = (v) => typeof v === 'string' && v.trim() !== '' && !/[\r\n\0]/.test(v);
    const bad = (field, message) => fail(`devData${field}`, `devData${field} ${message}`);
    if (!dd || typeof dd !== 'object' || Array.isArray(dd)) {
      bad('', 'must be an object');
    } else {
      for (const k of ['delete', 'exists', 'probe']) {
        if (dd[k] === undefined) continue;
        oneLine(dd[k]) ? ok('devData.' + k, dd[k]) : bad('.' + k, 'must be a non-empty, single-line string');
      }
      if ((dd.delete === undefined) !== (dd.exists === undefined)) {
        bad('', 'needs delete and exists together: a delete that cannot be checked is not a teardown');
      }
      if (dd.timeoutSec !== undefined && !(Number.isInteger(dd.timeoutSec) && dd.timeoutSec >= 1)) {
        bad('.timeoutSec', `must be an integer >= 1 (got: ${JSON.stringify(dd.timeoutSec)})`);
      }
      if (dd.exempt !== undefined) {
        const valid = Array.isArray(dd.exempt) && dd.exempt.every((e) =>
          e && typeof e.kind === 'string' && /^[A-Za-z0-9_.-]+$/.test(e.kind) && oneLine(e.reason));
        valid
          ? ok('devData.exempt', dd.exempt.map((e) => e.kind).join(', ') || dim('none'))
          : bad('.exempt', 'must be a list of {kind, reason}, both required');
      }
    }
  }

  // ── Providers (NEW — design.md Decision 4, tasks.md 2.7) ────────────────
  // A no-op section when providers/providers.ollama is absent — every check
  // below is scoped inside the `if (ollama)` guard, so an unconfigured
  // project (or one with providers: {}, withDefaults()'s own default) prints
  // nothing new here and fails nothing new.
  sec('Providers');
  const ollama = cfg.providers && cfg.providers.ollama;
  if (!ollama) {
    ok('providers', dim('none configured'));
  } else {
    (typeof ollama.baseUrl === 'string' && ollama.baseUrl.length)
      ? ok('providers.ollama.baseUrl', ollama.baseUrl)
      : fail('providers.ollama.baseUrl', `providers.ollama.baseUrl must be a non-empty string (got: ${JSON.stringify(ollama.baseUrl)})`);

    const ollamaHarnesses = ollama.harnesses || [];
    const cfgHarnesses = Array.isArray(cfg.harnesses) ? cfg.harnesses : [];
    const unknownOllamaHarnesses = ollamaHarnesses.filter((h) => !cfgHarnesses.includes(h));
    if (unknownOllamaHarnesses.length) {
      fail('providers.ollama.harnesses',
        `providers.ollama.harnesses names harnesses not present in this project's own harnesses: ` +
        `${unknownOllamaHarnesses.join(', ')} (configured harnesses: ${cfgHarnesses.join(', ') || '(none)'})`);
    } else if (ollamaHarnesses.length) {
      ok('providers.ollama.harnesses', ollamaHarnesses.join(', '));
    } else {
      ok('providers.ollama.harnesses', dim('none — providers.ollama is configured but no harness routes through it'));
    }

    // CON-75: `gateway` is optional for every harness, including claude-code
    // — Ollama now serves a native Anthropic-compatible endpoint, so
    // claude-code can route directly (no gateway) or through a gateway; both
    // are valid. Absence of `gateway` is no longer an error on its own. An
    // incomplete `gateway` (present but no non-empty `baseUrl`) remains an
    // error on either route (design.md Risks: closes a pre-existing gap
    // where this half-state silently passed validation).
    if (ollama.gateway) {
      (typeof ollama.gateway.baseUrl === 'string' && ollama.gateway.baseUrl.length)
        ? ok('providers.ollama.gateway', ollama.gateway.baseUrl)
        : fail('providers.ollama.gateway.baseUrl',
            'providers.ollama.gateway is configured but providers.ollama.gateway.baseUrl is ' +
            'missing or empty — set it, or remove providers.ollama.gateway entirely to use the ' +
            'direct route instead.');
    } else if (ollamaHarnesses.includes('claude-code')) {
      ok('providers.ollama.route', 'direct' + dim(' (no gateway configured — claude-code reaches Ollama natively)'));
    }

    if (ollama.apiKeyEnv) ok('providers.ollama.apiKeyEnv', ollama.apiKeyEnv);
  }

  // ── Agent guard (CON-261) ───────────────────────────────────────────────
  // Both keys are booleans. Anything else would silently read as "on" or "off"
  // in the renderer, and a guard that is off by a typo is worse than a refusal.
  if (cfg.agentGuard !== undefined) {
    if (cfg.agentGuard === null || typeof cfg.agentGuard !== 'object' || Array.isArray(cfg.agentGuard)) {
      fail('agentGuard', `agentGuard must be an object (got: ${JSON.stringify(cfg.agentGuard)})`);
    } else {
      for (const key of ['enabled', 'refuseInPlaceEdits']) {
        if (cfg.agentGuard[key] !== undefined && typeof cfg.agentGuard[key] !== 'boolean') {
          fail('agentGuard.' + key, `agentGuard.${key} must be true or false (got: ${JSON.stringify(cfg.agentGuard[key])})`);
        }
      }
    }
  }

  // ── Yield guard (CON-146) ───────────────────────────────────────────────
  if (cfg.yieldGuard !== undefined) {
    const y = cfg.yieldGuard;
    if (y === null || typeof y !== 'object' || Array.isArray(y)) {
      fail('yieldGuard', `yieldGuard must be an object (got: ${JSON.stringify(y)})`);
    } else {
      if (y.enabled !== undefined && typeof y.enabled !== 'boolean') {
        fail('yieldGuard.enabled', `yieldGuard.enabled must be true or false (got: ${JSON.stringify(y.enabled)})`);
      }
      if (y.maxWaitMinutes !== undefined && !(Number.isInteger(y.maxWaitMinutes) && y.maxWaitMinutes >= 1)) {
        fail('yieldGuard.maxWaitMinutes', `yieldGuard.maxWaitMinutes must be a positive integer (got: ${JSON.stringify(y.maxWaitMinutes)})`);
      }
    }
  }

  // ── Agent-merge protectedPaths (NEW — CON-193) ──────────────────────────
  // Validated unconditionally (not gated on agentMerge.enabled/claude-code,
  // unlike the permission-grant section below): a malformed entry is a
  // config error regardless of whether agent-merge is currently on, since
  // enabling it later must not silently inherit a bad list. An empty-string
  // entry is its own named arm (not folded into "non-string") because an
  // empty `:(glob)` pathspec matches every path in the tree — see design.md
  // Decision 3.
  if (cfg.agentMerge && cfg.agentMerge.protectedPaths !== undefined) {
    const pp = cfg.agentMerge.protectedPaths;
    if (!Array.isArray(pp)) {
      fail('agentMerge.protectedPaths', `agentMerge.protectedPaths must be an array (got: ${JSON.stringify(pp)})`);
    } else {
      pp.forEach((entry, i) => {
        if (typeof entry !== 'string') {
          fail(`agentMerge.protectedPaths[${i}]`, `agentMerge.protectedPaths[${i}] must be a string (got: ${JSON.stringify(entry)})`);
        } else if (entry === '') {
          fail(`agentMerge.protectedPaths[${i}]`, `agentMerge.protectedPaths[${i}] must not be an empty string — an empty glob pathspec matches every path in the tree`);
        } else if (!isPlainRelativeGlob(entry)) {
          // CON-193 (skeptic-final-2.md, C3): a POSITIVE allowlist test —
          // isPlainRelativeGlob, not a denylist of observed magic prefixes.
          // Round 1's denylist (`startsWith('!')`/`startsWith(':')`) was
          // itself defeated by round 2's leading-space shape
          // (`" !record/**"` starts with neither character); a git
          // pathspec-magic entry, or any other entry that is not
          // recognizably a plain glob, matches NOTHING when handed to git
          // — the check would silently pass even when the diff genuinely
          // touches the path, producing output indistinguishable from a
          // legitimate non-match.
          fail(`agentMerge.protectedPaths[${i}]`, `agentMerge.protectedPaths[${i}] must be a plain relative glob (got: ${JSON.stringify(entry)}) — leading/trailing whitespace, '..', a trailing '/', and any character outside [A-Za-z0-9._-/*?[]] are rejected, since any of those can make git silently match nothing and disarm the guard`);
        }
      });
    }
  }

  // ── PR stacks (CON-323) ─────────────────────────────────────────────────
  // The list rule is the gate scripts' own function, as for `ci` below.
  if (cfg.agentMerge && cfg.agentMerge.stacks !== undefined && typeof cfg.agentMerge.stacks !== 'boolean') {
    fail('agentMerge.stacks', `agentMerge.stacks must be true or false (got: ${JSON.stringify(cfg.agentMerge.stacks)})`);
  }
  if (cfg.agentMerge && cfg.agentMerge.stackLowerChecks !== undefined) {
    ciRollup.validateStackLowerChecks(cfg.agentMerge.stackLowerChecks, ciRollup.validateCiConfig(cfg.ci).value.requiredChecks)
      .forEach((msg) => fail('agentMerge.stackLowerChecks', msg));
  }

  // ── CI gate settings (CON-207) ──────────────────────────────────────────
  // Validated unconditionally, by the same function the gate scripts use, so
  // `concertino validate` and the gate cannot disagree about a block.
  if (cfg.ci !== undefined) {
    ciRollup.validateCiConfig(cfg.ci).errors.forEach((msg) => fail('ci', msg));
  }

  // ── Agent-merge (NEW — CON-88, design.md Decision 5) ────────────────────
  // A genuinely silent no-op — no section header, no ok/warn line at all —
  // unless agentMerge.enabled is true AND claude-code is configured
  // (spec.md's "Silent when agent-merge is disabled" / "Silent when
  // claude-code is not a configured harness" scenarios: this section
  // produces NO output either way, not merely no warning).
  const amHarnesses = Array.isArray(cfg.harnesses) ? cfg.harnesses : [];
  if (cfg.agentMerge && cfg.agentMerge.enabled && amHarnesses.includes('claude-code')) {
    sec('Agent-merge');
    const amCheck = checkAgentMergePermission(cfg, out);
    if (amCheck && amCheck.ok) {
      ok('agentMerge.permissions', 'grant present in .claude/settings.json');
    } else {
      const reason = (amCheck && amCheck.reason) || 'permission grant missing';
      warn('agentMerge.permissions', withAgentMergeFixHint(reason));
    }
  }

  // ── Cost tracking (NEW — track-per-run-cost-spend, design.md Decision 3) ──
  // A genuinely silent no-op — same discipline as the Agent-merge section
  // above — unless usage tracking is on AND claude-code is configured.
  const ctHarnesses = Array.isArray(cfg.harnesses) ? cfg.harnesses : [];
  if (usageTrackingOn(cfg) && ctHarnesses.includes('claude-code')) {
    sec('Cost tracking');
    const ctCheck = checkCostTrackingHook(cfg, out);
    if (ctCheck && ctCheck.ok) {
      ok('costTracking.hooks', 'Stop + SessionEnd + SubagentStop present in .claude/settings.json');
    } else {
      const reason = (ctCheck && ctCheck.reason) || 'hook entries missing';
      warn('costTracking.hooks', withCostTrackingFixHint(reason));
    }
  }

  return { errors, warnings };
}

// ---------- schema flattening (settings screen, design.md Decision 3) -----

function loadSchema() {
  return JSON.parse(read(SCHEMA_PATH));
}

function resolveRef(schema, ref) {
  const m = /^#\/\$defs\/(.+)$/.exec(ref || '');
  if (!m) return {};
  return (schema.$defs && schema.$defs[m[1]]) || {};
}

// Walks one schema node, resolving a `$ref` (if present) before deciding
// whether to recurse (object with `properties`) or record a leaf. `path_` is
// the dotted path built up so far; `out` is the Map leaves are written into.
function flattenNode(node, schema, path_, out) {
  const resolved = node && node.$ref ? resolveRef(schema, node.$ref) : (node || {});
  if (resolved.type === 'object' && resolved.properties) {
    for (const key of Object.keys(resolved.properties)) {
      flattenNode(resolved.properties[key], schema, path_ ? path_ + '.' + key : key, out);
    }
    return;
  }
  out.set(path_, {
    description: resolved.description,
    type: resolved.type,
    enum: resolved.enum,
    default: resolved.default,
    // CON-72: an array leaf's ELEMENT schema, resolved through its own
    // `$ref` the same way the node itself was. Without this a consumer can
    // see only `type: 'array'` and cannot tell an array of enum values
    // (offer a multi-select) from an array of strings (offer a delimited
    // text edit) from an array of objects (genuinely structural, no editor)
    // — which is exactly the distinction the settings screen has to make to
    // stop rendering every array as read-only.
    items: resolved.type === 'array' && resolved.items
      ? (resolved.items.$ref ? resolveRef(schema, resolved.items.$ref) : resolved.items)
      : undefined,
  });
}

// flattenSchema(schema, configInstance) -> Map<dottedPath, { description,
// type, enum, default }>. `configInstance` is only consulted for `speeds`,
// whose named presets exist solely in the config instance, not as static
// schema property names (design.md Decision 3 / tasks.md 2.1-2.2). Every
// other section resolves purely from `schema` itself, `$ref`s included.
function flattenSchema(schema, configInstance) {
  const out = new Map();
  const props = (schema && schema.properties) || {};
  for (const key of Object.keys(props)) {
    if (key === 'speeds') {
      const speedRef = props.speeds && props.speeds.additionalProperties;
      const names = Object.keys((configInstance && configInstance.speeds) || {});
      const speedNames = names.length ? names : ['default'];
      for (const name of speedNames) flattenNode(speedRef, schema, 'speeds.' + name, out);
      continue;
    }
    flattenNode(props[key], schema, key, out);
  }
  return out;
}

// The schema's own top-level key declaration order — the settings screen's
// section list order (tasks.md 3.1). `Object.keys` on a plain object
// literal parsed from JSON preserves source (insertion) order for string
// keys, so this is exactly the order `config/concertino.schema.json` itself
// declares them in.
function schemaSectionOrder(schema) {
  return Object.keys((schema && schema.properties) || {});
}

module.exports = {
  REPO, SCHEMA_PATH,
  DEFAULT_MODEL_TIERS, IMPLICIT_DEFAULT_SPEED, ROLES, CODEX_MODEL_FALLBACK, FALLBACK_MODEL, VALID_HARNESSES,
  docsPlaceholderName, isPathspecMagic, isPlainRelativeGlob,
  withModelDefaults, withDefaults, branchNamingRule, resolveModel, isOllamaRouted,
  deepSet, coerce, getAtPath,
  loadConfig, collectConfigIssues,
  agentMergePermissionRules, MERGE_SCRIPT_RULE, STACK_SCRIPT_RULE, checkAgentMergePermission, withAgentMergeFixHint,
  checkCostTrackingHook, withCostTrackingFixHint, usageTrackingOn,
  parseHarnessOverrideLabels, classifyHarnessOverride,
  parseProviderOverrideLabels, classifyProviderOverride,
  loadSchema, flattenSchema, schemaSectionOrder, resolveRef,
};
