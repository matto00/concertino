# Write the plan

A plan may exist: check it, complete it, record it.

1. Name the change (kebab-case, 3-5 words) and scaffold it ("This project").
2. No `ticket.md`: write it: first line `# <TICKET>: <title>`, then `## Description`, then other `##` sections.
3. Only `Done when` (the acceptance criteria) and `Must not` bind the plan. Older tickets: acceptance criteria read as `Done when` (none: the stated outcome), out-of-scope and must-not lines as `Must not`. An open `Decide` is an `ESCALATION`.
4. A restated scope (a drift answer among `inputs.questions`) goes into `ticket.md`. Design ticket: plan only the `fold-in` scope of `inputs.triage`.
5. Read the canonical standards. Create the artifacts and validate ("This project").
6. No `workflow-state.md`: write it from `.concertino/workflow-state.template.md`: branch, speed, agent merge and type from `inputs.premise`; ports, design rounds and models from `inputs`; review base from "This project"; `DESIGN_QUESTIONS: null`, no constraints.
7. New dependencies, major architecture, a breaking API or far more scope: raise an `ESCALATION`.
8. Record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<design file> label=step-plan`
