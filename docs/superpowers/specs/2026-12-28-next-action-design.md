# Next action

Status: draft for review, 2026-12-28. Absorbs CON-263.

## Why

The orchestrator prompt grew from 1,424 words in July to 21,148. It uses about a third of cost-weighted tokens and writes
no code. Most of it is a state machine in prose: counters, budgets, which verdict leads where, what makes a verdict stale.
Prose rules are also not reliably followed. CON-146 records one that was stated eight times and still ignored.

**Goal:** code decides what happens next. The model does only what needs judgement.

## The loop

```
concertino next HEL-2301 --json     what do I do now?
... do that one thing ...
concertino done HEL-2301 <action>   check it happened, record it
```

An action looks like this:

```json
{
  "action": "spawn", "id": "HEL-2301-07", "role": "skeptic", "gate": "final", "round": 1,
  "model": "opus",
  "inputs": { "worktree": "...", "branch": "...", "head": "..." },
  "read": "<path to the procedure for this step, 200 words or fewer>",
  "done_when": "a verdict event for gate=final at this head, with a report"
}
```

| Action | Who does the work |
| ------ | ----------------- |
| `run` | A script, with its exact command line and timeout |
| `write` | The orchestrator: planning documents, a revision after a refusal, the PR text |
| `spawn`, `resume` | The orchestrator calls `Agent` or `SendMessage` with the inputs given |
| `raise` | The orchestrator raises an escalation with the options given |
| `wait` | A child, CI or an answer is outstanding, with the bounded wait command |
| `finished` | The run is over |

`done` checks the evidence itself: the event, the report file, the commit. An agent saying it is done changes nothing.
Calling `next` twice gives the same action. Calling it after a crash or in a new session gives the right one, so there is
no separate resume procedure.

It also fixes order. After any code change, the evaluator comes before the skeptic, and the PR check comes after both.
Scripts have stopped a skipped order since late December, so it is no longer a main cause of STALE results.

Recording the facts that `next` reads comes before `next` itself (owner, 2026-12-29; CON-361).

## Where state comes from

The run's `events.jsonl`, git, and the PR. Counters are counted from events, never stored. `workflow-state.md` goes away
(CON-208). What it held that events lack becomes events: agent ids at spawn (CON-244), the chosen profile, standing
constraints, budget grants. Three readers move with it: `check-cycle-budget.sh` becomes part of `next`,
`check-constraints-carryover.sh` reads events, and the executor and evaluator get standing constraints as spawn inputs.

`next` is one pure function from that state to an action, with the reading and printing around it. The existing scripts
keep their jobs: `next` calls them or names them, and their checks move into it only when they are pure decisions.

## What stays with the model

Writing the plan. Deciding what a refusal asks for. Resolving a merge conflict. Judging whether something is a scope
change. Triage reasoning. Wording a question. The remaining prompt covers these and the loop, in under 1,500 words.

## Safety

- An unexpected state gives `raise` with what was found. It never guesses.
- `next` cannot mark a gate passed. Gate scripts still check independently before the PR and the merge.
- Escalation answers are read only through `verify`.
- Overriding `next` is itself an escalation, so a wrong rule is seen, not worked around.

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **`next` in the CLI, thin orchestrator (picked)** | Survives crashes and new sessions, testable against recorded runs, keeps the owner's questions possible. A new core to get right |
| Phase files only (CON-263) | Cheaper and cuts tokens, but the rules stay prose |
| A Claude Code workflow script | Code holds the loop, but it cannot ask the owner mid-run and a new session starts it over |
| The driver runs the loop with no orchestrator | One layer fewer, but planning text from every lane fills the driver's context. Worth testing once `next` works |

## Rollout

1. **Shadow.** Build the function and replay it over the recorded helio runs. At each step compare its answer with what
   happened. Read every disagreement: it is a bug in `next`, a bug in that run, or an undocumented rule.
2. **Execution and gates.** The densest rules and the best covered by events. Delete that prose in the same PR.
3. **Setup, planning, delivery and cleanup**, one PR each.
4. **Try a cheaper orchestrator model** once judgement is all it does.

The shadow replay of step 1 is `lib/next/replay.js`; its results are in `docs/next-replay.md`.

## Done when

- Replay disagreements are zero or explained in a checked-in list.
- The prompt is under 1,500 words. Orchestrator tokens per ticket are reported before and after.
- Killing a run at any step and starting a fresh orchestrator continues it, tested at each action type.
- Ten helio tickets deliver with no manual nudge.

## Open

- How much shadow replay can check depends on what old logs recorded. The first task is to list the decisions they do
  not support.
