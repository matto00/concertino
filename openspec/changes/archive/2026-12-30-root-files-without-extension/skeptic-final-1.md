## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed `4163b14cbf5ddc091bd676357bb8471026851a41` against the live-resolved base `e525fc82aabba0f19818b60f75fbdbcf2ca174f6`.

### What I verified (with evidence)

- **Ticket:** read CON-325 from Linear, including the owner's comment of 2026-12-29 that allows agents to change `squash-branch.sh` here. The local `ticket.md` carries the same four criteria.
- **Diff:** read the script and test diff and the script's parser, refusal and diagnostic code. `scripts/concertino/squash-branch.sh` differs from the core script only by the sync header line.
- **Gate `test`:** `run-gate.sh` answered `REUSED`; the stored log shows `npm test`, 197 of 197 files passed, `squash-branch.test.sh` 152 passed and 0 failed, exit status 0. `HEAD` differs from the logged commit by one line of `tasks.md`. The spot check then re-ran the gate: 197 of 197 files passed, `SPOT-CHECK PASS test`.
- **`openspec validate root-files-without-extension --type change`:** valid.
- **Base against branch, my own fixtures** (copies of both scripts in a scratch folder, `DRY_RUN=1`):
  - A declared root `Dockerfile`: base refuses, branch accepts.
  - Still refused on the branch: an unmentioned `Dockerfile`; one behind a dirty connector; one on a bullet that opens with prose; a continuation line with trailing prose; `dockerfile` (case); `Dockerfile` declared while `Dockerfile.dev` changed; `Make.ile` while `Makefile` changed; a bare `:12`; a name inside `cp Dockerfile /x`; a bare `Dockerfile` for `docker/Dockerfile`.
  - `--allow-empty-declaration` with only `Dockerfile` declared and another undeclared file: base passes, branch refuses. This is stricter, as design.md states.
  - Refusal text named the reason for the position, directory, longer-span and brace cases.

### Acceptance criteria

1. **A declared root file without an extension is accepted.** The `*)` arm adds the span when `is_staged_path` matches it; tests 21.1a to 21.1e; confirmed by my fixture.
2. **A flag or type name that is not a changed file never counts.** `grep -Fxq` against the staged list, with no directory inheritance and no change to `CURRENT_DIR`; tests 21.2a to 21.2e.
3. **An undeclared root file is still refused.** Tests 21.3a to 21.3e and the fixtures above.
4. **Each has a test, and the refusal says why a name was not counted.** Scenario 21 covers all three; the reasons are in `describe_unexpected_span_issue`, `print_unexpected_reasons` and `print_unsupported_spans`, on both refusal paths.

### Gate loosening

The only new acceptance is a span that equals a changed root path exactly and stands in a position where a bare name with an extension already counts. I found nothing else that the branch accepts and the base refuses for an undeclared file.

### Verdict: CONFIRM

### Non-blocking notes

- A changed root file is accepted when it is the first span of a bullet even if the text after it says it was not touched, and when it follows another span with only a comma inside a reason. Names with an extension behave the same way, and design.md D2 records it. Both were confirmed by fixture.
- `evaluation-1.md` reports a defect that predates this change (a line annotation on a bare root name with an extension, such as `foo.txt:12`, is refused). This diff does not touch that arm and I did not re-check it. It would need its own ticket.
