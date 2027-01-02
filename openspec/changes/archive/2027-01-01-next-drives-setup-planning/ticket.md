# CON-343: `concertino next` drives setup and planning

## Description

A run starts and is planned by following `concertino next`, with the model used only to write and judge the plan.

Why: second step of moving the orchestrator's rules into code. Delivery profiles need planning to run this way.

## Done when

* Setup, premise checking, the design review loop and design tickets run through `next` and `done`.
* Each writing step comes with its own procedure text of 200 words or fewer.
* The matching prompt sections are deleted in the same PR.
* Stopping during setup or planning and starting a fresh orchestrator continues correctly.
* Five helio tickets deliver this way. (Cannot be met before the merge; the ticket stays In Progress.)

## Must not

* Change what a plan contains. That belongs to delivery profiles (CON-346).

## Out of scope

* Delivery and cleanup (CON-344).

Design reference: `docs/superpowers/specs/2026-12-28-next-action-design.md`, "Rollout" step 3.
