## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed commit 2b0b83fbd174ea9c4b0e2b71e4b1b8d869a396d3.

### What I verified (with evidence)

- Readers and writers of `answer.json` and the escalation events: `answer.js`, `store.js`, `controllers/escalation.js`, `reducer.js`, `watch.js`, `fleet/metrics.js`, `emit-event.sh`, `lib/gate-verdicts.cjs`, `assert-phase.sh`, `report.js`, `fleet.js`. `check-merge-readiness.sh` and `check-pr-mergeable.sh` judge an owner override only through `check-gate-verdicts.sh`. The design names every file that resolves an escalation. It misses one piece of state: the typed reply on the dashboard (change 2).
- Decision 8's claim: my own pass over the helio and concertino run logs finds 6 exact token answers with an id. All 6 raises come after the verdict. One older answer has no id (CON-85).
- Old render: `git show a82d670:core/scripts/emit-event.sh` has the same sha256 as helio's `scripts/concertino/emit-event.sh` (8bc337fc...). The new CLI uses only its generic event write, so this path works.
- Raises in 465 runs: 436. None was cut at the size limit.
- Fixture runs on the current code, in a temporary repo:
  - Raise X, raise Y, answer Y, then `concertino answer T-1 proceed-to-delivery --channel=chat`: "already answered", rc=2, nothing recorded.
  - `--await` with a question over 4000 bytes: the logged raise is `{"truncated":true}` with no `escalation_id`. An answer written by `store.writeAnswer` resolves it, rc=0.

### Verdict: REFUTE

### Change Requests

1. **Decision 2, row "no id, one open ... also when it is not the latest raise": a late answer to Y lands on X.**
   Case: X is abandoned, Y is raised, the dashboard answers Y and that is logged. The orchestrator then records the chat reply to Y with the documented command, without an id (`core/roles/orchestrator.md`, root resolution step 3). Today this is refused with exit 2, and the role relies on that refusal to learn that the dashboard won. With the design, X is the only open one, so the answer is recorded on X with exit 0. If X was raised after the latest verdict and the late value is `proceed-to-delivery`, it also clears the final gate, and Decision 8 does not stop it.
   This breaks criterion 3 and the "never clears another gate" constraint. It also breaks the ruling's "with exactly one open, nothing changes". HEL-1859, HEL-1961, HEL-2028 and CON-192 have this log state now.
   Required: with no id, answer only when the single open escalation is also the latest raise. When only an older one is open, record nothing, exit non-zero, say that the latest is already answered, and list the older one with its ready command. Keep exit 2 or state the chosen code. Change the spec requirement "An answer without an id is never guessed", its "One open" scenario and the coverage map row. Add this case as a test: X open, Y answered, then an answer without an id.

2. **Decision 6: a reply typed for X is recorded on Y.**
   `S.escalationReply` and `S.globalEscalationReply` hold only a value and an error, and are tied to the ticket (`controllers/escalation.js`, `open-reply`, `banner-open-reply`). `watch.js` (about 785-800) closes them only when the ticket has no live escalation at all. If Y is raised while the human types, the next poll puts Y on screen with the text typed for X. "The id of the escalation on screen" is then Y's id, so `superseded` never fires. The design covers only the window of under one second before a poll, and not the minutes a human spends typing. The scenario "A newer raise lands before the keypress" must hold for this too.
   Required: fix the target id when the reply box opens, in both the escalation screen and the banner, and submit with that id. Add a `watch.test.js` case with a poll between typing and Enter, for both boxes. Reset the wizard step when the shown escalation changes.

3. **Decisions 6 and 7: no rule for a raise whose own log line has no id.**
   Decision 1 names this case (a line cut at the size limit), but the other two break it. The `--await` process still holds `ESCALATION_ID`, while the logged raise has none. If "still the latest" is an id comparison, it is always false, the waiter reads `answers/<id>.json` for ever, and an answer that resolves today (fixture above) ends in a timeout. The timeout event then carries an id the shown escalation does not have, so the new `reducer.js` rule ignores it and NEEDS YOU stays on.
   Required: state the rule and test it. One simple way: after the raise is written, if the logged raise has no id, the waiter drops its own id and behaves exactly as today. For events from older renders, the reducer treats an id that matches no raise in the log as no id. Test both: `--await` with an oversized question resolves, and its timeout clears the screen.

4. **Decision 4 leaves a way for a dropped id.**
   `concertino answer T approve -escalation-id X`, or a pasted long dash, becomes extra positional arguments. `cmdAnswer` reads only the first two, so the id is dropped without a message. That is the defect this decision exists to close.
   Required: refuse more than two positional arguments, with "nothing was recorded". Add it to the spec requirement and the tests.

5. **Existing spec text contradicts a delta.**
   `openspec/specs/multi-part-escalation/spec.md`, "`--await`'s poll loop only resolves a multi-part escalation once every sub-question is answered", says the loop SHALL read `answer.json` on every tick and SHALL emit `escalation.answered` on completion. The added requirement says the opposite once a newer raise exists. `openspec/specs/escalation-bubble-up/spec.md`, scenario "Existing `--await` call sites are unaffected", says the behaviour is "byte-for-byte unchanged".
   Required: MODIFY both, so each states the exception for a newer raise.

### Non-blocking notes

- Decision 7, order: read the answer file first, then check that the raise is still the latest. Checking first leaves a small window. Use the process's own id for the event instead of `read_raised_field`, which returns the newest raise.
- Decision 7, rare case: X is answered in `answer.json`, and Y is raised within the same second and discards that file. X's waiter then waits until its timeout, although the log may already hold the answer. This is better than today, where it could take Y's answer. Say so in the risks.
- Decision 5 says the command "then says which parts are missing". The current text is only "escalation still open, not yet resolved". Print the missing numbers, or drop the claim.
- A run that polls with `--wait-only` never receives an answer given by id to an older escalation. Say in `orchestrator.md` and in the fleet-driver skill (line 420 shows the command; task 4.1 does not list it) that the caller must pass that answer on.
- `core/roles/orchestrator.md` treats "Refused" as "the dashboard won". Task 4.1 should separate that from "several are open".
- An `escalation.answered` that was cut at the size limit, or written by hand without an id (HEL-2030), leaves its escalation open by Decision 1. No cut answer exists in the logs. Name it as a known limit.
- The frozen older script sources sibling files (`lib/auditor-lease.sh` at least). Freeze those too, or state that the test uses today's copies.
- Cover a multi-part superseded waiter too; the delta requires it and the coverage map does not show it.
- `proposal.md` lists four modified capabilities, but there is a fifth delta, `cross-screen-escalation`.
- Nothing is over-built. Both the per-escalation file and the gate rule are needed.
