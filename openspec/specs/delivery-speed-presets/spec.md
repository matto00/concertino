# delivery-speed-presets Specification

## Purpose
Defines the per-invocation `speed` dial (`fast`/`default`/`slow`) that trades verification rigour against turnaround — named `speeds` presets in `concertino.config.json` resolving to a budgets override plus per-role model tiers, always with the final skeptic gate unconditional, and auditable via `run.start`.
## Requirements
### Requirement: A speed is accepted on invocation and defaults to `default`
`/concertino-deliver <TICKET> [fast|slow]` SHALL accept an optional trailing speed token immediately after the ticket id. Only the exact strings `fast` and `slow` are recognized; any other trailing token SHALL be rejected the same way an unrecognized ticket id is rejected today, rather than silently coerced. When no speed token is present, the run SHALL resolve `SPEED` to `default`.

#### Scenario: No speed given
- **WHEN** `/concertino-deliver CON-17` is invoked with no trailing token
- **THEN** the orchestrator resolves `SPEED` to `default`

#### Scenario: fast is given
- **WHEN** `/concertino-deliver CON-17 fast` is invoked
- **THEN** the orchestrator resolves `SPEED` to `fast`

#### Scenario: slow is given
- **WHEN** `/concertino-deliver CON-17 slow` is invoked
- **THEN** the orchestrator resolves `SPEED` to `slow`

#### Scenario: An unrecognized trailing token is rejected
- **WHEN** `/concertino-deliver CON-17 turbo` is invoked
- **THEN** the invocation is rejected rather than silently treated as `default` or as part of the ticket id

### Requirement: Speeds are named presets in project config over budgets and model tiers
`concertino.config.json` SHALL support a `speeds` object naming presets (at minimum `fast`, `default`, `slow`), each resolving to a partial `budgets` override (merged over the project's top-level `budgets` defaults) and a `roleTiers` map (role name → `cheap`/`standard`/`capable`). A project SHALL be able to retune any speed's budgets or tiers by editing config alone, without editing any role-doc prose.

#### Scenario: A speed's budgets override is a partial merge
- **WHEN** `speeds.fast.budgets` sets only `executionCycles` and `skepticDesignRounds`
- **THEN** a `fast` run's resolved `skepticFinalRounds` and `debugAttempts` come from the project's top-level `budgets` defaults, unchanged

#### Scenario: Editing a preset in config changes a run's rigour with no code or prose change
- **WHEN** a project lowers `speeds.slow.budgets.executionCycles` in `concertino.config.json` and re-runs `concertino sync`
- **THEN** the next `slow` run resolves the new, lower value with no change to any `core/roles/*.md` file

#### Scenario: A project with no speeds block behaves exactly as before this change
- **WHEN** a project's `concertino.config.json` has no `speeds` key at all
- **THEN** every run resolves identically to `default` using the project's existing top-level `budgets`, with no behavioral change from before this feature shipped

### Requirement: Model configuration is per role
`concertino.config.json`'s `models` object SHALL be keyed first by `claude-code`, then by role. A `modelTiers` object SHALL map `claude-code` to its `cheap`/`standard`/`capable` model strings. A speed's `roleTiers` entry for a role SHALL resolve to a concrete model by looking up that role's tier in `modelTiers.claude-code`.

#### Scenario: A tier resolves to a model
- **WHEN** `speeds.fast.roleTiers.executor` is `cheap` and `modelTiers.claude-code.cheap` is `haiku`
- **THEN** a `fast` run resolves the executor's model to `haiku`

#### Scenario: A project pins a role's model regardless of speed
- **WHEN** `models.claude-code.skeptic` is explicitly set to `opus`
- **THEN** every speed's skeptic resolves to `opus` on Claude Code, ignoring whatever tier that speed's `roleTiers.skeptic` names

### Requirement: Explicit model overrides beat preset tier resolution
For a given role, an explicit entry in `models.claude-code.<role>` SHALL always be used in preference to the tier resolved from the active speed's `roleTiers` and `modelTiers`.

#### Scenario: Explicit override wins over a fast run's cheap tier
- **WHEN** `speeds.fast.roleTiers.evaluator` is `cheap` and `models.claude-code.evaluator` is explicitly `sonnet`
- **THEN** a `fast` run's evaluator resolves to `sonnet`, not the `cheap` tier's model

### Requirement: The final skeptic gate runs at every speed
No speed preset SHALL be able to skip, weaken to a non-cold spawn, or omit the final skeptic gate. `secondFinalGateSkeptic` and any other speed-specific flag MAY only *add* verification (a second independent final-gate skeptic under `slow`), never remove the baseline cold final gate any speed already requires.

#### Scenario: fast still runs the final skeptic gate
- **WHEN** a `fast`-speed run's evaluator returns `PASS`
- **THEN** the orchestrator spawns the cold final-gate skeptic exactly as it would for `default` or `slow`

#### Scenario: No config can disable the final gate
- **WHEN** a project's `speeds.fast` config is edited in any way
- **THEN** there is no field the schema accepts that removes the final skeptic gate's invocation

### Requirement: Resolved speed and models are auditable after the fact
The orchestrator SHALL emit the resolved `speed` and the resolved per-role `models` on the run's `run.start` telemetry event.

#### Scenario: run.start carries speed and models
- **WHEN** a run starts with `SPEED=fast`
- **THEN** the emitted `run.start` event includes `speed=fast` and the resolved per-role model values

#### Scenario: A run predating this feature has no speed
- **WHEN** a run's `run.start` event has no `speed`/`models` fields
- **THEN** the run is not treated as malformed

### Requirement: Escalation behavior is unchanged at every speed
An exhausted budget (execution cycles, skeptic design rounds, skeptic final rounds, debug attempts) SHALL always reach a human via the existing escalation mechanism, regardless of speed. No speed SHALL cause a run to silently proceed past an exhausted budget.

#### Scenario: fast's lower cycle cap still escalates on exhaustion
- **WHEN** a `fast` run's execution↔evaluation loop reaches its resolved (lower) `executionCycles` bound still at `FAIL`
- **THEN** the orchestrator surfaces the same escalation to a human it would for `default` or `slow` reaching their own (higher) bound, with the evaluator's Critical Path report

#### Scenario: slow's higher cycle cap still escalates on exhaustion
- **WHEN** a `slow` run's execution↔evaluation loop reaches its resolved (higher) `executionCycles` bound still at `FAIL`
- **THEN** the orchestrator surfaces the same escalation to a human, unchanged in shape from `default`

