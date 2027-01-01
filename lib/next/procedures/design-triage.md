# Triage a design ticket's answers

1. The answers are what `concertino verify <id>` prints for each of `inputs.questions`. For each answered design question that implies work, run "Triaging a suggested follow-up": description is the question and answer, `files=unknown`, your own `ac_relevant` and `effort`. An answer plainly implying no work is `discard`: say why.
2. `standalone`: file the ticket and keep its id.
3. In the change folder write `design-triage.md`, one line per question and one outcome line:

```
- <question>: <answer> -> fold-in
- <question>: <answer> -> standalone <ID>
- <question>: <answer> -> discard
Outcome: build
```

`Outcome: build` exactly when a line says `fold-in`, else `Outcome: no-code`.

4. On `build`, extend the acceptance criteria in `ticket.md` with the combined `fold-in` scope.
5. Record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<design-triage.md path> label=step-design-triage`
