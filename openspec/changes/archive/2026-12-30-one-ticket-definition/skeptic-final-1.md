## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `1e1cac2d876b52b1973b5889efd82977bb288e10` against live base `a1b9eefff8f04db9da371cd28d6e0d9ebbba3ad3`.

### What I verified (with evidence)

- Gate: `run-gate.sh CON-332 test` answered `REUSED` for this commit; the log ends `197 of 197 files passed, 0 failed, 0 not run`, `exit status: 0`, and includes `test/ticket-command.test.js: passed`. `--spot-check` re-ran it: 197 of 197 passed, `SPOT-CHECK PASS test`.
- I synced disposable projects (linear, github, local; label on, policy on for linear and github), all exit 0, and read the rendered definition as a filer: 1177, 1213 and 987 words, no placeholder left.
- AC1 (format and three examples): met. `core/commands/ticket.md` names every part and has a feature, a bug and a mechanical example; `sync` writes the command and `.concertino/ticket.md`, both listed in the render manifest.
- AC2 (kept rules): duplicate check, no questions for a clear ticket, epic confirmation, priority and read-back are present. The origin rules are not all kept; see change request 1. I compared against helio's `linear-create-ticket.md` (read only).
- AC3 (ruling edits body, notes never binding): met, rules 1 and 4 and the parts table.
- AC4 (orchestrator and section 17 point to it): met. The rendered Claude Code `standalone` step and section 17 both point to `.concertino/ticket.md`. Provider link, label, policy `labels`/`check`, local frontmatter and placement rules are all found in the definition.
- AC5 (planning binds on `Done when` and `Must not`): met, the new paragraph in `core/roles/orchestrator.md`.
- `origin_kind` and `origin_ticket` kept on every provider; no existing ticket rewritten.
- Orchestrator prompt: source 22588 to 22584 words; rendered Claude Code 25108 to 24876; rendered Codex 24502 to 24544 (my linear + policy config).
- No UI review is configured, so no visual judgment applies.

### Verdict: REFUTE

### Change Requests

1. `core/commands/ticket.md`, "Filing" steps 3 and 4: an origin rule from the source is lost, and the text now forbids the question it asked.
   - The source asks about origin "when the description reads like a spinoff ('found while working…', 'noticed in…') but names no ticket", and says of a follow-up "Origin ticket X is required".
   - The new step 3 allows questions "only where the answer changes scope, `Done when` or priority". The origin ticket changes none of the three. Step 4 says "Do not ask when it is clear", which implies asking when it is not, so the two steps also disagree.
   - Effect: a person files "noticed while working on the export that ..." with no id. A filer obeying step 3 may not ask, so the ticket goes in as original work with no `origin_kind`/`origin_ticket` (or with a guessed X). Reports then miss it. The ticket requires the origin rules to be kept, and no design decision drops this one.
   - Fix: allow the origin question explicitly (for example in step 3, "... or priority, or when it reads like a spinoff and names no ticket"), and say a follow-up needs X. The follow-up path from a run must still ask nothing (it already skips step 3). Add an assertion for it in `test/ticket-command.test.js`. All renders stay under 1300 words.

### Non-blocking notes

- A project with no `claude-code` harness gets no `.concertino/ticket.md`, but section 17 of the fleet-driver skill now points only there and says "run `concertino sync`", which will not create it. The skill is written for a Claude Code session, so this is an edge until CON-330; worth one sentence if it is cheap.
- `evaluation-2.md` is untracked at this commit. `workflow-state.md` is deliberately untracked and must stay out of the archive commit.
