# CON-342: Runs use only verified answers, and messages between agents carry pointers

## Description

In a real run, every owner answer goes from the form to the log to the agent that needs it, and nobody passes on what the owner said.

**Why:** The pieces exist by now but runs still use the old paths. This makes the switch.

**Done when**

- The orchestrator raises, returns to the driver and never polls or waits for an answer. The driver uses `ask`, the form and `rule`.
- Messages say only `RESUME <ticket>`, `ESCALATION <id>`, `DONE <pr>` or `BLOCKED <reason>`. The receiver reads the rest from the log.
- Agents no longer try to notify the orchestrator by message on their own.
- The event writer refuses a caller that supplies an owner answer. One answer gives one event.
- Old logs still read. An old `human` answer clears nothing, and runs open at the switch ask again.
- The fleet-driver skill describes the new way, and only that.
- Ten real escalations in helio are settled this way with none retyped. (Measurable only after merge and after helio syncs: deliver how it is counted, do not claim it.)

**Must not**

- Delete the old commands. The dashboard still uses them until it is removed.
- Switch helio over while lanes are running.

**Decide:** none
**Surfaces:** ci-merge

## Design reference

`docs/superpowers/specs/2026-12-28-verified-answers-design.md`, "Messages between agents" and "Done when". Meets CON-139, CON-306, CON-293; check the leftovers in CON-311.
