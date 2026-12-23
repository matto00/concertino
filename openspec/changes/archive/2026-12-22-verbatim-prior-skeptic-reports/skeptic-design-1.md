## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)

- Spawn-cwd guard: `assert-cwd.sh` returned `READY ambient=/home/matt/Development/concertino branch=bug/verbatim-prior-skeptic-reports/CON-199`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md` and the spec delta. `openspec validate verbatim-prior-skeptic-reports --type change` printed "Change 'verbatim-prior-skeptic-reports' is valid".
- No placeholders or deferred decisions. D2 fixes the script's arguments, match rule, order, output framing and failure cases; D3 fixes the report sections and the verdict rule.
- Premise: `core/roles/orchestrator.md` step 5 re-runs the gate with a fresh spawn and passes no prior report. Its two other design-gate call sites (the planning-time and the post-delivery `fold-in` paths) refer back to step 5, so D4's single edit reaches them.
- `core/scripts/next-report-number.sh` matches `^<kind>-([0-9]+)\.md$`, non-recursive, with numeric comparison. D2 states the same rule.
- Acceptance criteria coverage: AC1 by D1/D2 and tasks 1.1-1.2; AC2 and AC3 by D3 and task 2.1. Scope item 3 (criterion drift) by D3 and its spec requirement. Duplicate event emission is correctly left out; the ticket says it is not a criterion.
- D5 (final gate unchanged) agrees with the ticket, whose scope names `skeptic-design-*.md`, and with the orchestrator's `slow` second skeptic, which must not see the first report.
- D1's reading of "task input": the script puts the report's bytes into the skeptic's context without the orchestrator copying them. This meets the scope's purpose ("verbatim ... not an orchestrator summary") better than pasting. It is a reinterpretation of the literal wording, so the PR description should say so.

### Verdict: CONFIRM

### Non-blocking notes

1. D3 has only `RESOLVED` and `UNRESOLVED`. An owner can settle a prior change request between rounds (an answered `ESCALATION`, or `extend-design-gate` with direction) without the artifacts changing to satisfy it. Say in the role text that such a request is `RESOLVED` only when the skeptic has read the recorded `escalation.answered` itself (`<main checkout>/.concertino/runs/<TICKET>/events.jsonl`), not on the orchestrator's claim. Otherwise a later skeptic must either REFUTE an owner's decision or accept the orchestrator's relay, which is the path this ticket closes.
2. D2 framing: a report without a trailing newline would put `===== END <path> =====` on its last line. Emit a newline before the END marker when needed, and cover that case in the 1.2 test.
3. D3: reports written before this change have no `### Stated selection criterion` section. A later round should then say the earlier criterion was not recorded rather than rule "no drift".
