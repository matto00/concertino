## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed head: f23d0f4b5eab2e1a57249859d85509f08981090e

### What I verified (with evidence)

- `ticket.md` matches the live CON-295 ticket. Every acceptance criterion maps to a decision and a task. Scope item 2 (filing) has a gap, see request 3.
- D4 position. `core/scripts/setup-worktree.sh` checks the render manifest (about lines 310-334) before ports, git writes, hooks and `run.start`, so the refusal fits there. A listed-but-missing policy file already fails the manifest check. Fixtures that copy the script have no policy file, so the call is skipped for them.
- D4 resume claim: false, see request 2 (`orchestrator.md:202-206`, `815-818`).
- D4 address-failure (`orchestrator.md`, "Restore the worktree") and the Phase 4 fold-in both call `setup-worktree.sh`. Correct.
- "No `run.start`, no PR or merge": `lib/gate-verdicts.cjs:71-72` does refuse. But `emit-event.sh` accepts `run.start` from any caller, see request 6.
- D5 hook. `agent-guard.cjs` allows unknown tools today, so the two new rules fit, and exact MCP names joined with `|` suit the matcher. I ran `applyGuardToObject` on a settings object where our handler shares a group: the matcher stayed `Bash|Edit`. See request 4.
- D1 and sync. `writeRenderManifest` drops carried-over paths that no longer exist, so removing the policy file does not break a `--harness` sync. `lib/config.js:22-23` is a real precedent for requiring from `core/scripts/lib/`.
- D3 GitHub lookup: nothing clears `GH_REPO`/`GH_HOST`. `merge-pr.sh:47-48` clears both for this exact reason. See request 1.
- D6. `triage-followup.sh` gives `standalone` for small work below high overlap, as stated. Not building a "filed for a gate failure" check is sound: `ticket.filed` and its `triage` values are written by the same agent. The sentence about the evaluator is an overclaim, see request 6.
- D8 is achievable. `standaloneTicket` already uses the empty-string pattern for an unset label.

### Verdict: REFUTE

The approach is right. These points must be corrected in the artifacts first.

### Change Requests

1. **D3 and spec: the environment can replace the lookup.** D3 says no environment variable supplies labels or skips the lookup. `GH_REPO=other/repo setup-worktree.sh ...` makes `gh issue view <n>` read another repository's issue with the same number, and the answer passes the number check. Require that the script clears `GH_REPO` and `GH_HOST` (as `merge-pr.sh` does), with a test that goes red without it. D3 also tests through `NODE_OPTIONS=--require` and `PATH`, which are the same kind of override. State in D7 that a caller who controls the process environment can fake the lookup, and word D3 and the spec requirement so they do not deny it (for example: the script reads no setting of its own that replaces or skips the lookup).

2. **D4.1: a resume does not call `setup-worktree.sh`.** On startup the orchestrator reads `workflow-state.md` and continues from the recorded phase (`orchestrator.md:202-206`). `orchestrator.md:815-818` tells it not to run setup again. So code covers the first dispatch, address-failure and a recreated worktree, not a `RESUME` re-spawn. Either add a policy-only orchestrator step that runs `dispatch` on a resume, or list resume in D7 as covered only by the driver skill's text. Remove the "all three call this script" claim, and make it agree with the D7 row "A ticket parked after its run started ... None, on purpose".

3. **Scope item 2: the fleet driver's own filing path is not covered.** Section 17 of `skills/concertino-fleet-driver/SKILL.md` tells the driver how to file a follow-up and to apply only `followUpLabel`. D4 and task 3.4 change that skill only for dispatch. Left alone, it tells the driver to file Low follow-ups without the parked label: the guard refuses that on Claude Code with Linear, and nothing stops it elsewhere. Add to D5 and task 3.4: section 17 says to run `labels`, pass what it prints, set no parent, then run `check`, when the policy is set. Its "scope addition" case, which does take a parent, stays as it is.

4. **D5: the matcher is not always widened, and doctor would not notice.** `setOurs` changes the matcher only when our handler is alone in its group (`agent-guard.js`, "In a shared group it belongs to the project"; `agent-guard-render.test.js:96-107` pins this). In a shared group the filing rules never run. `checkGuardWiring` looks only for the handler, so doctor prints ok. Task 4.1's "doctor still reports the wiring correctly" can be read as no change. Say what happens: doctor warns when the policy applies and the matcher of our group lacks the save-issue names, with a test, and D7 lists the case.

5. **Values left undefined that decide the outcome.**
   - Priority mapping. Linear, its tool and local tickets use numbers: 0 none, 1 urgent, 2 high, 3 medium, 4 low. The policy uses words. State the mapping once, in `follow-up-rules.cjs`, and that an unknown value refuses. Add a test of the guard and the lookup with numeric input; tests that use only words would miss an inverted mapping.
   - Local tickets without labels. `labels` is optional frontmatter (`docs/config-reference.md`, frontmatter table), but D3 lists "labels missing" as a refusal. State that for `local` a readable file with no `labels` line, or an empty one, means no labels and passes. Otherwise ordinary tickets are refused, and so is a ticket whose label line the owner deleted (AC2).
   - Local age. Local tickets have no creation date, so "oldest first" and "age in days" in D10 and the spec cannot be produced. Say what is used, or that age is shown as unknown and the list is ordered by id.

6. **D6 and D7 claim more than the code does (AC4, and constraint C5).**
   - D6 says a failing gate "blocks the evaluator's PASS". No script compares the evaluator's `PASS` with a gate result; `gate-verdicts.cjs` checks only that a `PASS` with a report exists. That half is a prompt. What code enforces is CI, in `check-pr-mergeable.sh` and `check-merge-readiness.sh`. Reword "enforced exactly when the project has a gate for it" to "when CI runs it", and add the local-gate part to D7.
   - D7's row "Work done without `setup-worktree.sh`" must also say that a `run.start` left by an earlier run, or one written by hand with `emit-event.sh`, satisfies the check.
   - D7's list for the filing hook must name a label in another case (`follow-up`, `Parked`), because names are compared exactly. Or close the gap: let the guard refuse a label that equals a policy label except for case. Keep exact comparison in the dispatch lookup.

### Non-blocking notes

- D9's one-time AC3 comparison: `.instrumentation-manifest.json` will differ too (script hashes, file list). Add it to the allowed differences in D8 and D9.
- D1 does not say what `dispatch` does when the render manifest itself is missing or unreadable. Setup fails anyway; for the driver's direct call, refusing is the safe answer.
- D6 at the Phase 4 call site: the PR is already merged, so `fold-in` for small work means a new worktree and a full run. Say whether that is intended there.
- Match `origin_kind: followup` as loosely as `CONVENTION_NEEDLE` in `lib/cli/report.js:26`. Agents do write it with backticks or as a list item.
- `follow-up-filing` must be added to the guard's `ROUTED` set, or the "not a retry" line will not print.
- Check the ticket id shape before building `tickets/<ID>.md`. Setup checks only the trailing number. Find the main checkout through the git common directory when the script runs from a lane's copy.
- Official Linear plugin installs may use another tool prefix. D7's "another tool name" covers it.
