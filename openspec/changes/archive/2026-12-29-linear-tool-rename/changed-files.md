- `core/scripts/lib/linear-tools.cjs` — new: the one home of the Linear server and tool names, role access, filing recogniser and matcher source
- `core/scripts/agent-guard.cjs` — recognises the filing calls on any Linear server and judges the new call shapes
- `core/scripts/README.md` — the guard's row names the new module
- `core/roles/orchestrator.md` — literal tool names replaced by blocks; resume tool-check block
- `core/roles/evaluator.md`, `core/roles/skeptic.md`, `core/roles/auditor.md` — `{{block:ticketRead}}`
- `lib/cli/render.js` — Linear call shapes, start-of-run and resume checks, per-provider filing text
- `lib/cli/emit.js`, `lib/cli/diff.js`, `lib/cli/eject.js` — one `claudeTools` helper composes the tool lists
- `lib/cli/agent-guard.js` — matcher and doctor samples from the module
- `adapters/claude-code/agents.json` — `linear` arrays removed
- `scripts/concertino/agent-guard.cjs`, `scripts/concertino/lib/linear-tools.cjs`, `scripts/concertino/README.md` — copies of what `sync` renders
- `docs/agent-guard.md`, `docs/config-reference.md`, `config/concertino.schema.json`, `skills/concertino-fleet-driver/SKILL.md` — new names and rules
- `test/linear-tools.test.js` — new: tool lists by access, no literal names, start-of-run and resume text, github and local renders
- `test/agent-guard-followup.test.js`, `test/agent-guard-mutation.test.js`, `test/agent-guard-render.test.js` — new shapes, mutation cases, matcher
- `test/config.test.js` — the partial repo copy includes the new module
- `test/scripts/standalone-triage-render.test.sh`, `test/scripts/follow-up-policy-render.test.sh`, `test/scripts/assert-helpers.test.sh` — new wording and labels

## Run 2

- `core/scripts/agent-guard.cjs` — a `CreateIssue` label given by id is refused before follow-up detection; redundant `ROUTED` entry removed
- `lib/cli/render.js` — one quoting rule shared by both GitHub filing texts
- `openspec/specs/ticket-drafting-escalation/spec.md` — stale tool name removed

## Root causes of the failures found while implementing

- A create with labels given only by id and no origin line was allowed (guard layer): detection returned before the id refusal. Probe: the earlier test asserting `newIssue({ labels: [{ id: 'x' }] })` is allowed passed on 75fcf44.
- The non-policy GitHub text had no quoting rule (render layer). Probe: `lib/cli/render.js` at 75fcf44, where only `githubFiling` carried it.

- Test copy of the repo lacked the new module (test fixture layer). Probe: `npm test`; output `Cannot find module '../../core/scripts/lib/linear-tools.cjs'` from the temp copy of `render.js`.
- A new test file used `mkdtempSync` directly (test hygiene guard). Probe: `npm test`; output `found raw mkdtempSync(os.tmpdir()) in: test/linear-tools.test.js`.
- `assert-helpers.test.sh` named a renamed assertion label (test layer). Probe: `npm test`; output `'label: linear with no followUpLabel emits no relatedTo instruction' fails ... it did not`.
