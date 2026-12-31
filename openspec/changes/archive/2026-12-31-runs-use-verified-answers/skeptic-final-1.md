## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD `db1820019f0eb493cdbed994756dbda662fe2a9d` against `53434824706270cc9697c7861a38ac5c7a997ba3` (origin/main, resolved live).

### What I verified (with evidence)

- **Gate:** `run-gate.sh CON-342 'test'` ran fresh (not reused): 221 of 221 files passed, 0 failed, 0 not run, exit status 0. Because I ran it myself, no spot check was needed. `git status` was clean afterwards.
- **Ticket:** read from Linear and from `ticket.md`; they agree.
- **Orchestrator raises, returns, never polls:** the diff of `core/roles/orchestrator.md` removes the `--await`, `--wait-only`, `concertino answer` and bubble paths. It raises with `answer_via=form`, returns `ESCALATION <id>`, and acts on `concertino verify`. The one remaining `--await`, in `cleanup.sh`, is skipped under `CONCERTINO_CLEANUP_NO_ASK=1`, which the role sets on both teardown calls.
- **Messages are pointers, sub-agents do not notify:** `agents.json` drops `SendMessage` from the four sub-agents, the self-notify block is replaced in `render.js`, and `command.md` sends `RESUME <ticket>` only.
- **Writer refuses a caller's owner answer:** read `emit-event.sh`. `answer_source` other than `driver`, `form-hook` or `agent-default` is refused. Control characters are dropped from arguments before the check, and unknown keys are JSON-escaped, so neither route injects the field.
- **One answer, one event:** read the form-hook writer in `lib/ask/record.js` and the `event_plan` / `answer_logged` path in `emit-event.sh`.
- **Old logs and the switch:** `lib/next/answers.js`, `escalations.js`, `reducer.js` and `metrics.js` close a stamped question only on `owner` or `driver`. Unstamped questions still accept `human`. The role raises an unstamped pending question again.
- **Old commands kept:** `concertino answer`, `--await` and `--wait-only` are still present.
- **Ten helio escalations:** `docs/form-answers.md` says how they are counted. Nothing claims them.
- **Driver instructions:** traced the `verify` exit statuses through `command.md` and the fleet-driver skill. Exit 12 is not handled (request 1).
- No UI is configured for this project.

### Verdict: REFUTE

### Change Requests

1. [behaviour] `adapters/claude-code/command.md` (the `ESCALATION <id>` bullet) and `skills/concertino-fleet-driver/SKILL.md` (section 2, steps 3 and 4): the driver has no action for `concertino verify` exit 12 (`mismatch`), and both files forbid the only one that works. `command.md` says "Resume the run only on exit 0 ... or 10"; the skill says "Send `RESUME <ticket>` only on exit 0 ... or 10". They describe exit 11, and neither file mentions 12.
   How it fails: the owner answers the form, the hook records it, and `verify` exits 12 (for example, a permission rule or hook answered the form, so the decision is not the owner's own; or two forms chose different options). The driver may not resume. It cannot ask the same id again, because `concertino ask` refuses it ("does not verify ... Raise the question again and ask that one", `lib/ask/register.js`). Only the run can raise again, and the run is waiting for `RESUME`. The orchestrator's resume table has an exit 12 row ("Report and raise a new question. Twice for one gate or kind: `BLOCKED`") that a driver following its instructions never reaches, so the run is stuck.
   Fix: in both files, add that on exit 12 the driver tells the owner the printed reason and sends `RESUME <ticket>`, so that the run raises a new question (a second exit 12 for the same gate ends `BLOCKED`; then run `concertino doctor`). Change "only on exit 0 ... or 10" to include 12. In `command.md`, also say that exit 0 with no option on a gate question means "ask the same id again", which the skill already says. Add a phrase for exit 12 to `test/verified-flow-roles.test.js` for both files.

### Non-blocking notes

- A form answer too long for one event line is stored without the `answer` field; the record and `verify` still hold it. The role acts on `verify`, so no run is affected.
