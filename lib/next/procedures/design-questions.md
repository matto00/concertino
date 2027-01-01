# Raise a design ticket's questions

Do not draft a plan from guessed answers.

1. No change folder: name it (kebab-case, 3-5 words), scaffold it ("This project") and write `ticket.md`: first line `# <TICKET>: <title>`, then `## Description`. A restated scope (a drift answer among `inputs.questions`) goes in it.
2. No `workflow-state.md`: write it from `.concertino/workflow-state.template.md`: branch, speed, agent merge and type from `inputs.premise`; ports, design rounds and models from `inputs`; review base from "This project"; `DESIGN_QUESTIONS: null`.
3. The questions are the bullets right after the first line of `ticket.md` matching `open questions?`. None: ask "What should this design ticket resolve?". An open `Decide` is an `ESCALATION`.
4. Raise only questions not yet on record (`inputs.questions` are the answered ones), as one multi-part escalation (`sub_questions=`, at most 4 per batch), with bounded options where you can. Then wait for the answers.
5. Only after every batch is raised, record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<ticket.md path> label=step-design-questions`
