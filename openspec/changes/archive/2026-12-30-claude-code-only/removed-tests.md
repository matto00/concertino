# Removed and rewritten tests (CON-330)

Every test case present at the base commit (`7df3edb4`, origin/main) and absent now, by file and name.
Shell case names are as written in the source (`$role` and similar are loop variables).
A case listed here may have been renamed or rewritten; the feature line says which.

## `test/agent-guard-render.test.js`

Removed feature: Codex hooks file and OpenCode plugin wiring of the agent guard.

- codex: a fresh hooks file has our Bash handler with the git-root command
- codex: merge keeps foreign hooks, is idempotent, and removal deletes an emptied file
- codex: a malformed hooks file is an error
- opencode: the plugin carries a generated-by header and one default export with both entry points
- opencode V1: tool.execute.before throws the refusal for an env read and passes an ordinary call
- opencode V1: the in-place rule is off, because OpenCode gives the hook no role
- opencode V2: setup registers execute.before with the documented event shape (event.tool, event.input)
- opencode V2: setup awaits ctx.tool.hook
- opencode: a call whose arguments are not the documented shape is logged and goes ahead
- opencode: the plugin spawns node, not process.execPath
- opencode: node absent from PATH is logged and the call goes ahead
- opencode: a missing guard script is logged and the call goes ahead
- sync wires all three harnesses by default, and a second sync changes no bytes
- a plugin file that is not ours is never deleted on disable
- doctor warns when the hook is wired and the script is missing, and says Codex needs trust
- the secrets rule is in every rendered role of every harness, and in the fleet-driver skill
- a hand-written plugin file with no header of ours is not overwritten on enable: left, warned, non-zero exit
- final gate: disabling the guard leaves an empty hooks object alone, in both formats
- policy on with GitHub: the matcher is unchanged, and Codex and OpenCode are unchanged

## `test/archive.test.js`

Removed feature: run-archive harness filter and selector.

- an unset harness filter applies no harness filtering
- a set harness filter narrows to exactly that harness
- filters combine — a run matching the substring but not the harness is excluded
- observedHarnesses: distinct, non-null values in first-seen order
- nextHarness: from "any" (null), cycles to the first observed value
- nextHarness: advances through the observed list
- nextHarness: wraps from the last observed value back to "any" (null)
- nextHarness: no observed harnesses at all stays "any"
- harness focus: Enter cycles the harness filter
- harness focus: space also cycles the harness filter

## `test/await-commit.test.js`

Removed feature: per-harness renders (case renamed).

- every harness renders the Delivery commit wait and its two rules

## `test/cli-report.test.js`

Removed feature: removed `harness:` label check (the single-ticket fetch it used is gone; case renamed).

- 4.4: the report requests completed states and uses fetchTickets, never fetchOneTicket

## `test/cli-shared.test.js`

Removed feature: multi-value `--harness` list parsing (replaced by `harnessFlagError`).

- parseHarnessList: single valid value
- parseHarnessList: valid comma-separated list
- parseHarnessList: whitespace around commas is trimmed
- parseHarnessList: a trailing comma drops the resulting empty entry
- parseHarnessList: repeated commas drop every resulting empty entry
- parseHarnessList: one invalid entry is named in the error, valid set listed
- parseHarnessList: multiple invalid entries are all named together in one error
- parseHarnessList: empty/undefined raw falls back to the given fallback array

## `test/completion.test.js`

Removed feature: `--harness` completion (cases renamed).

- fish completion: eject offers --role (five role names) and --harness
- zsh completion: eject offers --role (five role names) and --harness
- bash completion: pre-existing --harness/--example/--run/completion entries unchanged

## `test/config.test.js`

Removed feature: `providers.ollama`, Ollama model routing, the `harness:` label and `validate --ticket` check, harness-not-configured branches.

- opencode is accepted as a valid harness with no "unknown harnesses" error
- withDefaults leaves the default harnesses list unchanged (opencode not added)
- providers.ollama accepted with no errors attributable to the providers block
- absent providers is a no-op: collectConfigIssues reports nothing for the Providers section
- resolveModel: provider model map used when harness is Ollama-routed and no explicit override
- resolveModel: explicit models.<harness>.<role> override wins over the provider model map
- resolveModel: claude-code is NOT routed through the provider model map on the gateway route
- resolveModel: claude-code IS routed through the provider model map on the direct route (CON-75, no gateway configured)
- resolveModel: a fourth/unknown harness falls back to FALLBACK_MODEL['claude-code'], never a bare ternary default
- isOllamaRouted: true only when harness is in providers.ollama.harnesses and no explicit override
- isOllamaRouted: claude-code IS routed on the direct route (no gateway configured)
- isOllamaRouted: claude-code is excluded on the gateway route
- isOllamaRouted: claude-code with an explicit override is excluded on either route
- isOllamaRouted: non-claude-code harnesses are unaffected by the gateway key
- validation: a real Ollama model id for claude-code on the direct route is not warned as an unrecognized alias
- validation: a genuinely bad claude-code model still warns on the gateway route (baseline unchanged)
- validation passes on the direct route: claude-code + baseUrl + no gateway (CON-75)
- validation fails when providers.ollama.gateway is configured but incomplete (no baseUrl)
- validation passes with a complete gateway configured (unchanged)
- providers.ollama.harnesses naming a harness this project has not configured is rejected
- providers.ollama.baseUrl must be a non-empty string when providers.ollama is present
- VALID_HARNESSES is the exact implemented-adapter set, in order
- parseHarnessOverrideLabels: no matching label -> null
- parseHarnessOverrideLabels: one matching label -> its value
- parseHarnessOverrideLabels: more than one matching label -> every value (caller decides ambiguous)
- classifyHarnessOverride: no label -> no-override
- classifyHarnessOverride: implemented value -> valid
- classifyHarnessOverride: opencode (CON-63) is an implemented value -> valid
- classifyHarnessOverride: unimplemented value -> invalid
- classifyHarnessOverride: two harness: labels -> ambiguous
- ticketHarnessCheck omitted -> no ticket-harness line, no new errors (tasks.md 4.5 no-op)
- ticketHarnessCheck kind=no-override -> informational, no error
- ticketHarnessCheck kind=valid -> informational, names ticket + value, no error
- ticketHarnessCheck kind=invalid -> validation error naming ticket + value
- ticketHarnessCheck kind=ambiguous -> validation error naming every value
- ticketHarnessCheck kind=unsupported-provider -> informational, no error
- Agent-merge section: claude-code absent from harnesses -> section entirely silent
- checkAgentMergePermission returns null (not applicable) when claude-code is not configured
- checkCostTrackingHook returns null (not applicable) when claude-code is not configured
- Cost tracking section: claude-code absent from harnesses -> section entirely silent

## `test/controllers-archive.test.js`

Removed feature: run-archive harness selector.

- cycle-archive-harness advances through the observed values and wraps to "any"
- cycle-archive-harness recomputes the observed set fresh each time (not fixed at open time)

## `test/controllers-fleet.test.js`

Removed feature: address-failure refusal for non-Claude runs.

- address-failure on a claude-code run spawns via submitTicket with the address-failure command
- address-failure on a non-claude-code run shows an inline notice instead of spawning
- confirm-bulk-address: a non-claude-code ticket in the batch is reported ok:false with that reason

## `test/controllers-launchpad.test.js`

Removed feature: harness and provider choice in the launch plan and presets.

- apply-preset sets every reachable dimension at once
- apply-preset converts claude-code (canonical) to the claude CLI label before matching plan.harnesses
- an unreachable harness is left unchanged; every other reachable dimension still applies
- provider is left unchanged when providers.ollama is not configured for the project
- provider is left unchanged under a dashboard.launchCommand override (perRowEditable is false)
- cycle-harness still cycles harness and rebuilds the command/models preview
- cycle-harness still drops an explicit "default" provider the new harness cannot route to
- cycle-provider still cycles through providerChoices and rebuilds the command

## `test/controllers-presets.test.js`

Removed feature: harness and provider fields of presets.

- open-presets computes providerConfigured from ctx.config
- a fresh preset defaults harness to null when the project has no configured harnesses
- h cycles the selected row's harness through null + configured harnesses (canonical), wrapping
- h falls back to [null, claude-code] when the project configures no harnesses
- p cycles the provider only when providers.ollama is configured, and is a no-op otherwise

## `test/diff-coverage.test.js`

Removed feature: `diff` coverage of Codex files and AGENTS.md.

- a local edit to a codex role file is reported as changed
- a drifted CONCERTINO-managed region in AGENTS.md is reported as changed, hand-authored content untouched
- a local edit to .codex/prompts/concertino-deliver.md is reported as changed

## `test/discovery.test.js`

Removed feature: configured-harness binary mapping (case renamed).

- configuredBinaries maps a configured harness through cliLabel and always includes the extras

## `test/drilldown.test.js`

Removed feature: harness shown in the run drill-down (cases rewritten).

- renders the header: ticket, change name, branch, worktree, ports, harness/model
- a non-Claude-Code run with no cost data names the harness explicitly
- a Claude Code run with no cost data shows a generic notice, distinct from the harness-named one
- at 84 cols, the harness/model on run started is no longer truncated away

## `test/eject.test.js`

Removed feature: multi-harness `eject` (remaining cases rewritten).

- eject --harness=claude-code,opencode renders two headered sections in list order
- eject --role=skeptic --harness=codex,claude-code skips codex, renders only claude-code (headered), exits 0
- eject --role=bogus --harness=claude-code,opencode prints exactly one "unknown role" error, no stdout, exits non-zero
- eject --role=bogus --harness=codex produces the same single "unknown role" shape as the multi-harness case
- eject --role=skeptic --harness=codex (single, unsupported) exits non-zero with no stdout
- eject --harness=bogus rejects with the bad value and valid set named, exits non-zero, prints no rendered output
- sync --harness=bogus rejects, exits non-zero, and writes no rendered files
- diff --harness=bogus rejects, exits non-zero, and names the bad value plus the valid set

## `test/emit.test.js`

Removed feature: Codex and OpenCode emitters, manifest carry-over for partial harness syncs, sync without claude-code.

- emitCodex writes no equivalent address-failure prompt file
- emitOpencode writes no equivalent address-failure prompt file
- writeRenderManifest carries over earlier entries that still exist on disk
- CON-236 P1: agent-merge on without claude-code writes no settings.json

## `test/fleet.test.js`

Removed feature: per-harness METRICS breakdown.

- metricsFor.harnessBreakdown has one entry for a single-harness fleet
- metricsFor.harnessBreakdown has one entry per distinct harness, each scoped to its own runs
- metricsFor.harnessBreakdown excludes runs with no recorded harness
- metricsFor.harnessBreakdown gives a harness with only in-flight runs an n/a-shaped entry, not a missing one
- metricsColumnLines' multi-row throughput block still leaves "recent escalations" at least 1 row at the documented worst case (contentRows: 14, both breakdown lines present)
- metricsColumnLines' expanded tier renders a "by harness" line when more than one harness is present
- metricsColumnLines' expanded tier renders identically to today for a single harness and no more than one model

## `test/gate-records.test.js`

Removed feature: per-harness renders (case renamed).

- every role that decides on gates gets them, and the spot check, on all harnesses

## `test/harness.test.js`

Removed feature: Codex/OpenCode launch commands, `harness:` and `provider:` labels, provider routing env and flags.

- claude-code and codex take the prompt as a positional argument
- opencode passes the prompt via --prompt, never positionally
- launchTemplate accepts both the canonical id and the CLI label
- canonicalHarness/cliLabel round-trip every implemented harness
- claude-code wins the default whenever it is configured
- a codex-only project defaults to the codex CLI
- an opencode-only project defaults to the opencode CLI
- no/empty harnesses degrades to claude-code
- addressFailureCommand is always the claude-code /concertino-address-failure template
- a single valid, configured harness label resolves
- no harness label resolves to null
- an unimplemented harness label resolves to null (orchestrator hard-stops it, not us)
- an ambiguous pair of harness labels resolves to null
- a valid but unconfigured harness label resolves to null
- an empty configured list means "all implemented" (no filtering)
- a labelled ticket swaps the batch binary for its own harness
- an unlabelled ticket keeps the batch command byte-identical
- invalid/ambiguous/unconfigured labels keep the batch command
- batch agent-merge and speed tokens carry over onto the swapped command
- a "default" speed batch command swaps with no speed token added
- a label matching the batch harness reproduces an equivalent command
- harnessOfCommand maps a command back to its canonical harness
- provider label aliases fold to the two canonical values
- provider label is refused without providers.ollama config
- provider:ollama on claude-code no longer requires a gateway (CON-75 direct route)
- provider:ollama on claude-code still refuses an incomplete gateway (no baseUrl)
- provider:ollama on claude-code refuses when providers.ollama is entirely absent
- provider:default is a no-op (null) on a harness the project does not route
- invalid or ambiguous provider labels resolve to null
- providerSpawnEnv always carries CONCERTINO_PROVIDER
- providerSpawnEnv sets/empties ANTHROPIC_BASE_URL for gateway claude-code
- providerSpawnEnv sets ANTHROPIC_BASE_URL + placeholder ANTHROPIC_AUTH_TOKEN for direct-route claude-code
- providerSpawnEnv empties ANTHROPIC_BASE_URL and sets no token for "default" on the direct route
- providerSpawnEnv omits the placeholder token when providers.ollama.apiKeyEnv names a real credential
- providerSpawnEnv prefers the gateway route's ANTHROPIC_BASE_URL when both baseUrl and gateway are configured
- providerCommandFlags emits codex's supported --oss flags, and only for codex
- providerCommandFlags omits -m when no orchestrator model is configured
- launchSpecForTicket: unlabelled ticket is byte-identical, env null
- launchSpecForTicket: provider:ollama on an opencode batch injects env only
- launchSpecForTicket: provider:ollama on codex injects the --oss flags after the binary
- launchSpecForTicket: harness + provider labels compose against the ACTUAL harness
- launchSpecForTicket: claude-code gateway flip rides env, command untouched
- launchSpecForTicket: custom (unrecognised) commands are never decorated
- providerChoices: null-only without config; validity mirrors the label rules
- launchSpecForChoices decorates provider exactly like the label path
- launchSpecForChoices returns null for an unimplemented harness
- resolveModelsForPlan passes the provider through as CONCERTINO_PROVIDER
- withSessionName is a no-op for harnesses that cannot be named at launch

## `test/launchplan.test.js`

Removed feature: harness and provider rows and keys in the launch plan.

- shows harness and base branch @ commit
- h is not advertised (or bound) with only one harness configured
- h cycles the harness when more than one is configured
- withAgentMergeFlag survives a harness change (re-applied, not dropped)
- s is always advertised and bound, unlike h/m
- a ticket whose harness label differs from the batch harness gets a ⇒ marker
- a ticket whose harness label matches the batch harness renders no marker
- a plan with no ticketHarness map renders exactly as before
- a row override note labels each dimension it overrides
- H/S/P emit their cycle actions only when per-row editing is enabled
- H needs a second harness; P needs a configured provider
- per-row hints are advertised exactly when their keys are live
- the config table says WHY H and P are unavailable, rather than hiding them silently
- the config table advertises H and P once the project enables them
- the provider row names the batch default in operator vocabulary
- lowercase p cycles the batch provider, gated like h is on a second harness
- the header shows the batch provider choice, not just the project default
- a row is not tagged for merely matching the batch provider
- the footer advertises p only alongside the per-row keys it belongs with

## `test/linear-tools.test.js`

Removed feature: per-harness renders (case renamed).

- the orchestrator is told to check the tools at the start, on every harness, and how one counts as present

## `test/linear.test.js`

Removed feature: removed `harness:` label check (single-ticket fetch used only by `validate --ticket`).

- fetchOneTicket returns id/identifier/labels for a found ticket
- fetchOneTicket normalises a ticket with no labels to an empty array
- fetchOneTicket rejects when the ticket is not found
- fetchOneTicket requires an id before ever calling the transport
- fetchOneTicket requires LINEAR_API_KEY (explicit or env) before ever calling the transport
- fetchOneTicket falls back to LINEAR_API_KEY from the environment
- fetchOneTicket propagates a GraphQL error the same way fetchTickets does

## `test/next-safe.test.js`

Removed feature: the `harness` field of run.start (case renamed).

- run.start: a hostile speed or harness is a problem

## `test/presets-cache.test.js`

Removed feature: harness/provider validation of stored presets.

- null/undefined harness and provider round-trip unchanged
- an entry with an invalid harness is dropped
- an entry with an invalid provider is dropped

## `test/presets-screen.test.js`

Removed feature: harness and provider columns and keys.

- harnessWord/providerWord render null as an explicit "(none)"
- providerWord uses the operator vocabulary (local/subscription)
- with a preset staged, the footer hints r/d/h/s/m and S/esc
- p (provider) is hinted only when providers.ollama is configured
- r/d/h/s/m only fire when a preset is selected
- p cycles the provider only when providers.ollama is configured

## `test/prompt.test.js`

Removed feature: inlined Codex/OpenCode prompt, provider env at launch.

- CONCERTINO_TICKET is injected alongside a provider-routing env, with neither overwriting the other
- a codex launch is constructed with the full prompt.md content, single-quoted, ending with the bare ticket
- a codex launch preserves the --agent-merge token, appended after the prompt body
- a codex launch preserves a trailing speed token, appended after the prompt body
- a codex launch decorated with provider flags (inserted before {{TICKET}}) still inlines correctly, flags preserved before the quoted body
- an opencode launch is constructed with prompt.md's body (frontmatter stripped), single-quoted, ending with the bare ticket
- Claude Code's launch command is byte-identical to today — unaffected by the codex/opencode inlining
- a non-default codex operator override command passes through submitTicket byte-for-byte unchanged
- an operator override with no {{TICKET}} placeholder at all is also left untouched
- regression: the inlined codex prompt body (backticks, $, quotes) survives an actual sh -c hand-off byte-for-byte

## `test/render-markers.test.js`

Removed feature: OpenCode guard plugin replacement.

- a sync over a plugin the previous version wrote replaces it, and disabling still removes it

## `test/scripts/agent-guard-render.test.sh`

Removed feature: Codex hooks file and OpenCode plugin.

- 4.2 second sync leaves the three files byte-identical
- 5.3 the Codex hooks file is gone
- 5.4 the OpenCode plugin is gone

## `test/scripts/auditor-render.test.sh`

Removed feature: Codex auditor files.

- a.6 AGENTS.md indexes the auditor role file
- a.6b the auditor role body lives in its own file
- a.7 AGENTS.md describes agent-merge as the seventh sequential stage
- a.8 concertino-auditor.toml (optional worker) is written
- d.0 sync exits zero for all three harnesses

## `test/scripts/codex-ollama-render.test.sh` (file removed)

Removed feature: Codex with Ollama (file removed).

- initial sync exits zero
- renders .codex/config.toml
- config.toml does NOT define model_providers (codex ignores it project-local)
- config.toml documents the endpoint for a human reading it
- config.toml points at the supported --oss route
- config.toml uses the BEGIN merge marker
- config.toml uses the END merge marker
- executor .toml gets model_provider = "ollama"
- re-sync exits zero
- re-sync preserves the hand-authored comment
- re-sync preserves the hand-authored section
- re-sync preserves the hand-authored value
- re-sync still has the managed block
- hand-authored content is not duplicated across re-syncs
- codex-only, no providers: sync exits zero
- no .codex/config.toml when codex is not Ollama-routed
- executor .toml has no model_provider line when not opted in

## `test/scripts/codex-role-render.test.sh` (file removed)

Removed feature: Codex role rendering (file removed).

- sync exits zero
- $role body is its own file
- AGENTS.md indexes $role by path
- AGENTS.md does not inline role bodies
- AGENTS.md does not inline the auditor body
- AGENTS.md keeps the Iron Laws (they bind every role)
- AGENTS.md tells the model to read a role when entering its phase
- the prompt points step 1 at the orchestrator file
- the prompt points step 3 at the executor file
- AGENTS.md stays small ($CH chars, was ~96000 inlined)
- re-sync leaves AGENTS.md byte-identical

## `test/scripts/doctor-ollama-models.test.sh` (file removed)

Removed feature: `doctor` Ollama and gateway checks (file removed).

- warns about an unpulled model, naming the role
- warns about an unpulled model, naming the model id
- names it as not pulled locally
- warns about a model missing tools, naming the role
- warns about a model missing tools, naming the model id
- names tools as the missing capability
- warns about a model missing thinking, naming the role
- warns about a model missing thinking, naming the model id
- names thinking as the missing capability
- names Codex as the requirement
- the fully-capable auditor model is not warned about
- no thinking warning when codex is not Ollama-routed
- reports the base reachability warning
- skips the per-model capability warning when unreachable
- skips the per-model pulled warning when unreachable
- doctor still runs its other sections when Ollama is unreachable
- no pulled warning for a fully-capable config
- no tools warning for a fully-capable config
- no thinking warning for a fully-capable config
- reports the direct route for claude-code
- direct route value is "direct"
- does not report a gateway route
- reports the gateway route for claude-code
- gateway route value is "gateway"

## `test/scripts/follow-up-policy-render.test.sh`

Removed feature: Codex/OpenCode renders.

- 7.$provider$HDIR the standalone step was found
- 7.$provider$HDIR files with gh issue create
- 7.$provider$HDIR one --label per label
- 7.$provider$HDIR reads back with the issue number quoted
- 7.$provider$HDIR links the origin issue by its number
- 7.$provider$HDIR keeps the origin lines
- 7.$provider$HDIR keeps the ticket.filed step
- 7.$provider$HDIR ticket.filed records the issue as #<number>
- 7.$provider$HDIR the body goes in a file
- 7.$provider$HDIR the title is single-quoted
- 7.$provider$HDIR says how to write a single quote in the title
- 7.$provider$HDIR no body on the command line
- 7.$provider$HDIR a label name with a comma needs CSV quotes
- 7.$provider$HDIR the create command has no backtick inside its quotes
- 7.$provider$HDIR the standalone step has no $WORD
- 7.$provider$HDIR files with CreateIssue
- 7.$provider$HDIR no gh issue create
- 2.$provider orchestrator: the dispatch block comes before the harness override check
- 2.$provider codex role carries it too
- 2.$provider opencode agent carries it too
- 3.1 sync --harness=codex still writes the policy file

## `test/scripts/harness-identity.test.sh` (file removed)

Removed feature: harness detection, `CONCERTINO_HARNESS`, per-ticket override (file removed; the speed, READY and port cases c.* and e.* moved to `test/scripts/setup-worktree-args.test.sh`).

- a.1 single-harness sync exits zero
- a.1 renders CONCERTINO_HARNESS='claude-code'
- a.1 validate reports static resolution
- a.1 validate names the static value
- a.1 renders CONCERTINO_IMPLEMENTED_HARNESSES='claude-code codex opencode'
- a.2 multi-harness sync exits zero
- a.2 renders CONCERTINO_HARNESS=''
- a.2 validate reports runtime-detected resolution
- b.1 CLAUDECODE set -> claude-code
- b.2 CODEX_SANDBOX set -> codex
- b.3 CODEX_SANDBOX_NETWORK_DISABLED set -> codex
- b.4 both signals set -> claude-code wins
- b.5 OPENCODE set -> opencode
- b.6 CLAUDECODE wins over OPENCODE
- b.7 no OPENCODE signal -> falls back to static default unaffected
- b.8 no runtime signal -> falls back to static default
- b.9 no signal, no static default -> setup-worktree.sh now FAILs (unknown harness has no modelTiers data)
- b.9 no run.start emitted for a run whose harness could not be resolved
- b.10 runtime signal overrides a conflicting static default
- c.1 READY carries speed=
- c.1 READY carries budgets=
- c.1 READY carries models=
- c.1 run.start carries speed=default
- c.1 run.start carries models JSON
- c.2 omitted SPEED resolves default
- d.1 READY harness=codex (override wins over runtime+static)
- d.1 READY harness_source=ticket-override
- d.1 run.start records harness=codex
- d.1b READY harness=opencode (override wins over runtime+static)
- d.1b READY harness_source=ticket-override
- d.1b READY models= stays the RUNTIME harness's models (sonnet), not opencode's
- d.1b run.start records harness=opencode
- d.1b run.start models= (per-role) stays claude-code's (sonnet)
- d.2 invalid HARNESS_OVERRIDE exits non-zero
- d.2 FAIL names the unsupported harness
- d.2 no worktree was created (branch absent)
- d.2 no worktree dir was created
- d.2 no run.start emitted
- d.3 no override -> READY harness=codex (runtime-detected)
- d.3 no override -> READY harness_source=runtime-detected
- d.4 contradicting override still reports harness=codex for identity
- d.4 READY models= stays the RUNTIME harness's models (sonnet)
- d.4 READY models= must NOT contain codex's model ids
- d.4 run.start harness= (identity) is codex
- d.4 run.start models= (per-role) stays claude-code's (sonnet)
- d.4 run.start models= must NOT contain codex's model ids
- e.1 setup-worktree.sh agrees with derivePorts() for CON-55
- e.1 setup-worktree.sh agrees with derivePorts() for HEL-55
- e.2 CON-55 and HEL-55 derive different ports
- e.3 rerun of CON-55 reuses the same ports

## `test/scripts/merge-pr.test.sh`

Removed feature: permission-check skip for Codex runs (D.6 and D.7 rewritten).

- D.6 control: codex inside Claude Code with the grant merges
- D.7 a codex run outside Claude Code skips the permission check (and merges)

## `test/scripts/opencode-render.test.sh` (file removed)

Removed feature: OpenCode rendering (file removed).

- sync exits zero
- renders .opencode/agents/concertino-$role.md
- renders .opencode/commands/concertino-deliver.md
- renders opencode.json
- orchestrator agent has mode: primary
- executor agent has mode: subagent
- delivery command selects concertino-orchestrator
- opencode.json includes a provider.ollama entry
- opencode.json's ollama provider is OpenAI-compatible
- opencode.json's baseURL carries the /v1 suffix
- codex AGENTS.md still renders
- claude-code+codex-only sync exits zero
- no .opencode/ directory written
- no opencode.json written
- claude-code files still render
- codex files still render
- eject --harness=opencode --role=$role prints a rendered agent file

## `test/scripts/resolve-speed.test.sh`

Removed feature: harness argument, harness detection and provider models.

- a.1 harness
- b.1 exits zero
- b.1 harness
- b.1 evaluator -> standard
- b.1 budgets unchanged from top-level default
- d.2 no args at all resolves default (harness from empty static default)
- e.1 CLAUDECODE set, no $2 -> claude-code
- e.2 CODEX_SANDBOX set, no $2 -> codex
- e.3 no runtime signal, $2 omitted -> falls back to static .concertino.env default
- f.1 explicit $2 used verbatim, even though CLAUDECODE is set
- g.2 unknown harness exits non-zero
- g.2 unknown harness message names it
- i.1 direct route: claude-code executor resolves the provider model
- i.1 direct route: provider reported as ollama
- i.2 gateway route: claude-code executor is NOT provider-substituted
- i.2 gateway route: provider reported as default

## `test/scripts/watch-smoke.test.sh`

Removed feature: `h` harness key under a launchCommand override.

- exits 0 after N + select + L + esc + esc + q
- the launch plan opened
- 'h harness' is not advertised when a launchCommand override pins the real command

## `test/settings.test.js`

Removed feature: nested provider model field (case rewritten).

- a nested provider model is editable like any other string

## `test/ticket-command.test.js`

Removed feature: ticket command absence and inline filing rules for other harnesses, the render-nowhere warning (remaining cases renamed).

- sync writes no Codex or OpenCode copy, and nothing without claude-code
- validate accepts a ticket binding and warns when nothing renders it
- the Claude Code orchestrator points to the definition; the others keep the rules and placement

## `test/tickets-local.test.js`

Removed feature: removed `harness:` label check (local single-ticket fetch used only by `validate --ticket`).

- fetchOneTicket reads the one file directly and returns linear.js's fetchOneTicket shape
- fetchOneTicket rejects with a named-file message when the ticket file is missing
- fetchOneTicket rejects, not throws synchronously, on a malformed file

## `test/validate.test.js`

Removed feature: `providers.ollama.gateway` and `validate --ticket` harness check.

- providers.ollama.harnesses includes claude-code with no gateway at all — validate passes (CON-75 direct route)
- providers.ollama.gateway configured but incomplete (no baseUrl) — validate fails and names providers.ollama.gateway.baseUrl
- providers.ollama.harnesses includes claude-code WITH a configured gateway — validate passes
- omitting --ticket is a complete no-op — no "ticket harness" line at all
- --ticket against a genuinely unsupported ticketProvider (github) prints an informational note, never crashes
- --ticket against a linear provider with no LINEAR_API_KEY fails clearly, before any network call
- --ticket against a local provider with no harness override reports no-override
- --ticket against a local provider with a valid harness override reports it
- --ticket against a local provider with a missing ticket file fails clearly
- --ticket against the deprecated manual alias is live-checked exactly as local is

## `test/watch.test.js`

Removed feature: harness argument to the model preview.

- canonicalHarness maps the CLI-binary label to the canonical harness id
- canonicalHarness passes codex and claude-code through unchanged
- resolveModelsForPlan invokes resolve-speed.sh with the given speed/harness and parses its stdout
- resolveModelsForPlan is called with the CANONICAL harness id, never the CLI-binary label, when fed through canonicalHarness first

## `test/yield-guard-render.test.js`

Removed feature: Codex/OpenCode exclusion.

- Codex and OpenCode get nothing

## Helpers

- `test/scripts/lib/selftest-assert.js`: the Codex file, AGENTS.md and `.codex/hooks.json` expectations of the helio self-test.
- `test/scripts/assert-helpers.test.sh`: its `harness_of` helper cases now exercise `run_field` in `setup-worktree-args.test.sh`.

## Added

- `test/removed-config.test.js`: the refusal of removed config values.
- `test/removed-launch.test.js`: the refusal of removed launch commands (D5a).
- `test/scripts/setup-worktree-args.test.sh`: the new `setup-worktree.sh` argument list and the old 4th argument.
