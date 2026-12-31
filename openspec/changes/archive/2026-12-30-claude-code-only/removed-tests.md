# Removed and rewritten tests (CON-330)

Every test case name that a run at the base commit (`292b6dd7`, origin/main) printed for a file, and that a run at the
branch head (`e904fa05`) did not print for that file: 642 names in 52 files. A case listed here was removed, renamed
or rewritten; the line above each block names the feature.

## Method

- Both commits were exported with `git archive` into empty scratch folders, and `node test/run.js` was run in each, one
  tree at a time. Names come from the run output of every test file, changed or not: TAP `ok` lines (with parent
  subtest names), shell `ok` lines, and `(pass)` lines from `claude plugin test`. No JavaScript file's name count
  differed from its own `# tests` line.
- `test/scripts/emit-event.test.sh` reads an old commit from git history, which an export lacks. It failed in both
  full runs for that reason; that commit was fetched into both exports and the file was run again in each, where it
  passed. Its names come from the second run. Every other file passed in the full runs.
- Base: 220 files, 12881 case results. Head: 218 files, 12381. No name present in both trees is printed fewer times at
  the head.
- Names were compared after replacing export paths, `/tmp` paths, 40-character hashes, pids and millisecond timings
  with placeholders. None of the names listed here needed a placeholder.
- 17 of the 642 differ only by a line number or a count inside the name. They are the same case and are listed
  separately at the end, so 625 names are removed, renamed or rewritten.

## `test/agent-guard-render.test.js` (19)

Codex hooks file and OpenCode plugin wiring of the agent guard.

```text
codex: a fresh hooks file has our Bash handler with the git-root command
codex: merge keeps foreign hooks, is idempotent, and removal deletes an emptied file
codex: a malformed hooks file is an error
opencode: the plugin carries a generated-by header and one default export with both entry points
opencode V1: tool.execute.before throws the refusal for an env read and passes an ordinary call
opencode V1: the in-place rule is off, because OpenCode gives the hook no role
opencode V2: setup registers execute.before with the documented event shape (event.tool, event.input)
opencode V2: setup awaits ctx.tool.hook
opencode: a call whose arguments are not the documented shape is logged and goes ahead
opencode: the plugin spawns node, not process.execPath
opencode: node absent from PATH is logged and the call goes ahead
opencode: a missing guard script is logged and the call goes ahead
sync wires all three harnesses by default, and a second sync changes no bytes
a plugin file that is not ours is never deleted on disable
doctor warns when the hook is wired and the script is missing, and says Codex needs trust
the secrets rule is in every rendered role of every harness, and in the fleet-driver skill
a hand-written plugin file with no header of ours is not overwritten on enable: left, warned, non-zero exit
final gate: disabling the guard leaves an empty hooks object alone, in both formats
policy on with GitHub: the matcher is unchanged, and Codex and OpenCode are unchanged
```

## `test/archive.test.js` (10)

Run-archive harness filter and selector.

```text
an unset harness filter applies no harness filtering
a set harness filter narrows to exactly that harness
filters combine — a run matching the substring but not the harness is excluded
observedHarnesses: distinct, non-null values in first-seen order
nextHarness: from "any" (null), cycles to the first observed value
nextHarness: advances through the observed list
nextHarness: wraps from the last observed value back to "any" (null)
nextHarness: no observed harnesses at all stays "any"
harness focus: Enter cycles the harness filter
harness focus: space also cycles the harness filter
```

## `test/await-commit.test.js` (1)

Per-harness renders (case renamed).

```text
every harness renders the Delivery commit wait and its two rules
```

## `test/cli-report.test.js` (1)

Removed `harness:` label check; the single-ticket fetch it used is gone (case renamed).

```text
4.4: the report requests completed states and uses fetchTickets, never fetchOneTicket
```

## `test/cli-shared.test.js` (8)

Multi-value `--harness` list parsing (replaced by `harnessFlagError`).

```text
parseHarnessList: single valid value
parseHarnessList: valid comma-separated list
parseHarnessList: whitespace around commas is trimmed
parseHarnessList: a trailing comma drops the resulting empty entry
parseHarnessList: repeated commas drop every resulting empty entry
parseHarnessList: one invalid entry is named in the error, valid set listed
parseHarnessList: multiple invalid entries are all named together in one error
parseHarnessList: empty/undefined raw falls back to the given fallback array
```

## `test/completion.test.js` (3)

`--harness` completion (cases renamed).

```text
fish completion: eject offers --role (five role names) and --harness
zsh completion: eject offers --role (five role names) and --harness
bash completion: pre-existing --harness/--example/--run/completion entries unchanged
```

## `test/config.test.js` (40)

`providers.ollama`, Ollama model routing, the `harness:` label and `validate --ticket` check, harness-not-configured
branches.

```text
opencode is accepted as a valid harness with no "unknown harnesses" error
withDefaults leaves the default harnesses list unchanged (opencode not added)
providers.ollama accepted with no errors attributable to the providers block
absent providers is a no-op: collectConfigIssues reports nothing for the Providers section
resolveModel: provider model map used when harness is Ollama-routed and no explicit override
resolveModel: explicit models.<harness>.<role> override wins over the provider model map
resolveModel: claude-code is NOT routed through the provider model map on the gateway route
resolveModel: claude-code IS routed through the provider model map on the direct route (CON-75, no gateway configured)
resolveModel: a fourth/unknown harness falls back to FALLBACK_MODEL['claude-code'], never a bare ternary default
isOllamaRouted: true only when harness is in providers.ollama.harnesses and no explicit override
isOllamaRouted: claude-code IS routed on the direct route (no gateway configured)
isOllamaRouted: claude-code is excluded on the gateway route
isOllamaRouted: claude-code with an explicit override is excluded on either route
isOllamaRouted: non-claude-code harnesses are unaffected by the gateway key
validation: a real Ollama model id for claude-code on the direct route is not warned as an unrecognized alias
validation: a genuinely bad claude-code model still warns on the gateway route (baseline unchanged)
validation passes on the direct route: claude-code + baseUrl + no gateway (CON-75)
validation fails when providers.ollama.gateway is configured but incomplete (no baseUrl)
validation passes with a complete gateway configured (unchanged)
providers.ollama.harnesses naming a harness this project has not configured is rejected
providers.ollama.baseUrl must be a non-empty string when providers.ollama is present
VALID_HARNESSES is the exact implemented-adapter set, in order
parseHarnessOverrideLabels: no matching label -> null
parseHarnessOverrideLabels: one matching label -> its value
parseHarnessOverrideLabels: more than one matching label -> every value (caller decides ambiguous)
classifyHarnessOverride: no label -> no-override
classifyHarnessOverride: implemented value -> valid
classifyHarnessOverride: opencode (CON-63) is an implemented value -> valid
classifyHarnessOverride: unimplemented value -> invalid
classifyHarnessOverride: two harness: labels -> ambiguous
ticketHarnessCheck omitted -> no ticket-harness line, no new errors (tasks.md 4.5 no-op)
ticketHarnessCheck kind=no-override -> informational, no error
ticketHarnessCheck kind=valid -> informational, names ticket + value, no error
ticketHarnessCheck kind=invalid -> validation error naming ticket + value
ticketHarnessCheck kind=ambiguous -> validation error naming every value
ticketHarnessCheck kind=unsupported-provider -> informational, no error
Agent-merge section: claude-code absent from harnesses -> section entirely silent
checkAgentMergePermission returns null (not applicable) when claude-code is not configured
checkCostTrackingHook returns null (not applicable) when claude-code is not configured
Cost tracking section: claude-code absent from harnesses -> section entirely silent
```

## `test/controllers-archive.test.js` (2)

Run-archive harness selector.

```text
cycle-archive-harness advances through the observed values and wraps to "any"
cycle-archive-harness recomputes the observed set fresh each time (not fixed at open time)
```

## `test/controllers-fleet.test.js` (3)

Address-failure refusal for non-Claude runs.

```text
address-failure on a claude-code run spawns via submitTicket with the address-failure command
address-failure on a non-claude-code run shows an inline notice instead of spawning
confirm-bulk-address: a non-claude-code ticket in the batch is reported ok:false with that reason
```

## `test/controllers-launchpad.test.js` (8)

Harness and provider choice in the launch plan and presets.

```text
apply-preset sets every reachable dimension at once
apply-preset converts claude-code (canonical) to the claude CLI label before matching plan.harnesses
an unreachable harness is left unchanged; every other reachable dimension still applies
provider is left unchanged when providers.ollama is not configured for the project
provider is left unchanged under a dashboard.launchCommand override (perRowEditable is false)
cycle-harness still cycles harness and rebuilds the command/models preview
cycle-harness still drops an explicit "default" provider the new harness cannot route to
cycle-provider still cycles through providerChoices and rebuilds the command
```

## `test/controllers-presets.test.js` (5)

Harness and provider fields of presets.

```text
open-presets computes providerConfigured from ctx.config
a fresh preset defaults harness to null when the project has no configured harnesses
h cycles the selected row's harness through null + configured harnesses (canonical), wrapping
h falls back to [null, claude-code] when the project configures no harnesses
p cycles the provider only when providers.ollama is configured, and is a no-op otherwise
```

## `test/design-gate-prior-reports.test.js` (4)

Codex and OpenCode renders.

```text
codex: the skeptic reads and dispositions every earlier design report
codex: the orchestrator does not brief the skeptic on earlier objections
opencode: the skeptic reads and dispositions every earlier design report
opencode: the orchestrator does not brief the skeptic on earlier objections
```

## `test/diff-coverage.test.js` (3)

`diff` coverage of Codex files and AGENTS.md.

```text
a local edit to a codex role file is reported as changed
a drifted CONCERTINO-managed region in AGENTS.md is reported as changed, hand-authored content untouched
a local edit to .codex/prompts/concertino-deliver.md is reported as changed
```

## `test/discovery.test.js` (1)

Configured-harness binary mapping (case renamed).

```text
configuredBinaries maps a configured harness through cliLabel and always includes the extras
```

## `test/drilldown.test.js` (4)

Harness shown in the run drill-down (cases rewritten).

```text
renders the header: ticket, change name, branch, worktree, ports, harness/model
a non-Claude-Code run with no cost data names the harness explicitly
a Claude Code run with no cost data shows a generic notice, distinct from the harness-named one
at 84 cols, the harness/model on run started is no longer truncated away
```

## `test/eject.test.js` (8)

Multi-harness `eject` (remaining cases rewritten).

```text
eject --harness=claude-code,opencode renders two headered sections in list order
eject --role=skeptic --harness=codex,claude-code skips codex, renders only claude-code (headered), exits 0
eject --role=bogus --harness=claude-code,opencode prints exactly one "unknown role" error, no stdout, exits non-zero
eject --role=bogus --harness=codex produces the same single "unknown role" shape as the multi-harness case
eject --role=skeptic --harness=codex (single, unsupported) exits non-zero with no stdout
eject --harness=bogus rejects with the bad value and valid set named, exits non-zero, prints no rendered output
sync --harness=bogus rejects, exits non-zero, and writes no rendered files
diff --harness=bogus rejects, exits non-zero, and names the bad value plus the valid set
```

## `test/emit.test.js` (4)

Codex and OpenCode emitters, manifest carry-over for partial harness syncs, sync without claude-code.

```text
emitCodex writes no equivalent address-failure prompt file
emitOpencode writes no equivalent address-failure prompt file
writeRenderManifest carries over earlier entries that still exist on disk
CON-236 P1: agent-merge on without claude-code writes no settings.json
```

## `test/fleet.test.js` (7)

Per-harness METRICS breakdown.

```text
metricsFor.harnessBreakdown has one entry for a single-harness fleet
metricsFor.harnessBreakdown has one entry per distinct harness, each scoped to its own runs
metricsFor.harnessBreakdown excludes runs with no recorded harness
metricsFor.harnessBreakdown gives a harness with only in-flight runs an n/a-shaped entry, not a missing one
metricsColumnLines' multi-row throughput block still leaves "recent escalations" at least 1 row at the documented worst case (contentRows: 14, both breakdown lines present)
metricsColumnLines' expanded tier renders a "by harness" line when more than one harness is present
metricsColumnLines' expanded tier renders identically to today for a single harness and no more than one model
```

## `test/gate-records.test.js` (1)

Per-harness renders (case renamed).

```text
every role that decides on gates gets them, and the spot check, on all harnesses
```

## `test/harness.test.js` (48)

Codex and OpenCode launch commands, `harness:` and `provider:` labels, provider routing env and flags.

```text
claude-code and codex take the prompt as a positional argument
opencode passes the prompt via --prompt, never positionally
launchTemplate accepts both the canonical id and the CLI label
canonicalHarness/cliLabel round-trip every implemented harness
claude-code wins the default whenever it is configured
a codex-only project defaults to the codex CLI
an opencode-only project defaults to the opencode CLI
no/empty harnesses degrades to claude-code
addressFailureCommand is always the claude-code /concertino-address-failure template
a single valid, configured harness label resolves
no harness label resolves to null
an unimplemented harness label resolves to null (orchestrator hard-stops it, not us)
an ambiguous pair of harness labels resolves to null
a valid but unconfigured harness label resolves to null
an empty configured list means "all implemented" (no filtering)
a labelled ticket swaps the batch binary for its own harness
an unlabelled ticket keeps the batch command byte-identical
invalid/ambiguous/unconfigured labels keep the batch command
batch agent-merge and speed tokens carry over onto the swapped command
a "default" speed batch command swaps with no speed token added
a label matching the batch harness reproduces an equivalent command
harnessOfCommand maps a command back to its canonical harness
provider label aliases fold to the two canonical values
provider label is refused without providers.ollama config
provider:ollama on claude-code no longer requires a gateway (CON-75 direct route)
provider:ollama on claude-code still refuses an incomplete gateway (no baseUrl)
provider:ollama on claude-code refuses when providers.ollama is entirely absent
provider:default is a no-op (null) on a harness the project does not route
invalid or ambiguous provider labels resolve to null
providerSpawnEnv always carries CONCERTINO_PROVIDER
providerSpawnEnv sets/empties ANTHROPIC_BASE_URL for gateway claude-code
providerSpawnEnv sets ANTHROPIC_BASE_URL + placeholder ANTHROPIC_AUTH_TOKEN for direct-route claude-code
providerSpawnEnv empties ANTHROPIC_BASE_URL and sets no token for "default" on the direct route
providerSpawnEnv omits the placeholder token when providers.ollama.apiKeyEnv names a real credential
providerSpawnEnv prefers the gateway route's ANTHROPIC_BASE_URL when both baseUrl and gateway are configured
providerCommandFlags emits codex's supported --oss flags, and only for codex
providerCommandFlags omits -m when no orchestrator model is configured
launchSpecForTicket: unlabelled ticket is byte-identical, env null
launchSpecForTicket: provider:ollama on an opencode batch injects env only
launchSpecForTicket: provider:ollama on codex injects the --oss flags after the binary
launchSpecForTicket: harness + provider labels compose against the ACTUAL harness
launchSpecForTicket: claude-code gateway flip rides env, command untouched
launchSpecForTicket: custom (unrecognised) commands are never decorated
providerChoices: null-only without config; validity mirrors the label rules
launchSpecForChoices decorates provider exactly like the label path
launchSpecForChoices returns null for an unimplemented harness
resolveModelsForPlan passes the provider through as CONCERTINO_PROVIDER
withSessionName is a no-op for harnesses that cannot be named at launch
```

## `test/launchplan.test.js` (19)

Harness and provider rows and keys in the launch plan.

```text
shows harness and base branch @ commit
h is not advertised (or bound) with only one harness configured
h cycles the harness when more than one is configured
withAgentMergeFlag survives a harness change (re-applied, not dropped)
s is always advertised and bound, unlike h/m
a ticket whose harness label differs from the batch harness gets a ⇒ marker
a ticket whose harness label matches the batch harness renders no marker
a plan with no ticketHarness map renders exactly as before
a row override note labels each dimension it overrides
H/S/P emit their cycle actions only when per-row editing is enabled
H needs a second harness; P needs a configured provider
per-row hints are advertised exactly when their keys are live
the config table says WHY H and P are unavailable, rather than hiding them silently
the config table advertises H and P once the project enables them
the provider row names the batch default in operator vocabulary
lowercase p cycles the batch provider, gated like h is on a second harness
the header shows the batch provider choice, not just the project default
a row is not tagged for merely matching the batch provider
the footer advertises p only alongside the per-row keys it belongs with
```

## `test/linear-tools.test.js` (1)

Per-harness renders (case renamed).

```text
the orchestrator is told to check the tools at the start, on every harness, and how one counts as present
```

## `test/linear.test.js` (7)

Single-ticket fetch used only by `validate --ticket` (removed `harness:` label check).

```text
fetchOneTicket returns id/identifier/labels for a found ticket
fetchOneTicket normalises a ticket with no labels to an empty array
fetchOneTicket rejects when the ticket is not found
fetchOneTicket requires an id before ever calling the transport
fetchOneTicket requires LINEAR_API_KEY (explicit or env) before ever calling the transport
fetchOneTicket falls back to LINEAR_API_KEY from the environment
fetchOneTicket propagates a GraphQL error the same way fetchTickets does
```

## `test/long-command-timeouts.test.js` (6)

Codex and OpenCode renders.

```text
codex: every role requires a long timeout and in-turn waiting
codex: the auditor waits on a running merge script and bounds re-runs
codex: the await-sentinel example fits in one call
opencode: every role requires a long timeout and in-turn waiting
opencode: the auditor waits on a running merge script and bounds re-runs
opencode: the await-sentinel example fits in one call
```

## `test/next-safe.test.js` (1)

The `harness` field of run.start (case renamed).

```text
run.start: a hostile speed or harness is a problem
```

## `test/presets-cache.test.js` (3)

Harness and provider validation of stored presets.

```text
null/undefined harness and provider round-trip unchanged
an entry with an invalid harness is dropped
an entry with an invalid provider is dropped
```

## `test/presets-screen.test.js` (6)

Harness and provider columns and keys.

```text
harnessWord/providerWord render null as an explicit "(none)"
providerWord uses the operator vocabulary (local/subscription)
with a preset staged, the footer hints r/d/h/s/m and S/esc
p (provider) is hinted only when providers.ollama is configured
r/d/h/s/m only fire when a preset is selected
p cycles the provider only when providers.ollama is configured
```

## `test/prompt.test.js` (10)

Inlined Codex and OpenCode prompt, provider env at launch.

```text
CONCERTINO_TICKET is injected alongside a provider-routing env, with neither overwriting the other
a codex launch is constructed with the full prompt.md content, single-quoted, ending with the bare ticket
a codex launch preserves the --agent-merge token, appended after the prompt body
a codex launch preserves a trailing speed token, appended after the prompt body
a codex launch decorated with provider flags (inserted before {{TICKET}}) still inlines correctly, flags preserved before the quoted body
an opencode launch is constructed with prompt.md's body (frontmatter stripped), single-quoted, ending with the bare ticket
Claude Code's launch command is byte-identical to today — unaffected by the codex/opencode inlining
a non-default codex operator override command passes through submitTicket byte-for-byte unchanged
an operator override with no {{TICKET}} placeholder at all is also left untouched
regression: the inlined codex prompt body (backticks, $, quotes) survives an actual sh -c hand-off byte-for-byte
```

## `test/render-markers.test.js` (1)

OpenCode guard plugin replacement.

```text
a sync over a plugin the previous version wrote replaces it, and disabling still removes it
```

## `test/scripts/agent-guard-render.test.sh` (3)

Codex hooks file and OpenCode plugin.

```text
4.2 second sync leaves the three files byte-identical
5.3 the Codex hooks file is gone
5.4 the OpenCode plugin is gone
```

## `test/scripts/assert-helpers.test.sh` (42)

Self-tests of the assertion helpers of the five removed test files. The `has_str` and `harness_of` cases now run as
`setup-worktree-args.test.sh has_str` and `run_field`.

```text
codex-ollama-render.test.sh has: present needle
codex-ollama-render.test.sh has: absent needle
codex-ollama-render.test.sh has: missing file
codex-ollama-render.test.sh has: broken grep
codex-ollama-render.test.sh hasnt: present needle
codex-ollama-render.test.sh hasnt: absent needle
codex-ollama-render.test.sh hasnt: missing file
codex-ollama-render.test.sh hasnt: broken grep
codex-ollama-render.test.sh lacks: present needle
codex-ollama-render.test.sh lacks: absent needle
codex-ollama-render.test.sh lacks: missing file
codex-ollama-render.test.sh lacks: broken grep
codex-role-render.test.sh has: present needle
codex-role-render.test.sh has: absent needle
codex-role-render.test.sh has: missing file
codex-role-render.test.sh has: broken grep
codex-role-render.test.sh lacks: present needle
codex-role-render.test.sh lacks: absent needle
codex-role-render.test.sh lacks: missing file
codex-role-render.test.sh lacks: broken grep
doctor-ollama-models.test.sh has: present needle
doctor-ollama-models.test.sh has: absent needle
doctor-ollama-models.test.sh has: missing file
doctor-ollama-models.test.sh has: broken grep
doctor-ollama-models.test.sh hasnt: present needle
doctor-ollama-models.test.sh hasnt: absent needle
doctor-ollama-models.test.sh hasnt: missing file
doctor-ollama-models.test.sh hasnt: broken grep
harness-identity.test.sh has: present needle
harness-identity.test.sh has: absent needle
harness-identity.test.sh has: missing file
harness-identity.test.sh has: broken grep
opencode-render.test.sh has: present needle
opencode-render.test.sh has: absent needle
opencode-render.test.sh has: missing file
opencode-render.test.sh has: broken grep
harness-identity.test.sh has_str: present needle
harness-identity.test.sh has_str: absent needle
harness-identity.test.sh has_str: broken grep
harness_of: no log yet
harness_of: no such repo
harness_of: broken node
```

## `test/scripts/auditor-render.test.sh` (87)

Codex auditor files, and the auditor and orchestrator text checks on the Codex and OpenCode renders.

```text
a.6 AGENTS.md indexes the auditor role file
a.6b the auditor role body lives in its own file
a.7 AGENTS.md describes agent-merge as the seventh sequential stage
a.8 concertino-auditor.toml (optional worker) is written
d.0 sync exits zero for all three harnesses
d.1 .codex auditor runs merge-pr.sh with the audited head
d.2 .codex auditor has no bare gh pr merge command to type
d.3 .codex auditor no longer reconciles a BEHIND branch
d.4 .codex auditor knows BASE-MOVED
d.5 .codex auditor counts re-runs, three in total
d.6 .codex auditor handles RACED
d.7 .codex orchestrator handles BASE-MOVED with --update-base
d.8 .codex orchestrator bounds it with BASE_UPDATES
d.9 .codex orchestrator offers update-again,human-merge,halt
d.10 .codex orchestrator no longer says the script reconciles BEHIND
d.11 .codex no unresolved template token in the auditor
d.12 .codex the head is recorded before the acceptance-criteria trace
d.13 .codex the recorded head is never read again
d.14 .codex could not fetch is a BLOCKER in both places
d.15 .codex the re-run count never restarts
d.16 .codex a third timeout says the merge may have happened
d.17 .codex the permission grant is not a second BLOCKER rule
d.18 .codex orchestrator gives one limit, not the third BASE-MOVED
d.19 .codex orchestrator: three updates, the fourth goes to a human
d.20 .codex orchestrator: the escalation names the rounds and the commits
d.21 .codex step 7 itself calls check-pr-mergeable.sh with --update-base
d.22 .codex orchestrator no longer says the flag is for that path only
d.23 .codex orchestrator no longer says the script only reads
d.24 .codex orchestrator: RACED look is bounded to 3 rounds
d.25 .codex orchestrator: no gh pr checks for a base commit
d.26 .codex orchestrator: RACE-CHECK unknown has its own text
d.27 .codex orchestrator: reports no CI on that commit as such
d.28 .codex orchestrator: ESCALATE after a possible merge checks the PR first
d.28b .codex orchestrator: a PR found merged goes to the human for Phase 4
d.36 .codex auditor: running CI and a lagging base are not a fact for a human
d.37 .codex auditor: guardrail no longer files a behind branch under ESCALATE
d.38 .codex auditor: no 'branch behind' sentence left at all
d.39 .codex auditor: a moved base is BASE-MOVED, never ESCALATE
d.40 .codex auditor: names its own handling for exits 3, 4 and 6
d.41 .codex auditor: an already merged or closed PR is named, not a base move
d.42 .codex orchestrator: an already merged PR is told to the human, no --update-base again
d.43 .codex orchestrator: a CLOSED, unmerged PR is not a Phase 4
d.44 .codex orchestrator: merged at another head is not a clean merge
d.45 .codex orchestrator: names the head other than the audited one
d.46 .codex auditor: merged at another head is an ESCALATE, not a MERGE
d.47 .codex auditor: only a third PENDING is an ESCALATE
d.1 .opencode auditor runs merge-pr.sh with the audited head
d.2 .opencode auditor has no bare gh pr merge command to type
d.3 .opencode auditor no longer reconciles a BEHIND branch
d.4 .opencode auditor knows BASE-MOVED
d.5 .opencode auditor counts re-runs, three in total
d.6 .opencode auditor handles RACED
d.7 .opencode orchestrator handles BASE-MOVED with --update-base
d.8 .opencode orchestrator bounds it with BASE_UPDATES
d.9 .opencode orchestrator offers update-again,human-merge,halt
d.10 .opencode orchestrator no longer says the script reconciles BEHIND
d.11 .opencode no unresolved template token in the auditor
d.12 .opencode the head is recorded before the acceptance-criteria trace
d.13 .opencode the recorded head is never read again
d.14 .opencode could not fetch is a BLOCKER in both places
d.15 .opencode the re-run count never restarts
d.16 .opencode a third timeout says the merge may have happened
d.17 .opencode the permission grant is not a second BLOCKER rule
d.18 .opencode orchestrator gives one limit, not the third BASE-MOVED
d.19 .opencode orchestrator: three updates, the fourth goes to a human
d.20 .opencode orchestrator: the escalation names the rounds and the commits
d.21 .opencode step 7 itself calls check-pr-mergeable.sh with --update-base
d.22 .opencode orchestrator no longer says the flag is for that path only
d.23 .opencode orchestrator no longer says the script only reads
d.24 .opencode orchestrator: RACED look is bounded to 3 rounds
d.25 .opencode orchestrator: no gh pr checks for a base commit
d.26 .opencode orchestrator: RACE-CHECK unknown has its own text
d.27 .opencode orchestrator: reports no CI on that commit as such
d.28 .opencode orchestrator: ESCALATE after a possible merge checks the PR first
d.28b .opencode orchestrator: a PR found merged goes to the human for Phase 4
d.36 .opencode auditor: running CI and a lagging base are not a fact for a human
d.37 .opencode auditor: guardrail no longer files a behind branch under ESCALATE
d.38 .opencode auditor: no 'branch behind' sentence left at all
d.39 .opencode auditor: a moved base is BASE-MOVED, never ESCALATE
d.40 .opencode auditor: names its own handling for exits 3, 4 and 6
d.41 .opencode auditor: an already merged or closed PR is named, not a base move
d.42 .opencode orchestrator: an already merged PR is told to the human, no --update-base again
d.43 .opencode orchestrator: a CLOSED, unmerged PR is not a Phase 4
d.44 .opencode orchestrator: merged at another head is not a clean merge
d.45 .opencode orchestrator: names the head other than the audited one
d.46 .opencode auditor: merged at another head is an ESCALATE, not a MERGE
d.47 .opencode auditor: only a third PENDING is an ESCALATE
```

## `test/scripts/codex-ollama-render.test.sh` (27, file removed)

Codex with Ollama.

```text
initial sync exits zero
renders .codex/config.toml
config.toml does NOT define model_providers (codex ignores it project-local)
config.toml documents the endpoint for a human reading it
config.toml points at the supported --oss route
config.toml uses the BEGIN merge marker
config.toml uses the END merge marker
executor .toml gets model_provider = "ollama"
speeds.json codex.executor stays un-folded (absent)
speeds.json keeps the explicit opencode.skeptic
speeds.json claude-code.executor stays absent
speeds.json providers.ollama.models.executor carries the map
speeds.json providers.ollama.harnesses carries the routing
resolve-speed: routed codex executor is the Ollama model
resolve-speed: routed opencode executor is the Ollama model
resolve-speed: CONCERTINO_PROVIDER=default flips codex back
resolve-speed: claude-code models never provider-substituted
resolve-speed: CONCERTINO_PROVIDER=ollama is explicit ollama
re-sync exits zero
re-sync preserves the hand-authored comment
re-sync preserves the hand-authored section
re-sync preserves the hand-authored value
re-sync still has the managed block
hand-authored content is not duplicated across re-syncs
codex-only, no providers: sync exits zero
no .codex/config.toml when codex is not Ollama-routed
executor .toml has no model_provider line when not opted in
```

## `test/scripts/codex-role-render.test.sh` (19, file removed)

Codex role rendering.

```text
sync exits zero
orchestrator body is its own file
AGENTS.md indexes orchestrator by path
executor body is its own file
AGENTS.md indexes executor by path
evaluator body is its own file
AGENTS.md indexes evaluator by path
skeptic body is its own file
AGENTS.md indexes skeptic by path
auditor body is its own file
AGENTS.md indexes auditor by path
AGENTS.md does not inline role bodies
AGENTS.md does not inline the auditor body
AGENTS.md keeps the Iron Laws (they bind every role)
AGENTS.md tells the model to read a role when entering its phase
the prompt points step 1 at the orchestrator file
the prompt points step 3 at the executor file
AGENTS.md stays small (4123 chars, was ~96000 inlined)
re-sync leaves AGENTS.md byte-identical
```

## `test/scripts/doctor-ollama-models.test.sh` (24, file removed)

`doctor` Ollama and gateway checks.

```text
warns about an unpulled model, naming the role
warns about an unpulled model, naming the model id
names it as not pulled locally
warns about a model missing tools, naming the role
warns about a model missing tools, naming the model id
names tools as the missing capability
warns about a model missing thinking, naming the role
warns about a model missing thinking, naming the model id
names thinking as the missing capability
names Codex as the requirement
the fully-capable auditor model is not warned about
no thinking warning when codex is not Ollama-routed
reports the base reachability warning
skips the per-model capability warning when unreachable
skips the per-model pulled warning when unreachable
doctor still runs its other sections when Ollama is unreachable
no pulled warning for a fully-capable config
no tools warning for a fully-capable config
no thinking warning for a fully-capable config
reports the direct route for claude-code
direct route value is "direct"
does not report a gateway route
reports the gateway route for claude-code
gateway route value is "gateway"
```

## `test/scripts/follow-up-policy-render.test.sh` (51)

Codex and OpenCode renders, the harness override check, `sync --harness=codex`.

```text
7.linear.codex/roles the standalone step was found
7.linear.codex/roles files with CreateIssue
7.linear.codex/roles no gh issue create
7.linear.opencode/agents the standalone step was found
7.linear.opencode/agents files with CreateIssue
7.linear.opencode/agents no gh issue create
2.linear orchestrator: the dispatch block comes before the harness override check
2.linear codex role carries it too
2.linear opencode agent carries it too
7.github.codex/roles the standalone step was found
7.github.codex/roles files with gh issue create
7.github.codex/roles one --label per label
7.github.codex/roles reads back with the issue number quoted
7.github.codex/roles links the origin issue by its number
7.github.codex/roles keeps the origin lines
7.github.codex/roles keeps the ticket.filed step
7.github.codex/roles ticket.filed records the issue as #<number>
7.github.codex/roles the body goes in a file
7.github.codex/roles the title is single-quoted
7.github.codex/roles says how to write a single quote in the title
7.github.codex/roles no body on the command line
7.github.codex/roles a label name with a comma needs CSV quotes
7.github.codex/roles the create command has no backtick inside its quotes
7.github.codex/roles the standalone step has no mcp__linear__
7.github.codex/roles the standalone step has no save_issue
7.github.codex/roles the standalone step has no Linear
7.github.codex/roles the standalone step has no relatedTo
7.github.codex/roles the standalone step has no addLabels
7.github.opencode/agents the standalone step was found
7.github.opencode/agents files with gh issue create
7.github.opencode/agents one --label per label
7.github.opencode/agents reads back with the issue number quoted
7.github.opencode/agents links the origin issue by its number
7.github.opencode/agents keeps the origin lines
7.github.opencode/agents keeps the ticket.filed step
7.github.opencode/agents ticket.filed records the issue as #<number>
7.github.opencode/agents the body goes in a file
7.github.opencode/agents the title is single-quoted
7.github.opencode/agents says how to write a single quote in the title
7.github.opencode/agents no body on the command line
7.github.opencode/agents a label name with a comma needs CSV quotes
7.github.opencode/agents the create command has no backtick inside its quotes
7.github.opencode/agents the standalone step has no mcp__linear__
7.github.opencode/agents the standalone step has no save_issue
7.github.opencode/agents the standalone step has no Linear
7.github.opencode/agents the standalone step has no relatedTo
7.github.opencode/agents the standalone step has no addLabels
2.github orchestrator: the dispatch block comes before the harness override check
2.github codex role carries it too
2.github opencode agent carries it too
3.1 sync --harness=codex still writes the policy file
```

## `test/scripts/harness-identity.test.sh` (50, file removed)

Harness detection, `CONCERTINO_HARNESS`, per-ticket override. The speed, READY and port cases (`c.*`, `e.*`) moved to
`test/scripts/setup-worktree-args.test.sh`.

```text
a.1 single-harness sync exits zero
a.1 renders CONCERTINO_HARNESS='claude-code'
a.1 validate reports static resolution
a.1 validate names the static value
a.1 renders CONCERTINO_IMPLEMENTED_HARNESSES='claude-code codex opencode'
a.2 multi-harness sync exits zero
a.2 renders CONCERTINO_HARNESS=''
a.2 validate reports runtime-detected resolution
b.1 CLAUDECODE set -> claude-code
b.2 CODEX_SANDBOX set -> codex
b.3 CODEX_SANDBOX_NETWORK_DISABLED set -> codex
b.4 both signals set -> claude-code wins
b.5 OPENCODE set -> opencode
b.6 CLAUDECODE wins over OPENCODE
b.7 no OPENCODE signal -> falls back to static default unaffected
b.8 no runtime signal -> falls back to static default
b.9 no signal, no static default -> setup-worktree.sh now FAILs (unknown harness has no modelTiers data)
b.9 no run.start emitted for a run whose harness could not be resolved
b.10 runtime signal overrides a conflicting static default
c.1 READY carries speed=
c.1 READY carries budgets=
c.1 READY carries models=
c.1 run.start carries speed=default
c.1 run.start carries models JSON
c.2 omitted SPEED resolves default
d.1 READY harness=codex (override wins over runtime+static)
d.1 READY harness_source=ticket-override
d.1 run.start records harness=codex
d.1b READY harness=opencode (override wins over runtime+static)
d.1b READY harness_source=ticket-override
d.1b READY models= stays the RUNTIME harness's models (sonnet), not opencode's
d.1b run.start records harness=opencode
d.1b run.start models= (per-role) stays claude-code's (sonnet)
d.2 invalid HARNESS_OVERRIDE exits non-zero
d.2 FAIL names the unsupported harness
d.2 no worktree was created (branch absent)
d.2 no worktree dir was created
d.2 no run.start emitted
d.3 no override -> READY harness=codex (runtime-detected)
d.3 no override -> READY harness_source=runtime-detected
d.4 contradicting override still reports harness=codex for identity
d.4 READY models= stays the RUNTIME harness's models (sonnet)
d.4 READY models= must NOT contain codex's model ids
d.4 run.start harness= (identity) is codex
d.4 run.start models= (per-role) stays claude-code's (sonnet)
d.4 run.start models= must NOT contain codex's model ids
e.1 setup-worktree.sh agrees with derivePorts() for CON-55
e.1 setup-worktree.sh agrees with derivePorts() for HEL-55
e.2 CON-55 and HEL-55 derive different ports
e.3 rerun of CON-55 reuses the same ports
```

## `test/scripts/merge-pr.test.sh` (2)

Permission-check skip for Codex runs (D.6 and D.7 rewritten).

```text
D.6 control: codex inside Claude Code with the grant merges
D.7 a codex run outside Claude Code skips the permission check (and merges)
```

## `test/scripts/opencode-render.test.sh` (25, file removed)

OpenCode rendering.

```text
sync exits zero
renders .opencode/agents/concertino-orchestrator.md
renders .opencode/agents/concertino-executor.md
renders .opencode/agents/concertino-evaluator.md
renders .opencode/agents/concertino-skeptic.md
renders .opencode/agents/concertino-auditor.md
renders .opencode/commands/concertino-deliver.md
renders opencode.json
orchestrator agent has mode: primary
executor agent has mode: subagent
delivery command selects concertino-orchestrator
opencode.json includes a provider.ollama entry
opencode.json's ollama provider is OpenAI-compatible
opencode.json's baseURL carries the /v1 suffix
codex AGENTS.md still renders
claude-code+codex-only sync exits zero
no .opencode/ directory written
no opencode.json written
claude-code files still render
codex files still render
eject --harness=opencode --role=orchestrator prints a rendered agent file
eject --harness=opencode --role=executor prints a rendered agent file
eject --harness=opencode --role=evaluator prints a rendered agent file
eject --harness=opencode --role=skeptic prints a rendered agent file
eject --harness=opencode --role=auditor prints a rendered agent file
```

## `test/scripts/resolve-speed.test.sh` (16)

Harness argument, harness detection and provider models.

```text
a.1 harness
b.1 exits zero
b.1 harness
b.1 evaluator -> standard
b.1 budgets unchanged from top-level default
d.2 no args at all resolves default (harness from empty static default)
e.1 CLAUDECODE set, no $2 -> claude-code
e.2 CODEX_SANDBOX set, no $2 -> codex
e.3 no runtime signal, $2 omitted -> falls back to static .concertino.env default
f.1 explicit $2 used verbatim, even though CLAUDECODE is set
g.2 unknown harness exits non-zero
g.2 unknown harness message names it
i.1 direct route: claude-code executor resolves the provider model
i.1 direct route: provider reported as ollama
i.2 gateway route: claude-code executor is NOT provider-substituted
i.2 gateway route: provider reported as default
```

## `test/scripts/run-gate.test.sh` (20)

Gate calls in the Codex and OpenCode role renders.

```text
.codex/roles/concertino-executor.md calls test
.codex/roles/concertino-executor.md calls test-3
.codex/roles/concertino-executor.md calls test-2
.codex/roles/concertino-executor.md has one call per gate
.codex/roles/concertino-executor.md lists no bare command
.opencode/agents/concertino-executor.md calls test
.opencode/agents/concertino-executor.md calls test-3
.opencode/agents/concertino-executor.md calls test-2
.opencode/agents/concertino-executor.md has one call per gate
.opencode/agents/concertino-executor.md lists no bare command
.codex/roles/concertino-evaluator.md calls test
.codex/roles/concertino-evaluator.md calls test-3
.codex/roles/concertino-evaluator.md calls test-2
.codex/roles/concertino-evaluator.md has one call per gate
.codex/roles/concertino-evaluator.md lists no bare command
.opencode/agents/concertino-evaluator.md calls test
.opencode/agents/concertino-evaluator.md calls test-3
.opencode/agents/concertino-evaluator.md calls test-2
.opencode/agents/concertino-evaluator.md has one call per gate
.opencode/agents/concertino-evaluator.md lists no bare command
```

## `test/scripts/watch-smoke.test.sh` (3)

`h` harness key under a launchCommand override.

```text
exits 0 after N + select + L + esc + esc + q
the launch plan opened
'h harness' is not advertised when a launchCommand override pins the real command
```

## `test/settings.test.js` (1)

Nested provider model field (case rewritten).

```text
a nested provider model is editable like any other string
```

## `test/ticket-command.test.js` (3)

Ticket command absence and inline filing rules for other harnesses, the render-nowhere warning.

```text
sync writes no Codex or OpenCode copy, and nothing without claude-code
validate accepts a ticket binding and warns when nothing renders it
the Claude Code orchestrator points to the definition; the others keep the rules and placement
```

## `test/tickets-local.test.js` (3)

Local single-ticket fetch used only by `validate --ticket`.

```text
fetchOneTicket reads the one file directly and returns linear.js's fetchOneTicket shape
fetchOneTicket rejects with a named-file message when the ticket file is missing
fetchOneTicket rejects, not throws synchronously, on a malformed file
```

## `test/validate.test.js` (10)

`providers.ollama.gateway` and the `validate --ticket` harness check.

```text
providers.ollama.harnesses includes claude-code with no gateway at all — validate passes (CON-75 direct route)
providers.ollama.gateway configured but incomplete (no baseUrl) — validate fails and names providers.ollama.gateway.baseUrl
providers.ollama.harnesses includes claude-code WITH a configured gateway — validate passes
omitting --ticket is a complete no-op — no "ticket harness" line at all
--ticket against a genuinely unsupported ticketProvider (github) prints an informational note, never crashes
--ticket against a linear provider with no LINEAR_API_KEY fails clearly, before any network call
--ticket against a local provider with no harness override reports no-override
--ticket against a local provider with a valid harness override reports it
--ticket against a local provider with a missing ticket file fails clearly
--ticket against the deprecated manual alias is live-checked exactly as local is
```

## `test/watch.test.js` (4)

Harness argument to the model preview.

```text
canonicalHarness maps the CLI-binary label to the canonical harness id
canonicalHarness passes codex and claude-code through unchanged
resolveModelsForPlan invokes resolve-speed.sh with the given speed/harness and parses its stdout
resolveModelsForPlan is called with the CANONICAL harness id, never the CLI-binary label, when fed through canonicalHarness first
```

## `test/yield-guard-render.test.js` (1)

Codex and OpenCode exclusion.

```text
Codex and OpenCode get nothing
```

## Same case, a line number or count in the name changed (17)

Nothing was removed here. Each base name below has a head name that differs only in the number.

`test/scripts/escalation-kill-window.test.sh` (13): the source line number `1540` is `1539` at the head.

```text
int at line 1540: tally
int at line 1540: every log line is complete JSON
big at line 1540: tally
big at line 1540: every log line is complete JSON
sub at line 1540: tally
sub at line 1540: every log line is complete JSON
leftover answer, kill at line 1540: the signal was sent
leftover answer, kill at line 1540: raised once, timed out once, never answered
leftover answer, kill at line 1540: its content was not printed
leftover answer, kill at line 1540: recorded as discarded, not left behind
an earlier closed oversized question, kill at line 1540: the signal was sent
an earlier closed oversized question, kill at line 1540: both questions end in a timeout
an earlier closed oversized question, kill at line 1540: exit 1
```

`test/scripts/assert-helpers.test.sh` (1): 44 helpers at the base, 35 at the head.

```text
discovered 44 file-form assertion helpers
```

`test/scripts/rendered-copy.test.sh` (1): 116 files at the base, 97 at the head.

```text
1.2 sync created 116 files (sanity: a real render)
```

`test/scripts/selftest.test.sh` (1): 108 files and 17 prompt files at the base, 97 and 7 at the head.

```text
helio example renders: rendered 108 files, 17 prompt files and 26 var uses checked
```

`test/scripts/tmp-leak-guard.test.sh` (1): 249 files at the base, 247 at the head.

```text
no file under test/ (249 files) makes a folder around TMPDIR
```

## New test files at the head

- `test/removed-config.test.js`: the refusal of removed config values.
- `test/removed-launch.test.js`: the refusal of removed launch commands (D5a).
- `test/scripts/setup-worktree-args.test.sh`: the new `setup-worktree.sh` argument list and the old 4th argument.

## Helpers

- `test/scripts/lib/selftest-assert.js`: the Codex file, AGENTS.md and `.codex/hooks.json` expectations of the helio
  self-test are gone.
