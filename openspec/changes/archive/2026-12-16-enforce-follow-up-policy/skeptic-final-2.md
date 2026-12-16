## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed head: 14d16f9bf03a5a687763f87e9396e7125daabe46 against base a2d8fd895f8a87b005abd4d72cce31c24ddd36a6.

Round 1's two change requests are fixed, and the dispatch refusal, the label choice and the guard hold. Two small gaps remain: the not-enforced table leaves out one of the ticket's rules, and `report parked` does not mark a local ticket with a parent, which the spec and the docs say it does.

### What I verified (with evidence)

- **Round 1, change request 1: fixed.** In the fleet-driver skill the dispatch check now follows the "exception is scale" paragraph, sits directly before section 12, and covers a ticket the driver works itself.
- **Round 1, change request 2: fixed.** The row for a wrong `neverParkLabels` or `followUpLabel` is there, and it is true: with `neverParkLabels: ["Bugs"]`, `labels priority=low labels=["Bug"]` gives both labels. The D7 rows and the docs rows are equal (`diff`).
- **Round 1 notes: fixed.** The synced-checkout sentence, the "report it to the human" text (seen rendered for all three providers, and in skill section 17), the two extra rows, and the corrected `report parked` cell.
- **Full `npm test` chain at this head, run by hand, one step at a time.** Node step: 4204 pass, 0 fail. Shell steps: 57 of 57 exit 0.
- **AC1, met.** Seven mutations of my own on a scratch copy all turned tests red: `none` and `low` each dropped from the default, the never-park line, the priority test, the parked check, the cut-off list check, the guard's parent rule. Unmutated: 128 pass, 0 fail.
- **AC2, met.** With an invented key and stubbed `https`, `dispatch` gives:
  - exit 3 for a parked ticket, also with a lower-case id;
  - exit 0 once the label is gone;
  - exit 1 for another ticket's answer, a cut-off list, an entry without a name, a parked label missing from the tracker, a timeout, a connection error (key masked), no key, and `--force` in the id.
  - Local files: block lists, a quoted scalar, a byte order mark, a trailing comment, an unclosed quote, a path as the id and a missing file all refuse. CRLF files read correctly.
- **AC3, met.** The `generic`, `helio` and `concertino` examples, each for linear, github and local, with and without `followUpLabel`, for all three harnesses: 18 pairs rendered by base and by this head. Only copies of `core/scripts/` and the manifest differ. Removing the policy and syncing again removes the policy file.
- **Guard, rendered hook, 16 payloads.** Ordinary creates and updates, a Bug with a parent, a scope addition with a parent and a comment pass. Wrong labels, wrong case, a parent, a string for `labels`, and removing `parked` (also as `Parked`) are refused, and the named labels are right.
- **The table's other rows.** I read them against the code and found no false row. `lib/gate-verdicts.cjs` does fail every gate when the log has no `run.start`.
- **Tracked copies** in `scripts/concertino/` match `core/scripts/`.

### Verdict: REFUTE

### Change Requests

1. **`docs/config-reference.md`, "What code does not enforce", and D7 in `design.md`: there is no row for the placement ladder.**
   The ticket's second rule says a bug, or a follow-up at Medium or above, "goes through the usual placement ladder". No code checks this: `labels` and `check` look only at labels and parent, and the guard does not look at `project`. It is held only by the "Placement" text in `core/roles/orchestrator.md`. The docs mention the ladder only as what "picks its project", which reads as if something did. AC4 asks for every part that code cannot enforce, and this table is what the PR description will carry.
   Required: add a row to both tables. Part: whether a follow-up was placed in the right project by the project's ladder. Why: the ladder is the consuming project's own prose, and choosing a rung is a judgment. What there is: the orchestrator text, which asks the filer to say which rung applied.

2. **`lib/cli/report-parked.js`, `readLocal`: a parked local ticket with a parent is listed with no note.**
   The spec says the report "SHALL mark tickets that break the policy". `docs/config-reference.md` ("Monthly review") and D10 both name "a parent" as one of the notes, without a limit by provider. `readLocal` sets `parent: null` for every ticket.
   Reproduced with a local ticket that has `parent: CON-1`, `priority: 4` and `labels: [Follow-up, parked]`:
   - `follow-up-policy.cjs check CON-5` prints `FAIL ... it has the parent CON-1`.
   - `concertino report parked` prints `CON-5  priority low  age unknown  a`, no note, exit 0.
   Required: either read `parent` from the frontmatter and note it, with a test, or say in the docs, D10 and the spec that the parent note is for Linear only. In both cases also say that on GitHub the report can note only a never-park label, because it reads no priority and no parent there.

### Non-blocking notes

- **A label with a space at the end or start.** The guard lets a create with `" Follow-up"` through, and `dispatch` passes a ticket labelled `"parked "`. Config names are trimmed, so treating such a name as a near miss would close this. I did not check whether Linear can store such a name.
- **A `Labels:` line in a local ticket.** The frontmatter key is read in exact case, so `Labels: [parked]` counts as no labels and passes. The rest of the local provider reads it the same way.
- **`#123` ids in the skill.** `dispatch <TICKET>` and `check <NEW_ID>` are unquoted there, and a shell reads `#123` as a comment. The command then fails with a usage error, so it is safe but puzzling. Quote the placeholder, as the rendered orchestrator text does.
