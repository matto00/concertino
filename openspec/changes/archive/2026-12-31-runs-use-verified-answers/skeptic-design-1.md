## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed at `1c61c0d3ee5b1ca90cd9362a469aea802a36fe8f` plus the untracked change directory.

### What I verified (with evidence)
- `prior-reports.sh` printed `READY count=0`, so there is no earlier design report.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, all seven spec deltas, and the Linear ticket and CON-139, CON-293, CON-306, CON-311.
- Read `lib/ask/record.js`, `lib/ask/register.js` (rendered-script check), `lib/next/answers.js`, `core/scripts/lib/answer-verify.cjs`, the poll, `--wait-only` and kill paths of `core/scripts/emit-event.sh`, the escalation, gate-question and Phase 4 sections of `core/roles/orchestrator.md`, `lib/cli/render.js` harness blocks, and the canonical specs that name the old paths.
- `lib/next/answers.js` does not accept `owner` today, so task 1.5 is needed.

### Stated selection criterion
"Every behaviour change in code is keyed on it, so it follows the **role** version, which decides who waits and who reads." (D1; the rejected marker check "says what the scripts are, not what the role that waits will do.") The goal it serves: "nothing in any mix gets stuck."

### Verdict: REFUTE

### Change Requests
1. **A form that cannot be used loops instead of stopping (D6, Risks).** With the hook missing or disabled, or `AskUserQuestion` unavailable, no record is made, so `verify` exits 11 with no answer in the log. D6 says "return `ESCALATION <id>` again", forever. `BLOCKED` is reached only from two exit 12s, which need a record. The Risks text says the role reports `BLOCKED` and names `concertino doctor`; no D6 rule produces that. `concertino answer` now refuses the question and the dashboard answer is unread, so the current "Where no form can be used" ways out (`extend-*` by any path) are gone too. State what ends the loop, how the driver or role learns the form recorded nothing (the only messages are the four pointers), and what the owner can then do.
2. **Codex and OpenCode renders are left with no way to answer.** `core/roles/*.md` renders to all three harnesses (`lib/cli/render.js`, `adapters/codex`, `adapters/opencode`). After a sync, a run there raises stamped questions and never waits; `concertino answer` refuses them; there is no form in that harness. A run without a Claude Code driver cannot settle any question. "Non-goal: changing the adapters" does not cover changing the shared role under them. Either guard the new flow by harness, or decide and state that those runs stop at their first question, with the message they give, and cover it in a spec and a test.
3. **The follow-up question after cleanup cannot be resumed.** Phase 4 step 4 raises after `cleanup.sh --phase4` has removed the worktree, and `workflow-state.md` with it, and after `run.end`. D6 says persist `PENDING_ESCALATION` and end the turn. Say where the pending id lives at that point, how `RESUME <ticket>` finds it, and what the run returns (for example raise before cleanup, or reconstruct from the run log), and add it to task 2.1.
4. **Canonical specs that the change contradicts have no delta.** Add deltas, or say why none is needed, for:
   - `escalation-trust-offramp`: requires the role to treat a `SendMessage`-relayed resolution, and `--await`'s `answer.json`, as terminal. D6/D7 say a message carries no answer and the role acts on `verify` only.
   - `orchestrator-subagent-result-delivery`: requires the rendered role to explain the sub-agents' `SendMessage` self-notify and that they hold the tool.
   - `orchestrator-turn-discipline`: requires the follow-up to be raised with `--await`, a single terminal summary message (conflicts with D7's one-line final text), and the bubble exception resumed by `SendMessage`.
   - `followup-triage`: raises through `--await`.
   - `main-fast-forward`: `cleanup.sh` SHALL call `--await` when a dashboard is attached; D8's variable changes that.
   - `emit-write-status`: `--raise-only` stdout SHALL be empty; D1 and task 1.1 print `ESCALATION <id>`.
5. **D6's verify handling is incomplete against the role it replaces.** (a) The current table reads `notes` on a gate option and asks again as a new escalation when a note attaches a condition; "0 act on the options and answers" drops that. (b) Free text on a gate question leaves the question open (D2), yet `verify` exits 0 with option `null` once a record exists; say what the role does, and that the hook's message must not tell the driver to send `RESUME` for it (D2 says "after a stamped record"). (c) "11 with no answer in the log: return `ESCALATION <id>` again" and "a question open at the switch has no stamp, so the role raises it again" both match an open unstamped question, and `verify` does not print the stamp. State the order: which log field the role reads, before or after `verify`.
6. **"Nothing in any mix gets stuck" fails for a worktree with scripts older than form records.** `ask` refuses when the run's worktree copy of `emit-event.sh` or `gate-verdicts.cjs` predates `form-hook` (`lib/ask/register.js`, `checkRendered`), and `concertino sync` at the root does not update that copy. Today such a question can still be answered with `concertino answer`; under D4 a stamped one cannot. That is the "new role with old scripts" mix in Context. State the way out and test it.
7. **D3's 30-second fallback has no anchor.** The poll also runs as `--wait-only`, a new process per call, with budgets of 25 to 30 seconds. If "30 seconds" is counted per process, the fallback never fires and the lost write hangs the waiter, which the decision says it cannot. State what it is measured from (for example the answer file's mtime), and what the kill handler and deadline do while the poll is waiting for the event (a `source: "cli"` file must not end in `escalation.timeout`).
8. **The form's limits have no mapping for existing raises.** D6 requires 2 to 4 options and at most 4 sub-questions. Sub-agent escalation reports allow `Options: free-form` or any count, and the design-ticket Planning step raises one sub-question per open-question bullet, some "free-form". The role is also told to relay without deciding substance. Say how each is raised (splitting into several escalations, which options stand in for free-form).
9. **CON-311 leftovers are not disposed of.** The ticket says to check them; no design decision or task mentions them. List each with "closed by this change", "moot because ...", or "left, ticket stays open". At least the double `escalation.answered` and the stale `answer.json` items touch code this change edits.

### Non-blocking notes
- D3's fallback writes `resolution_channel=dashboard` for an answer that came from the CLI; CON-306 asks that the real channel be kept.
- D2 appends the event outside `emit-event.sh`. A test should compare the field set with what the emitter writes (`t`, `kind`, `ticket`, `role`, `project`, `session`), so readers do not drift.
