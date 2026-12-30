## 1. Policy and command

- [x] 1.1 Restructure `lib/ask/policy.json` (`gatePassing`, `driver`); update `register.js`, `record.js` and their tests
- [x] 1.2 Add `lib/ask/rule.js` and `lib/cli/rule.js` (design Decisions 1-4, path checks, lock); wire into the CLI entry, help and completion
- [x] 1.3 `lib/ui/store.js`: write the answer file with its source; refuse `--channel=self-approved` in `lib/cli/answer.js` with help text updated

## 2. Log readers

- [x] 2.1 `emit-event.sh` `try_resolve`: a driver-marked answer file resolves only once the driver event is logged and is never re-recorded; `store.writeAnswer` never replaces one and reports an unlogged driver file by name; rendered copy in `scripts/concertino`
- [x] 2.2 `gate-verdicts.cjs`: skip `answer_source=driver` (one line); rendered copy
- [x] 2.3 Dashboard history, drilldown, fleet snapshot and fleet pane label a driver ruling; plugin version 0.1.3
- [x] 2.4 Search again for every reader of `escalation.answered` and compare with the design table

## 3. Roles and docs

- [x] 3.1 Orchestrator role: `run.topology` on every entry (setup, resume from `workflow-state.md` in "Workflow State", cold `RESUME`, address-failure, Phase 4 fold-in re-creation); `extend-evaluator-gate,halt`; the split's own options; how to act on a ruling; correct the "only a human writes an answer" text and the resume message
- [x] 3.2 Skeptic, evaluator and auditor roles: a driver ruling is not the owner and is named as such
- [x] 3.3 Fleet-driver skill: what to rule, what to ask the owner
- [x] 3.4 New `docs/driver-rulings.md` (limits stated); scripts READMEs and `docs/form-answers.md` where affected

## 4. Tests

- [x] 4.1 One test per refusal and per accepted rule, inline, missing and spawned-then-inline topology, second round, split options, form record, links
- [x] 4.3a A failed event write leaves no answer file and no resolved waiter; a marker file with no event resolves nothing under `--await`, `--wait-only` and kill/deadline; an owner answer arriving between a live ruling's file write and its event (and on a dead ruling's file) overwrites nothing, records nothing and names the file
- [x] 4.2 A driver ruling on each gate-passing token fails the gate check; a running waiter logs no second event
- [x] 4.3 Full suite (`nice -n 19`, two workers at most) and `claude plugin test` pass
