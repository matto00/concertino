## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` returned `READY ambient=/home/matt/Development/concertino branch=task/run-fixture-ledger-teardown/CON-157`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `skeptic-design-1.md`. HEAD is `d34927e`; only the change dir is untracked (`git status --short`), so no source edits exist yet.
- `openspec validate run-fixture-ledger --strict`: "Change 'run-fixture-ledger' is valid", rc=0.
- Read `core/scripts/cleanup.sh`: the CON-171 guard precedes every worktree and branch step, `fail()` gives a retryable refusal, so the planned insertion point works.
- Read `lib/ui/retention.js` `prune`: it removes the whole run directory, which is what decision 10 and task 3.4 now address.
- Read `core/scripts/emit-event.sh` 488-498 (ticket upper-casing) and `renderEnv`/`envValue` in `lib/cli/render.js` (values are single-quoted, so project commands can be written to the env file).
- No tests run (design gate). Load 0.43-0.62, available memory 49 GB.

### Round 1 change requests
1. Live claim / reuse after teardown: resolved. Decisions 2, 3 and 6 add `removed` and `released`, define a live claim, cover two live claims, and the tests and spec cover reuse.
2. `devData` resolution and `probe` with an empty ledger: resolved. Decisions 4, 6 and 8, two spec scenarios and two tests.
3. `delete` exit status: resolved. Decision 5, the spec requirement and the FK-ordering test agree.
4. Retention dropping unremoved claims: resolved. Decision 10, task 3.4, spec sentence.
The round 1 non-blocking notes (ticket shape check, basename fallback message, orchestrator-death limit, halted-run report) are also taken in.

### Scope judgment
The verdict does **not** rest on the scope split. Ledger here, per-run database isolation with CON-124 and consuming-repo residue out of scope is sound: the ticket lists three mechanisms and picks none, and no acceptance criterion requires cleaning existing residue. All four ACs have a task. The limit to state in the PR: AC1 holds only for rows that were recorded or that a project-supplied `probe` returns. AC4 verified on real temporary linked worktrees with a fixture datastore matches the launching session's scope.

### Verdict: CONFIRM

The design is sound enough to implement. No requirements contradiction and no permission, settings or guard change is planned.

### Non-blocking notes
Items 1 to 3 are each one sentence in the design and should be settled during implementation, with a test.

1. **Upper-case `TICKET`** as `emit-event.sh` does (line 498), not only shape-check it (decision 2). Otherwise a lowercase basename passed by `cleanup.sh`'s fallback reads a different, empty ledger and reports `none`, a silent pass. It would also make one ticket look like two to the other-run guard.
2. **`release` versus `probe`** (decisions 3 and 6). Read literally, a released id that `probe` still returns is "not claimed by this run", so it counts as `unrecorded` and fails for good, leaving only `--force-teardown`. Count a released id as reported, not `unrecorded`.
3. **"Commands run from the worktree"** (decision 4): the interface takes only `TICKET`, so say how the worktree is found (for example the cwd's git toplevel). The orchestrator's ambient cwd and `cleanup.sh`'s cwd are normally the main checkout.
4. Run `delete`, `exists` and `probe` with stdin from `/dev/null`, so a command cannot consume the loop's list of claimed entries. A hung project command has no timeout and would hang cleanup; consider one or document it.
5. An exempt claim stays live for ever, so retention keeps that run directory for ever. That is defensible (the row still exists), but say so in the docs.
