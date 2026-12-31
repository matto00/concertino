## Context

`check-gate-verdicts.sh` is the single gate assertion (PR, merge, stack). It asks `lib/gate-verdicts.cjs`, which clears a refused design or final gate on the text of an `escalation.answered` line. `concertino ask` registers a question under `.concertino/asks/<id>.json`; the plugin hook writes `.concertino/runs/<ticket>/form-answers/<id>/<tool-call-id>.json` and a `form-hook` event that every reader skips. All of these files are writable by any agent. Claude Code's transcript is writable too, but editing it is a deliberate act.

The transcript shape below was read from real transcripts by key and type only (Claude Code 2.1.355 to 2.1.358, by the fleet driver; nothing private is copied here). A form is two JSONL lines in the session file:

- the call: `{type:"assistant", isSidechain:false, sessionId, message:{content:[{type:"tool_use", id, name:"AskUserQuestion", input:{questions, metadata?:{source}}}]}}`
- the result: `{type:"user", isSidechain:false, sessionId, timestamp, message:{content:[{type:"tool_result", tool_use_id}]}, toolUseResult, permissionDecision}`, the last two beside `message`.

| Case | What the result line holds |
| ---- | -------------------------- |
| Owner answered | `permissionDecision {decision:"accept", source:"user_temporary", ...}`; `toolUseResult {questions, answers, annotations?}` |
| Timed out | the same decision, plus `toolUseResult.afkTimeoutMs` |
| Dismissed | `toolDenialKind`, a string `toolUseResult`, no decision |
| Hook supplied | `source:"hook"`, `reasonType:"hook"`, top-level `executedInput` |

Some session files also hold `type:"api-request-blob"` lines that repeat result blocks without those two fields.

## Goals / Non-Goals

**Goals:** one function decides "the owner said this"; gates clear on it and on nothing else; every unclear case does not pass.

**Non-Goals:** stopping deliberate forgery; closing the log entry or waking `--await` from a form answer (CON-342); removing the old answer commands; harnesses without the form; any change to the hook's registration or `emit-event.sh`.

## Decisions

### D1. The record is only a pointer

`lib/answer-verify.cjs` exports `verify(root, id, opts)`. It reads from the record the session id and tool call id and, to cross-check, the parts. The question, the answer and the decision come from the transcript. The label-to-option map and the commit come from the registration, authenticated by D2. This works with the hook as it ships today, so no plugin update is needed. (`record.js` changes only in where it reads the policy and in the dangling-link case; an installed copy keeps working with its own, and the new option's fixed description is written by `ask` and enforced by `verify`.)

### D2. The question's code binds id, position, commit and mapping

`questionCode(id, index, headSha, map)` = first 12 hex of SHA-256 over `JSON.stringify([id, index, headSha, sorted [label, option] pairs])`. `ask` appends `[<ticket> <code>]` to the question and stores `{index, headSha, question, map}` per part, keeping earlier entries in `history`. `verify` recomputes the code from the registration entry whose `question` deep-equals the transcript's and requires the transcript's text to end with it. A registration or record edited later therefore no longer matches.

### D3. What verifies

The transcript is `<config>/projects/*/<session>.jsonl` (`config` = `CLAUDE_CONFIG_DIR`, else `~/.claude`): exactly one, a plain file, read line by line; only lines naming the tool call id are parsed. All of this must hold, else "no match":

- exactly one `assistant` line with that `tool_use` and exactly one `user` line with that `tool_result`, both `isSidechain:false` with the record's `sessionId`, the result not `is_error`;
- `input.metadata.source` is `concertino:<root>` (both paths compared resolved);
- `permissionDecision.decision` `accept` and `.source` `user_temporary`, no `reasonType`, no `toolDenialKind`, no `executedInput`;
- `toolUseResult` is an object without `afkTimeoutMs`;
- the escalation's raise is in the ticket's log, and the record has one part per (sub-)question of it; each part's question is in `input.questions` (and in `toolUseResult.questions`), matches a registration entry with that index, carries its code, maps exactly the raise's options, shows the policy's fixed description on each gate-passing option;
- `toolUseResult.answers[text]` is a non-empty string equal to the record's answer; its option is `map[answer]`, else none (free text);
- the result line has a parseable `timestamp`.

Every record under the id must verify, and no two may choose different options for one part; a free-text answer chooses no option, so asking again after free text is the normal path. One bad or conflicting record makes the whole id "no match". The way out is a new escalation, and `ask` enforces it: it runs `verify` first and refuses an id that is `mismatch`, saying to raise the question again.

The raise's (sub-)options are parsed by one function in `lib/answer-verify.cjs`, which `ask` uses too, since projects receive `core/scripts` and not `lib/`. A description that differs from the project's copy of the policy is reported as such, with `concertino sync` as the fix.

### D4. Exit status

`concertino verify <id> [--out=DIR]` prints one JSON line `{id, ticket, status, options, answers, notes, head_sha, reason}`. With several records, `answers`, `notes` and `head_sha` come from the latest one by transcript time; D5 compares the earliest time of the records that chose the option.

| Status | Exit | When |
| ------ | ---- | ---- |
| `owner` | 0 | records exist and all verify (`options` holds `null` for free text) |
| `driver` | 10 | no record; the log's answers for the id are `answer_source=driver` and the policy delegates that choice |
| `open` | 11 | no record, and no log line for the id with `answer_source` `owner`, `form-hook` or `driver`. A `human`, `agent-default`, other or missing source lands here, with a `reason` saying the answer in the log is not a form answer |
| `mismatch` | 12 | anything else, including an unknown or malformed id, an `owner` or `form-hook` log line with no record, an undelegated driver line, and any error |

No code writes `answer_source=owner` today; a line that claims it without a record is a hand-written one.

Exit 1 is only a usage error (unknown flag, more than one id).

### D5. What clears a gate

For a gate whose latest verdict does not pass, `gate-verdicts.cjs` looks only at `escalation.raised` lines, never at answer lines. The candidate is the **latest** raise after that verdict that offers the gate's option (`proceed-to-execution`, `proceed-past-evaluation`, `proceed-to-delivery`). It clears the gate only when all hold: its id belongs to this ticket and appears on exactly one raise line; `verify` says `owner`; every part that offers the gate's option chose it; the answer's transcript timestamp is later than the verdict's `t`. A gate with no verdict is never cleared.

A refused gate's `FAIL` line keeps today's text and adds why no answer cleared it: the candidate's id and `verify`'s reason, or that no question offering the option is open after this verdict, followed by the way to clear it ("raise the question with this option and have the owner answer it with `concertino ask`, or run the gate again").

The override line carries both the answer's commit and the verdict's `head_sha`. `check-gate-verdicts.sh` runs its existing content comparison on **both** against HEAD for the evaluator and final gates, so a fix or a rebuild after the refusal or after the answer is `STALE`. The design gate is not compared, exactly as its `CONFIRM` is not: the code written afterwards is what the evaluator and final gates review.

### D6. Stacks and offers

`judge()` takes `root`; without it nothing is cleared. `lateRefusal` and `untoldRefusal` accept an override only when the answer's commit is exactly the built head, else they treat the refusal as standing (their existing "older code" rules then apply). When offering a ticket, a final-gate override that is stale on either commit is handled like the refusal it failed to clear.

An evaluator override does not travel into a stack. A stack's members are judged on their evaluator verdict existing, with no content comparison, so an answer "about this commit" could not be honoured there. `offer` (both offer modes) and the `MEMBER` lines treat `evaluator:override` as a failure that says to deliver the ticket on its own, where the comparison applies. The stack run's own evaluator override works like any other. A member's design override keeps working as today.

### D7. The policy file moves

`lib/ask/policy.json` becomes `core/scripts/lib/answer-policy.json` (projects receive `core/scripts`). `gatePassing` gains `proceed-past-evaluation`; the driver's evaluator rule matches `proceed-past-evaluation,extend-evaluator-gate,halt` and still allows only `extend-evaluator-gate`.

### D8. Doctor

Doctor builds a sample project, registration, record and transcript in a temporary directory and requires `verify` to answer `owner` there, and `mismatch` after adding `afkTimeoutMs`. A sample cannot see a Claude Code update, so doctor also warns when `claude --version` is outside the versions the format was checked with (2.1.355 to 2.1.358): "gate answers are not checked with this version of Claude Code (X): answer one test form and run `concertino verify` (docs/form-answers.md)". It is a warning, never a failure, since `verify` itself refuses a changed format. An unreadable version warns the same way.

### D9. Roles

A question offering a gate option is raised alone (one single-question escalation), with `--raise-only`, never awaited; the root asks it with `concertino ask` and the form. After the pointer comes back the orchestrator runs `concertino verify <id>` and acts on the result:

| Result | The orchestrator |
| ------ | ---------------- |
| 0, the gate option | proceeds, and closes the log entry with `concertino answer` (bookkeeping no gate reads) |
| 0, another option | does that (extend the gate, halt), closing the entry the same way |
| 0, free text | asks the same id again, with the reading it took as an option |
| 11, no form answered yet | asks the same id again when the owner is there; if the log already holds an answer for it (answered another way, so `ask` refuses it), raises a new escalation |
| 11, after the owner did answer a form | the hook recorded nothing: stop asking and follow "Where no form can be used" |
| 12, first time for this gate in the run | reports the reason and raises a new escalation |
| 12, second time for this gate in the run | the cause is lasting: stops asking, reports the reason, has the owner run `concertino doctor`, and follows "Where no form can be used" |
| 10 | does what the ruling allows (an extra round); it never passes a gate |

The evaluator budget escalation offers `proceed-past-evaluation`; after it the final gate runs, and the question says that a ticket passed this way is delivered alone, not in a stack. The role notes each exit 12 and its gate in `workflow-state.md`, so that a resumed session counts them.

The hook's own message still says to answer through the current path as well (an installed plugin keeps its text); for a gate question the role says to run `verify` first and close the entry only afterwards.

**Where no form can be used** (Codex or OpenCode, the hook missing or disabled, no `AskUserQuestion`, a changed transcript format or any other cause that gives a second exit 12): the question keeps its options, since the driver rule matches the set, but the orchestrator says outright that no answer can pass the gate here, and does not ask for one again. The ways out are: extend the gate for a fresh review (`extend-*`, answerable by any current path); halt; or the owner takes the branch over and pushes, opens the PR and merges it by hand on GitHub. The concertino delivery scripts stay refused for that run. The same text goes in the docs.

## Risks / Trade-offs

- [The transcript fields are undocumented] → a changed format is exit 12 and no gate clears by answer; a fresh review still passes a gate; see "Where no form can be used" (D9).
- [The hook has never run live] → the change is not merged before the owner's live check.
- [`CLAUDE_CONFIG_DIR` or `HOME` can point `verify` at a forged folder] → that is deliberate forgery, stated in the docs as not stopped.
- [Free text typed exactly like a label counts as that option] → the form returns nothing that tells them apart; documented.
- [A form answered over Remote Control, or with a note, was not seen] → a note is reported and changes nothing; an unexpected shape does not match.
- [An option the owner answered in the dashboard now clears nothing] → the refusal message says to raise the question again and ask through the form.
