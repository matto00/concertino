# Revise the plan

The design review refused. Read `inputs.report`.

1. Treat each numbered required revision as a checklist and revise the artifacts so every one is addressed. Change no more than they need.
2. Validate again ("This project").
3. If the same change request survived a round you believed fixed it, raise it now as an `ESCALATION` with `options=proceed-to-execution,extend-design-gate,halt`, as "A question that offers a gate option" says.
4. Record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<revised file> label=step-revise`

The next reviewer reads every earlier report itself: do not summarize or answer them for it.
