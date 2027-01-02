## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed `6b921362...02c1ce51`. Gate `test` (`npm test`): REUSED stored pass (`gate.reused`, key `v1:352aabb2...`);
the log `gate-logs/test-1798799798959-2376125.log` ends `228 of 228 files passed, 0 failed, 0 not run`, `exit status: 0`.
The design gate's extra round (CON-343-1798795158899-e5bed1, `extend-design-gate`) was a **driver ruling**, not the
owner's (`concertino verify` exit 10). It granted a round only.

Probes ran in a `mktemp -d` folder with the helpers of `test/next-plan.test.js` and the real scripts.

### Carried plan fixes (CON-370)

- F1: yes. `premise.md` step 1 holds the instruction, task 4.1 is done, and its test in `test/next-plan.test.js` passed.
- F2: yes. "The loop" holds both commands, task 4.2 is done, and its test in `test/next-plan.test.js` passed.

### Phase 1: Spec Review — FAIL

Issues:
- "Setup, premise checking, the design review loop and design tickets run through `next`" is not met for projects
  with a non-default change folder or spec provider `none` (CR 1, CR 2).
- "Stopping during setup or planning ... continues correctly": a recorded `halt` is lost after a step record (CR 3).
- "Prompt sections deleted": the rule for the run's speed did not survive (CR 4).
- "200 words or fewer": met (62 to 181 words by `wc -w`). "Must not change what a plan contains": met.
- "Five helio tickets": cannot be met before the merge, as the ticket says.
- `design.md` decision 4 does not state the `workflow-state.md` condition of "No plan" (record, below).
- Tasks are all marked done. No scope creep. `CONSTRAINTS` is empty.

The executor's points:
- (a) Confirmed, and it is a regression (CR 2). "As in building" does not excuse it: the deleted prompt delivered these.
- (b) Not a finding. `WORKTREE_PATH`, `CHANGE_NAME`, `TICKET_ID`, `BRANCH` are still listed; `CHANGE_DIR` is extra.
- (c) Not a finding. The question is raised for the form with a fixed option set.
- (d) Code is reasonable; `design.md` is behind it (record).
- (e) Not a finding; see suggestions.

### Phase 2: Code Review — FAIL

Issues: CR 1 to CR 4. No secrets, injection or dead-code problem found. Values put into commands are shape-checked.
No skipped commit hook is disclosed.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests

1. [behaviour] **`next` never reads the project's config.** `lib/next/facts.js:57` calls `loadConfig(file)`, but
   `lib/config.js:224` is `loadConfig(args, out)`. It throws `ERR_INVALID_ARG_TYPE` on every call (run directly on this
   repo's config), and `configOf` swallows it and returns `{}`. So `changeFolder` (`facts.js:104`) always looks in
   `openspec/changes`. How it fails: with `specProvider.changeDir: "spec/changes/<CHANGE_NAME>"` (the `--spec none`
   default), a complete plan plus its `step-plan` record still answers `write plan` ("there is no recorded plan"), and
   three records end in `raise retry-step, halt`. The run cannot reach the design review. Fix: call
   `loadConfig({ config: file }, root)`, and add a test with a non-default `changeDir` that reaches the design review.
   The same broken call in `baseRef` predates this change (a non-`main` `baseBranch` is ignored); the fix mends both,
   so test that too.

2. [behaviour] **Planning is stuck after a refusal when the plan is outside `openspec/`.** `lib/next/planning.js:14`
   fixes `ROOT = 'openspec'`, and `facts.js:22` and `:253-256` use the same literal. Probe (plan in `spec/changes/x`,
   with `ticket.md` placed under `openspec/` to get past CR 1): design `REFUTE`, edit `design.md`, record
   `step-revise`; `done` says "changed planning documents" is missing and `next` says `write revise` again; after 3 it
   raises, and `retry-step` only loops. `fix-tasks` uses the same check, and `record-list` would see the plan files as
   "outside". Only `halt` ends it. The deleted prompt delivered such projects. Fix: derive the planning root from the
   configured `specProvider.changeDir`/`changeRoot` (`lib/config.js` already derives `changeRoot`) for
   `planningChanges` and the `outside` check, add a test for `revise` and `record-list` with such a root, and remove
   "Non-openspec spec providers, as in building" from `design.md` "Not covered".

3. [behaviour] **A step record throws away the owner's answer given during that step.** `lib/next/plan.js:57-65`
   reads `chosen` and `extend` (`:213`) only from questions raised after the latest step record (`marks`, `:143`).
   `revise.md` step 3 raises a question and step 4 records; `plan.md` step 7 raises and step 8 records. Probe, answer
   then record:
   - `halt` on the revise question: before the record `finished`, after it `spawn skeptic design`.
   - `extend-design-gate`: before `run design` (the grant), after it `spawn skeptic design`, and no grant is made.
   - `halt` on the plan step's question: before `finished`, after it `spawn skeptic design`.

   So an owner's halt is ignored and the run goes on, also for a fresh orchestrator. Fix: honour `halt`,
   `extend-design-gate` and `proceed-to-execution` from questions answered during the write step, that is, do not let
   the `step-<name>` record of that step hide them (for a gate option, the latest design verdict is the natural mark).
   Keep `retry-step`/`retry-review` bounded by the latest record. Add tests that raise, answer, record, then ask `next`.

4. [behaviour] **Nothing says where the premise record's `Speed:` comes from.** The deleted Setup step 4 passed
   "`SPEED` (or `default` if unset)" to `setup-worktree.sh`. Now `next` takes the third argument from the record, and
   `lib/next/procedures/premise.md:16` says only `fast | default | slow`; no prompt text ties it to the `SPEED` input
   (`git grep -i speed` over the procedures finds no source). How it fails: a `slow` run whose record says `default`
   silently loses the second final review and the clean-worktree gate. Unproven: how often a model would guess wrong;
   an instruction plus a test settles it. Fix: add "Speed: the `SPEED` input, else `default`" beside the agent-merge
   sentence (stay within 200 words) and assert it in the procedure test.

5. [record] `openspec/changes/next-drives-setup-planning/design.md` decision 4, "No plan": add "or the change folder
   holds no `workflow-state.md`" (`lib/next/plan.js:189`, `facts.js`).

### Non-blocking Suggestions

- `core/roles/orchestrator.md`, "Workflow State": it still says "resume from the recorded phase" and "In building and
  review the run's log ... ask `concertino next`". Say setup and planning too.
- `BRANCH_PR_NOTE` is noted while the branch is derived (premise step) but written with `workflow-state.md` (plan
  step). The premise record does not carry it, so a fresh orchestrator must derive it again.
- `lib/next/replay.js`: the new inferences (setup check passed, design list applied, design limit 2) are not in
  `INFERENCES`, so `docs/next-replay.md` "What old logs cannot show" is incomplete at its next generation.
- `lib/ui/ticket-text.js:55` still says "orchestrator.md Phase 1".
- `CHANGE_DIR` "whose last part is `CHANGE_NAME`" is wrong for an archived folder (date prefix); say to pass the
  recorded `CHANGE_NAME`.
