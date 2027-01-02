## Skeptic Report — design gate (round 2, skeptic-design-2.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, workflow-state.md and `.openspec.yaml` (`skip_specs: true`). `prior-reports.sh` printed `READY count=1`; `verdict-findings.cjs round` printed `ROUND 2`. `git diff <SINCE> <NOW>` shows one changed line each in design.md, proposal.md and tasks.md. HEAD 237daef.
- `config/examples/concertino.json` and `helio.json` hold the same `validateCmd`; `test/scripts/openspec-validate-cmd.test.sh` renders only `helio.json` and reads `init.js`. `git grep` over `test/` shows `cwd-guard-render` and `standalone-triage-render` render `concertino.json` but assert nothing about the validate command, so the narrowed sentence in proposal.md holds.
- `docs/config-reference.md:374` is the `validateCmd` row.
- Probe (openspec 1.10.0, scratch project, HOME and XDG in scratch, telemetry off), valid change `good`, with and without the invalid change `bad`:

| command | no decoy: good / bad | decoy present: good / bad |
| --- | --- | --- |
| `validate "N" --type change` | 0 / 1 | 0 / 1 |
| `validate --change "N"` | 1 / 1 | 1 / 1 |
| `validate --changes "N"` | 0 / 0 | 1 / 1 |

  The planned check ("0 for the valid name, non-zero for the invalid name") rejects `--changes` with no decoy too, because `--changes "bad"` exits 0 there.

### Stated selection criterion
none stated

### Prior change requests
- skeptic-design-1.md #1: RESOLVED — "[proof] tasks.md 1.2 asks for the test to go red when \"an example config\" holds `openspec validate --change \"<CHANGE_NAME>\"`. With `helio.json` mutated, the file is already red from a.3 and a.4, so the proof passes even if the new section is a no-op or never reads the configs. Fix: in 1.2, mutate `config/examples/concertino.json` and require that the new section's own FAIL line, naming that config, appears. In proposal.md \"Why\", narrow \"passes the text checks\" to `concertino.json`, since a.3/a.4 and b.2 do catch the form in `helio.json` and `init.js`." (tasks.md 1.2 now mutates `concertino.json` and requires the new section's own FAIL line naming it; proposal.md "Why" is narrowed to `concertino.json`.)
- skeptic-design-1.md #2: UNRESOLVED — "[proof] design.md, \"Synthetic project\" decision: \"running the invalid name shows the decoy really is invalid\" is false. A change that does not exist also exits 1 with the same message (probe above), so a missing or misplaced decoy passes that run. What actually shows the decoy is present and invalid is the in-test rejection of `--changes \"<CHANGE_NAME>\"`. Fix: say that instead. Running the invalid name still catches a command that never fails (for example one ending `|| true`), which may be stated as its purpose."
  The old sentence is gone, and the `|| true` purpose is stated correctly: RESOLVED.
  The replacement sentence, taken from the round 1 wording, is also false (probe above): UNRESOLVED.

### Criterion drift
Unchanged: none stated in either round.

### Verdict: REFUTE

### Change Requests
1. [proof] design.md, "Synthetic project" decision: "the in-test rejection of `--changes` ... is what shows the decoy is present and invalid" is false. With no `bad` change at all, `--changes "good"` exits 0 but `--changes "bad"` also exits 0, so the check function still rejects the command and the in-test rejection still passes. A missing or misplaced decoy therefore goes unnoticed. The round 1 report proposed this wording and was wrong. Fix: the new section asserts directly that `openspec validate --changes "<valid name>"` exits non-zero (one run, valid name only; it exits 0 without the decoy and 1 with it), and design.md names that assertion, not the check function's rejection of `--changes`, as what shows the decoy is present and invalid. (prior: skeptic-design-1.md #2)
