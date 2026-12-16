# History check (CON-185 task 4.3)

Driver: `evidence/history-check.sh`, which calls the real, new `core/scripts/check-gate-verdicts.sh`
read only: no fetch, base `origin/main`, prefix `openspec`. Raw output: `evidence/history-raw.txt`
(one line per run: repo, ticket, outcome, pre-CON-194 flag, source of the head, head, reasons).
Nothing was written into either repo; the helio worktrees are gone, so the helio main checkout
stands in for WORKTREE_PATH. A run counts as delivered when its last run.end says `delivered` and
no run.start follows. A merge is a commit on main or origin/main whose subject starts with the
ticket id (gh was not called). The head judged is the auditor's recorded head, else the last
evaluator head.

## Counts by outcome

| repo | PASS | REFUSED | STALE | HEAD-NOT-IN-REPO | NO-HEAD-RECORDED | not delivered | delivered, no merge commit found |
|---|---|---|---|---|---|---|---|
| concertino | 4 | 76 | 3 | 0 | 0 | 8 | 0 |
| helio | 351 | 6 | 1 | 0 | 0 | 6 | 4 |

(459 runs. Of helio's 351 passes, 4 pass with the NOTE that the design gate was cleared by an owner
override: HEL-1743, HEL-1864, HEL-1963, HEL-2029. No run had its head commit missing from the repo.
Runs with no head at all were judged against the repo HEAD so the missing gates still show: HEL-1700
and the 68 pre-CON-194 concertino runs below.)

## Refused runs that had a merged PR

Every refused run in both repos has a merge commit on main. 82 in total, in three groups (A, B, C). The script was changed in cycle 2 to read a multi-part answer (`sub_answers`), and the check was run again: the only change is HEL-1974, from REFUSED to STALE.

### A. Runs from before CON-194 (concertino, 74 runs)

CON-100 104 105 106 107 108 109 110 111 112 113 114 121 126 128 129 130 131 132 133 136 138 140
162 163 164 169 170 171 172 20 21 32 43 49 50 51 52 53 54 55 56 57 58 59 62 63 71 73 75 76 77 78
79 80 84 85 86 88 90 91 92 93 94 96 97 98 99 (68 of them with no head at all), plus CON-160, 161,
165, 166 (auditor head) and CON-188, 195 (evaluator head).

Reason: their skeptic verdict events carry no `gate` field, so under D2 they belong to neither the
design gate nor the final gate: "skeptic gate not confirmed: no verdict recorded in this run" for
both. Judgement: right by the rule, and the expected cost. The field did not exist when these ran,
so the log cannot say which gate a skeptic verdict was for. Not a defect of the check. The rule
applies from the next run on.

### B. Concertino runs with gate fields

- CON-192: latest design verdict is REFUTE; the log has an owner answer `proceed-to-delivery`
  after it. Judgement: right. `proceed-to-delivery` clears the final gate only; the design gate
  needs `proceed-to-execution` (D4). That run used the wrong option for the design REFUTE.
- CON-207: design CONFIRM has no report recorded (`ref` empty). Judgement: right. The verdict has
  no report to open (D2).

### C. Helio runs (6)

- HEL-1700: only two design verdicts in the log (REFUTE then CONFIRM). No evaluator verdict and
  no final skeptic verdict, no auditor. The run ended 24 days after it started. Judgement: right
  by the log, which cannot show those gates. Could be a log that lost events; the check cannot tell.
- HEL-1783: six design REFUTEs, then an owner answer `proceed-with-constraints`. Judgement: right
  by D4 as written, wrong in substance. The owner did clear the gate; the option was named
  `proceed-with-constraints` in the run's own escalation, and D4 only knows `proceed-to-execution`.
  The new orchestrator text now offers the D4 names, so a new run cannot hit this. Open question
  for the owner: whether history under the old option name should be accepted (listed below).
- HEL-1900: design CONFIRM has no report in its `ref`. Judgement: right (D2).
- HEL-1974 (now STALE, exit 4, not REFUSED): the latest final verdict is REFUTE, and the owner then
  answered a multi-part escalation whose first sub answer is exactly `proceed-to-delivery`
  (`sub_answers`, answer_source human). The first version of the script read only `answer` and
  refused the run; the evaluator's cycle-1 review found that. Read correctly, the final gate is
  cleared as an owner override. The run is still not clean: the evaluator PASS reviewed a4e6ce2 and the
  head f563278 has `backend/project/test-suite-weights.tsv` changed since, a file outside the planning
  prefix that the evaluator never saw. Judgement: STALE is right. The earlier text here ("no override
  of the form proceed-to-delivery was recorded", "right") was wrong.
- HEL-2030: latest final verdict is REFUTE; evaluator PASS afterwards but no new final skeptic;
  the auditor ESCALATEd and the run ended delivered. Judgement: right. The change after the REFUTE
  was never put to a fresh final skeptic.
- HEL-2080: latest evaluator PASS has no `ref` (the re-check after the auditor's STALE). Judgement:
  right (D2): that PASS has no report. The earlier PASS had one, but a later PASS replaces it.
- HEL-547: latest evaluator PASS has no `ref` (the re-check after an auditor ESCALATE).
  Judgement: right, same reason as HEL-2080.

### Not refused but worth knowing

- Concertino STALE (exit 4, no FAIL): CON-190, CON-193, CON-261. The final skeptic reviewed an
  older commit than the head, and files outside the planning prefix changed between. Judgement:
  right. This is the CON-166 comparison, moved unchanged.
- Helio: 4 runs delivered with no merge commit found on main or origin/main by subject (own
  outcome, not judged). Helio PASS with an owner-override NOTE: 4 runs, listed above.

## Follow-up the history raises

- MEDIUM OR ABOVE (a decision for the owner): accept the old option name `proceed-with-constraints`
  (HEL-1783) as a design override, or leave such runs refused. This ticket keeps D4 as written. The
  `merged (...)` answer of HEL-1974 is no longer in question: its multi-part answer was read.
