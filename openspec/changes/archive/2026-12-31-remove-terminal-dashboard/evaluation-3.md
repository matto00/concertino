## Evaluation Report — EVAL_CYCLES=1 (evaluation-3.md)

Reviewed head `e6c82391dd369dd52b6a21705584d5bc30a13796` against base `05b675401e49ddabe07ea35500fd0f506551cdf9`.

### Round 2 change requests — all done

1. The `teamKey` description names `concertino report`.
2. `core/roles/orchestrator.md` and `core/roles/auditor.md` no longer name the drill-down.
3. `reachability.md` lists the eleven removed `emit-event.sh` functions. I compared the function definitions at the
   base and the head (the same eleven) and searched for the names: only the old-script fixture holds them.

The two non-blocking comments were fixed too, and the rendered copies follow.

### Phase 1: Spec Review — FAIL

A wider search found further text on removed things that I missed in round 2. It is not new in this commit (change
requests 1 to 3 below). Design D12 says these texts stop describing the removed things, and task 5.1 is ticked.

`reachability.md` now records the helio check. My own read-only runs against helio last round (`validate`,
`prune --dry-run`, `fleet`, `report rounds`) agree with it.

### Phase 2: Code Review — PASS

- Gate `npm test`: `run-gate.sh` answered `REUSED` for this commit. The stored log ends `159 of 159 files passed, 0
  failed, 0 not run` and `exit status: 0`: `.concertino/runs/CON-345/gate-logs/test-1798742061207-631076.log`.
- `claude plugin test`: 284 pass, 0 fail.
- The commit changes only text, two script comments with their rendered copies, and the change's own documents.

### Phase 3: UI Review — N/A

No UI review is configured.

### Overall: FAIL

### Change Requests

1. [contract] "The launch plan" and "the `n` prompt" were the dashboard's ways to start a run, and both are removed.
   A reader is told of two entry points that do not exist. Name only the slash command in each:
   - `config/concertino.schema.json:198`: "Per-run override (--agent-merge/--no-agent-merge, the n prompt, the launch
     plan)" becomes "Per-run override (--agent-merge/--no-agent-merge on the slash command)".
   - `core/roles/orchestrator.md:26-27`: drop ", the `n` prompt, or the launch plan".
   - `core/roles/orchestrator.md:31-33`: "(the slash command, the `n` prompt, or the launch plan — same ...)" becomes
     "(the slash command — same ...)".
   - `docs/config-reference.md:648-649`: drop the `n` prompt and the launch plan there too.
2. [contract] `core/scripts/resolve-speed.sh:40`: "the launch plan screen treats it as "models unknown" (rendered, not
   fatal)". Delete that clause, and re-render `scripts/concertino/resolve-speed.sh`.
3. [contract] Binding specs still point at removed things:
   - `openspec/specs/token-metrics/spec.md:4`: "the report and METRICS views". The METRICS panel is removed; say "the
     report".
   - `openspec/specs/run-cost-telemetry/spec.md:72`: "(see `fleet-metrics-spend`'s coverage requirement)". That spec is
     deleted by this change. Drop the parenthesis.

To check these are all gone, this search should then find nothing:
`git grep -nE 'launch plan|the .?n.? prompt|METRICS|fleet-metrics' -- core config docs/config-reference.md openspec/specs scripts/concertino`

### Non-blocking Suggestions

- none
