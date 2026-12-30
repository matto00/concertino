## Evaluation Report — EVAL_CYCLES=1 (evaluation-5.md)

Reviewed head: `6da0ae5080d9902f6af58a885691003a1287049c`, base `c987db720e17825956dbaf10256d89f12e70d63e`. Scope: the diff since `8d7c2f3`, which answers skeptic-final-3.md.

### Phase 1: Spec Review — PASS

- **CR1 of the third final review** (uncommitted files in the stack's worktree were never noticed): fixed. The two checks equal the text the skeptic wrote. AC2 is met.
- The spec delta has a scenario for `open` and one for readiness; design.md (D4, D8, both tables, Risks), `tasks.md` and the docs agree with the code. The four low notes of that review are answered in the docs or by a test, except the field check for 40 hex digits, which was optional.

### Phase 2: Code Review — PASS

**Gates**
- Full run, read from `npm-test-a068a17.log`: node 4906 pass, 0 fail, 0 skipped; no suite reports a failure; last line `exit 0`. Nothing outside `openspec/` changed since `a068a17`.
- Own run in the foreground: `stack-review` 559/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.

**Checks removed or weakened**, one at a time in a scratch copy, against sections 16 and 17 of `stack-review.test.sh` (control: 49/0):

| Change | Red |
| --- | --- |
| `open`: check removed | V1 (all three kinds), V7, V10.2 |
| `open`: tracked files only | V1 untracked, V10.2 |
| `open`: staged changes not seen | V1 staged |
| readiness: check removed | V3, V4 |
| readiness: staged changes not seen | V3, V4 staged |
| readiness: untracked files too | V5 |
| a verdict without a time read as early | V11 |

So V1-V12 prove what they say. V13-V15 check sentences of the docs against the scripts; I read them, and they do what their labels say.

**What `git status` can show** (own probe, one new world per state):

| State | `open` | readiness |
| --- | --- | --- |
| clean | passes | passes |
| renamed, deleted, new and staged, intent to add, mode changed, conflicted | refuses | refuses |
| nested untracked repository; untracked file inside a submodule | refuses | passes, as designed |
| submodule at another commit | refuses | refuses |
| submodule clean, or not checked out | passes | passes |
| module folder, real directory and ignored | passes | passes |
| module folder that is a symlink (`node_modules/` does not ignore a link) | refuses | passes |
| `git status` fails with a message | refuses | refuses |
| `git status` fails without a message | **passes** | **passes** |
| hidden by the user: `assume-unchanged`, or `status.showUntrackedFiles no` | passes | passes |

- The symlink is no trap: `setup-worktree.sh` and `refresh_modules` make real directories, never links.
- The two open rows are weak spots of the single path too. `assert-phase.sh delivery` does not even look at git's error text, so a failing `git status` passes there with a message as well.

**Does a normal run leave a consumer's worktree dirty?** No, for Helio. Its `.gitignore` covers what the setup and the gates write (modules, `dist`, `backend/target`, `.jvmopts`, `.jest-cache`, reports, the e2e registry, the rendered files). The Helio worktrees that exist now and have been built and tested are clean; the only entry is one lane's own change directory. The strongest evidence is the single path, which has asked the same question, untracked files included, after the same gates: 476 delivery assertions passed in Helio's run logs, 4 failed on uncommitted changes. A stack's review reports lie outside the worktree, so they cannot dirty it.

**The claim in design.md's Risks: true for both paths.** Probe on the single path: evaluator FAIL; fix left uncommitted; evaluator PASS and final CONFIRM with new reports, all at the same commit.

| | Fix still there | Fix taken back |
| --- | --- | --- |
| `assert-phase.sh delivery` | exit 1, "worktree has uncommitted changes" | exit 0 |
| `check-merge-readiness.sh` | **exit 0** | exit 0 |

The branch still held the faulty file. The stack behaves the same once the files are gone: `open` and the merge pass, and the base held the faulty file. While they are there the stack is stricter, because its readiness refuses and the single path's does not.

**Is it stated honestly?** Yes. design.md says it for both paths. The docs say what matters to a reader: "do it again. The scripts cannot tell, and its verdict still stands." Only the comparison with an ordinary ticket is missing there; see suggestion 1.

**C1 holds.** This round touches no script of the single path and edits no older assertion.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None. No change to the merge scripts is needed.

### Non-blocking Suggestions

1. `docs/ticket-stacks.md`, after "and its verdict still stands.": "An ordinary ticket has the same limit. A gate run through `run-gate.sh` is the exception: it is recorded for the exact files, so it runs again once they have changed." (Probed: the gate was run again after the fix was taken back.)
2. For a later change, not this one: a `git status` that dies without a message passes in both new checks. Exact text for `core/scripts/stack.sh`, and the same with `"$WT"` and `--untracked-files=no` in `check-stack-readiness.sh`. Old:
   ```bash
     [ -z "$(git -C "$RUN_WORKTREE" status --porcelain 2>&1)" ] \
   ```
   New:
   ```bash
     [ -z "$(git -C "$RUN_WORKTREE" status --porcelain 2>&1 || echo "git status failed")" ] \
   ```
   It needs git to be killed at that very moment, and `assert-phase.sh` has the wider form of the same gap. Fix them together.
3. The refusal could name the first changed files. Today the reader has to run `git status`.
