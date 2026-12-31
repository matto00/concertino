# CON-341: `concertino next` drives execution and review, and that prompt text is deleted

## Description

From the first executor to the last review, the orchestrator does what `concertino next` says and keeps no counters
itself.

**Why:** these are the densest rules in the prompt and the best covered by the log. This is where most mistakes in order
happen.

## Done when

- Concertino's own runs use it first. Helio follows once five of them were delivered without trouble.
- The gaps CON-331 left are closed before any run is driven: `next` has a step for notes on a passing review, names no
  worktree path that it could not prove, and does not send a reviewer over uncommitted changes.
- Stopping a run at each kind of action and starting a fresh orchestrator continues it correctly.
- The execution, review and budget sections are gone from the prompt in the same PR, and so is the budget part of
  `workflow-state.md`.
- The executor and evaluator still receive the standing constraints they read from that file today.
- Ten helio tickets deliver with no manual nudge and no stale evaluator pass caused by order.
- Orchestrator tokens per ticket are reported before and after.

## Must not

- Go live in helio in the same period as the blocking rule. 10 helio tickets lie between them (owner, 2026-12-29).
- Let `next` pass a gate.

## Decide

None.

## Added by the driver (same scope)

- One more gap, found by CON-328, closed here before anything is driven: a refusal fixed only in planning documents
  reads as "no code changed", so `next` keeps sending the executor and never asks for a new review.
- Say how a run that is already under way when a project syncs goes on, and what the orchestrator does when `next`
  fails or gives an answer it cannot follow. It must never pass a gate on its own.
- CON-352 (a passing verdict needs a recorded clean worktree and a new report) is parked. Leave room to add its rule in
  `lib/next` later in one place; do not build it.

## What can only be shown after the merge

Five deliveries in this repository, then ten helio tickets, and orchestrator tokens per ticket before and after.
