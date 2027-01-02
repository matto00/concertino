## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md; `.openspec.yaml` holds `skip_specs: true`. `prior-reports.sh` printed `READY count=0`. HEAD 237daef.
- `config/examples`: `concertino.json` and `helio.json` carry the same `validateCmd`; `generic.json` is `kind: none` with none. The design's selection rule matches.
- Probe in a scratch project (openspec 1.10.0, HOME and XDG in scratch, telemetry off), one valid change and one with no delta:
  - `validate "good" --type change` exit 0; `"bad"` exit 1.
  - `validate --change "good"` exit 1 (`unknown option`).
  - `validate --changes "good"` exit 1 because of `bad`. So the decoy approach and both in-test mutants work.
  - `validate "nope" --type change` (no such change) exit 1, same "must have at least one delta" message as `bad`.
- Rendered each example config with `validateCmd` mutated to the `--change` form, into scratch: both renders hold the broken command outside any documented-as-broken block, and neither holds the correct one. The existing test renders `helio.json` (a.1), so a.3 and a.4 already fail on a mutated `helio.json`. No test checks the command in `concertino.json`.
- `test/run.js` `report()` writes each file's output even when it passes, so a `SKIP` line is visible in `npm test`. `.github` never mentions openspec.
- `docs/config-reference.md` line 374 is the `validateCmd` row; the `--changes` claim matches the probe.
- `spec-provider-commands` already requires a valid command form, so no spec delta is needed.

### Stated selection criterion
none stated

### Verdict: REFUTE

### Change Requests
1. [proof] tasks.md 1.2 asks for the test to go red when "an example config" holds `openspec validate --change "<CHANGE_NAME>"`. With `helio.json` mutated, the file is already red from a.3 and a.4, so the proof passes even if the new section is a no-op or never reads the configs. Fix: in 1.2, mutate `config/examples/concertino.json` and require that the new section's own FAIL line, naming that config, appears. In proposal.md "Why", narrow "passes the text checks" to `concertino.json`, since a.3/a.4 and b.2 do catch the form in `helio.json` and `init.js`.
2. [proof] design.md, "Synthetic project" decision: "running the invalid name shows the decoy really is invalid" is false. A change that does not exist also exits 1 with the same message (probe above), so a missing or misplaced decoy passes that run. What actually shows the decoy is present and invalid is the in-test rejection of `--changes "<CHANGE_NAME>"`. Fix: say that instead. Running the invalid name still catches a command that never fails (for example one ending `|| true`), which may be stated as its purpose.

### Non-blocking notes
- The runner will still report the file as passed where openspec is absent, including in CI. The in-file `SKIP` line and summary wording satisfy the ticket's second criterion as "the test says"; the design already states the CI gap.
