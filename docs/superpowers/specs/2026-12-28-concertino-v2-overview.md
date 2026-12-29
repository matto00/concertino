# Concertino v2: overview, evidence and order

Status: draft for review, 2026-12-28. Nothing here is approved or built.

Concertino keeps its core: tickets, isolated worktrees, evidence gates, a cold skeptic, a script that merges. What
changes is who does the bookkeeping (code, not a 21,000-word prompt), who the owner talks to (only the driver), and how
much process a change gets (by what it touches).

## Designs

| # | Design | In one line | Tickets |
| - | ------ | ----------- | ------- |
| 1 | [Verified answers](2026-12-28-verified-answers-design.md) | The owner answers one form in the driver session. A hook records it, and any agent can check it with one command. | CON-327, 335, 339, 340, 342 |
| 2 | [Blocking rule](2026-12-28-blocking-rule-design.md) | Only defects block. Paperwork gets fixed without another review round. | CON-328, 329 |
| 3 | [Claude Code only, no dashboard](2026-12-28-claude-code-only-design.md) | Remove the terminal dashboard, Codex, OpenCode and Ollama. The CLI serves agents. | CON-330, 345, 349 |
| 4 | [Next action](2026-12-28-next-action-design.md) | `concertino next` works out the state of a run and returns the one thing to do now. | CON-331, 341, 343, 344, 347 |
| 5 | [Scaled delivery](2026-12-28-scaled-delivery-design.md) | Three delivery profiles, chosen from the plan and re-checked against the diff. | CON-346, 348, 350 |
| 6 | [Ticket format](2026-12-28-ticket-format-design.md) | Outcome first, decisions settled before pickup, perishable facts quarantined. | CON-332, 336, HEL-2325 |
| 7 | [Queue](2026-12-28-queue-design.md) | One descriptive queue per project in the CLI, read by the fleet pane and Project Desk. | CON-333, 337, 338 |

Filed on 2026-12-29 under epic CON-326. Testing prompt removals is CON-334.

## Owner decisions, 2026-12-28 (by form)

- Remove the terminal dashboard. The Claude Code fleet pane stays as a read-only view.
- Drop Codex, OpenCode and the Ollama routing.
- The driver may grant one extra review round per gate and triage follow-ups. Everything else goes to the owner.
- Only behaviour-preserving work with a check that proves it may merge without all three reviews.
- Close CON-83 (local-first delivery). Done.

## What the logs say

Helio runs on this machine since late October unless stated. Hours are elapsed lane time with each gap capped at one
hour, so they show proportions, not effort.

**Where the time goes** (421 delivered tickets matched to a single-ticket commit)

| Stage | Share |
| ----- | ----- |
| Setup and planning, design gate included | 7% |
| Building | 32% |
| Evaluator and final skeptic, with fixes | 31% |
| After the PR opens | 31% |

- After the PR opens, 65% of the time is waiting for CI, base updates and hooks. In 29% of runs a gate runs again.
- Size predicts cost. Under 150 changed lines: 1.9 h median or less. Over 1,000: 4.6 h. Those large tickets are 39% of
  tickets and 59% of hours. Tickets under 150 lines are 17% of tickets and 9% of hours.
- Design rounds do not converge: refusals run 78%, 48%, 48%, 40%, 44% for rounds one to five.
- All but two of 468 runs used the `default` speed; the other two recorded none.
- The orchestrator uses about a third of cost-weighted tokens and writes no code (three weeks of transcripts).

**This corrects earlier advice.** Skipping the design gate on small tickets was suggested as a main saving. At 7% of time
for all planning, it is not one. The large levers are repeat work after the PR opens, review rounds spent on paperwork,
and the orchestrator's standing prompt.

**What this cannot show.** Whether a skipped check would have let a bug through. That needs the replay in step 0.

## Order

0. **First, outside these designs.** CON-324 (agents cannot read Linear tickets since the server renamed its tools) is
   live breakage. Then CON-265 (record tokens by default) and the baseline half of CON-268, before anything else changes.
1. Verified answers, added beside the old paths. The dashboard cannot go until this works.
2. Blocking rule. Small change, helps every run.
3. Claude Code only. Makes everything after it smaller.
4. Next action, in shadow mode first.
5. Scaled delivery. Needs 4 to apply profiles in code rather than prose.

Ticket format can start any time. Only its standing jobs wait for step 5. The queue can also start any time: it touches no
gate and needs no other design.

Each step is at least one ticket and PR. Building can overlap, but steps 2, 4 and 5 change how work is judged, so only one
of them goes live at a time, with 30 helio tickets between them. At December's rate that is about three days.

## Removing prompt text safely

Every rule in the prompts came from a real incident, so none is deleted because it looks old.

1. Collect about 20 delivered tickets across sizes and kinds, including the ones where a gate caught a real defect.
   Rebuild each at its base commit in a scratch clone, with no PR and no merge.
2. Remove **one** block. Re-run the set. Compare defects caught, tokens, rounds and time with the baseline.
3. Keep the removal only if every known defect is still caught. Otherwise restore the block and note which ticket needs it.
4. Repeat when a new model generation arrives.

Anthropic's harness author reports that cutting everything at once failed and removing one part at a time worked
([source](https://www.anthropic.com/engineering/harness-design-long-running-apps)). A rule that a script now enforces
needs no replay: its prose goes in the PR that adds the script.

Twenty tickets at roughly two to five hours each is real spend. Start with five and widen only if the results disagree.

## Existing issues

| Issue | What happens to it |
| ----- | ------------------ |
| CON-263 split the orchestrator prompt | Absorbed by design 4: phase text arrives with each action |
| CON-267 scale ceremony | Replaced by CON-346, with a different trigger (see design 5) |
| CON-266 adaptive model tiers | Unchanged. Do after 5, as a profile setting |
| CON-265, CON-268 measurement | Unchanged. Do first |
| CON-306, 293, 310, 314, 284, 255, 311 answer bugs | Design 1 must meet their acceptance criteria |
| CON-139 self-notify misdelivers | Closed by design 1: self-notify is removed |
| CON-258 STALE after a clean base merge | Design 2 |
| CON-214, 252 (item 1) STALE after archiving | Not seen in helio's current reports. Check rama, then probably close |
| CON-277 raise design rounds to 5 | Superseded by design 2. Its config-drift criterion stays open |
| CON-123 shared numbers such as migrations | Stays separate. Could later hang off a queue entry |
| CON-208 state file committed | Closed by design 4 |
| CON-223 verdict has no round | Needed by design 2, do with it |
| CON-83, 74, 135, 296, 89, 116, 117 | Moot under design 3. CON-83 is closed |
| CON-82 helio as the hub | Still open as an idea, but answering from helio would need its own verified path |
| CON-323 PR stacks, HEL-2062 CI reuse | Not designed here. They target the largest single block of time, waiting after the PR |

The backlog also repeats itself. One fix each would close: CON-325, 294, 260, 245 (root files without an extension);
CON-291, 282, 270, 259, 256 (report numbers reused); CON-250, 273, 239 (auditor lease); CON-230, 237 (blocked ports);
CON-251, 240 (doubled paths); CON-306, 293 (double-logged answers). CON-204 looks fixed by CON-216.

## A limit on who can build this

On 2026-12-27 auto mode refused edits to the merge scripts (CON-323) as "Undermining Oversight". Designs 1, 2 and 5 also
touch gates. If a refusal comes, the lane stops and the owner decides. Nobody retries it another way.
