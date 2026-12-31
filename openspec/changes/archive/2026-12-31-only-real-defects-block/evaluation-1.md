## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit 10341a549cf261f7e3eb64ec90f5ad92738f5026, base 415cda0997b36feee9afff458fd2e851392b1cb8.

### Phase 1: Spec Review — PASS

- AC1 to AC5 and AC7 are implemented and covered by tests or by the role and config diffs.
- AC6 (the four replays, task 5.1) is NOT verified here. Design D10 gives it to the orchestrator; it is still unchecked in tasks.md and must be done before delivery.
- Stale check: `check-gate-verdicts.sh`, `spec-review.cjs` and `check-merge-readiness.sh` are not in the diff. `gate-verdicts.cjs` only gains an export. The one change that reaches verdict reading, leaving `round` and `tree` out of the repeat identity, keeps `head_sha` and `findings` in it.
- Baseline: I ran `concertino report rounds` on the saved runs and the defect list. Every figure in `docs/blocking-rule-baseline.md` matches the output.
- Privacy: no new helio ticket id beyond the four, and no home paths, in added lines. See suggestion 5.
- CONSTRAINTS: empty.
- One minor planning drift: see suggestion 1.

Departures the executor reported:

- `snapshot` prints a ref-less commit id, not a tree id: accepted. `check-since` needs the parent HEAD to see what was committed afterwards. Design D7 still says tree id.
- `round` lists the reports of every earlier round's refusals: accepted, that is what D2a says.
- Round 1 with no `run.start`: accepted. `SINCE` is then `none`, so nothing is demoted, and the gate readers count no verdict of such a log.
- Only the skeptic is told to run `round`: accepted. The evaluator has no late-finding rule.
- `emit-event.sh` edited in three places: accepted. All three are small and each is needed (drop caller fields, category exemption, review fields).

D2a, final-gate grouping (never design-reviewed): I find it sound.

- A second skeptic on the same HEAD is in the current round, so neither the orchestrator's writes to `workflow-state.md` nor the sibling's report can turn a late finding on. `two final-gate refusals of one reviewed commit are one round` covers it, and the mutation without grouping fails as expected.
- Every way I found for two real rounds to share a HEAD (fix not committed, fix outside the commit, extra round granted) gives a lower round number, which demotes less.
- The dangerous direction needs a commit between the two sibling skeptics. I found no commit step in `core/roles/orchestrator.md`.
- The design gate is not grouped, as designed.

### Phase 2: Code Review — PASS

- Gate `test`: `REUSED`, passed on commit 10341a5; I read the stored log: 204 of 204 files passed, 0 failed, 0 not run, exit status 0.
- `record` cannot name code, tests, spec deltas, `ticket.md`, `workflow-state.md`, role Markdown, symlinks to code, or persisted copies of them; the tests exercise each and each emitter refusal is shown to fail under mutation.
- Rendered prompts (base against HEAD, four example configs): skeptic -460 words (-355 for codex agents toml), evaluator -355, executor -20, orchestrator -5 words. No prompt has more words. The orchestrator is 18 characters longer.
- Removed role prose: I compared each removed block with its replacement. I found no lost rule. Removed text is rationale, history or repetition; the `category` and `gate` paragraphs are replaced by the finding rules and the emit line, and `resolve-review-base.sh` still defaults empty arguments itself.
- One step is parked. The agent guard refused a call of mine (rule `env-file-read`, matched `.concertino.env`) that ended in a recursive grep for unreplaced `{{block` placeholders in my scratch render output. I did not repeat that search in any form. The render tests in the passing gate are the only evidence for it here.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None.

### Non-blocking Suggestions

1. design.md D7 calls the `snapshot` result a tree id and writes `check-since <TICKET> <tree>`; it is a commit id.
2. `namesTicket` (`core/scripts/lib/verdict-findings.cjs`) accepts the ticket id anywhere on the first line of `ticket.md`, so another change titled "... follow-up to CON-N" counts as CON-N's own. Anchoring to `# <ID>:` closes it.
3. Late-finding rule: a `git diff <SINCE> <NOW> -- <file>` is empty for an ignored file and for a file inside a submodule, so a changed one reads as unchanged. Saying in the role that such a file cannot be established as unchanged would keep the finding blocking.
4. `core/roles/orchestrator.md` still says the evaluator returns only `Overall:` and a report path; it now also returns `Fix before merge: yes | no`, which the Fix step depends on.
5. The committed design-gate reports give per-ticket refusal counts for HEL-547. The ticket allows totals and the four ids; the owner may prefer to drop the counts from a public repository.
6. The findings rules do not say that a minor code nit is a non-blocking note and not a finding (it cannot be `record`, so as a finding it would block).
