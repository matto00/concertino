# CON-335: The owner answers a form once and a hook records it

## Description

When the owner answers an escalation in the driver's form, the answer is in the run log without any agent typing it.

**Why:** Today the driver retypes the answer. Auto mode has refused to let an agent do that, and answers have been logged under the wrong name.

## Acceptance criteria (Done when)

* `concertino ask <id>` registers the question's wording and what each option means, then prints the exact form input. It refuses a mapping that leaves out one of the escalation's options.
* An option that passes a refused gate always shows the same plain description from the policy file. The driver cannot change it.
* A hook in the concertino plugin records an answer only when the question matches a registered one word for word. It stores the option, the raw answer, notes, the commit, the session and the tool call, and appends one `escalation.answered` event.
* Two questions from two tickets in one form settle separately.
* Free text is stored word for word and never counts as one of the options.
* A declined, unanswered or timed-out form records nothing and leaves the question open.
* `concertino doctor` fails when the hook is missing and warns about any other hook on the same tool.

## Must not

* Remove or change the current answer paths yet.
* Let a gate rely on this record before `concertino verify` exists.

## Other fields

**Decide:** none. **Surfaces:** ci-merge.

Agent notes (as of 8af5024, may be stale): design in `docs/superpowers/specs/2026-12-28-verified-answers-design.md`, sections "Ask" and "Record". Use the findings of CON-327 (`2026-12-29-form-answer-findings.md`), which override the design where they differ. `metadata.source` carries the main checkout's path, so a form covers one project and at most four questions. The design document is a draft not approved line by line; Done when and Must not bind, the design does not.

`verify` (CON-339) and `rule` (CON-340) are separate tickets: leave clean seams, build neither.
