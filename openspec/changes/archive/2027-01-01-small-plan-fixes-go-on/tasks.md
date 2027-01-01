## 1. Record

- [x] 1.1 New `core/scripts/lib/plan-fixes.cjs`: parse `fix=`/`fixcheck=`, decide `carried`, build the list, answer `carried|list|pr <TICKET>` (design decisions 1-4, 6)
- [x] 1.2 Hook it into `verdict-findings.cjs` (findings with fix, `carried`, `checked`); strip `fix|fixcheck|carried|checked` in `emit-event.sh`; ignore `carried` in `verdict-repeats.cjs`

## 2. Judge

- [x] 2.1 `gate-verdicts.cjs`: carried refusal passes design; evaluator gate needs every listed fix checked (decision 5); `NOTE` lines in `check-gate-verdicts.sh`
- [x] 2.2 `lib/next/{decide,facts}.js`: no `proceed-past-evaluation` while a fix is unchecked (decision 6)

## 3. Roles

- [x] 3.1 Skeptic, evaluator, orchestrator and auditor role texts (decision 6); render the committed copies as the repository does

## 4. Tests

- [x] 4.1 Tests for each way around: no fix, security, mixed refusal (with and without the missing finding), first refusal, retried emit, caller-set `carried`/`checked`, restart and later CONFIRM keep the list, PASS skipping a fix, missing or untracked test file, owner override with an unchecked fix, code changed after the check (STALE), stack member
- [x] 4.2 Tests: each unexpected report shape is not carried; a `FAIL` with no or bad `fixcheck` is recorded; with the evaluator rounds spent and a fix unchecked, `next` offers no `proceed-past-evaluation`; `plan-fixes.cjs pr` output and the event fields
- [x] 4.3 Tests: no carry after a design `CONFIRM` or after an executor ran, also after `run.end` with status `delivered`, with and without a new `run.start`; `carried` exits non-zero after a later uncarried `REFUTE`; `fix=` on a final or evaluator refusal is still recorded
- [x] 4.4 `concertino next` starts the executor after a carried refusal
- [x] 4.5 Tests: an `UNRESOLVED` earlier request with no matching change request, and a missing or unreadable prior list, are not carried, nor is a `*` or blockquote list, a section with no entry, two `### Criterion drift` lines, or `#1` open while only `#10` is named; a restated one is carried; nor is a disposition anywhere but the start of its entry, "not resolved" or "partially resolved", or a second request an entry names that has no entry or, when open, is not restated; nor is either word hidden by `_` or other markup, a report name joined to its `#`, or a design report named without its number

## 5. After CON-352 is merged (before the code review)

- [x] 5.1 Merge main in; a carried refusal must pass the same clean-worktree and unused-report check as a passing verdict, with a test; refresh the `gate-verdict-assertion` spec delta against the merged spec

## 6. Stricter than first planned

- [x] 6.1 A line indented 1-2 spaces that looks like a list item in the change requests, or a prior entry without `RESOLVED`/`UNRESOLVED`, means not carried; tests
- [x] 6.2 A `FAIL` whose answers do not fit the event line is recorded with nothing checked; test
- [x] 6.3 An earlier evaluator or final-gate verdict counts as built; test
- [x] 6.4 A carried refusal's report is never used again, and only a clean review's answers count, with a report; tests
- [x] 6.5 A report any earlier verdict used checks no fix and, once the delivery holds a plan fix, passes no gate; tests
- [x] 6.6 Spec deltas say the driver cannot answer the two-option evaluator budget question, with a test that `rule` refuses it; two messages corrected
