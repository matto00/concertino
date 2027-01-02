# Record the premise

1. Fetch the ticket with the provider in "This project" (tool check included). After the fetch, and after the follow-up dispatch check where "This project" has one, set the ticket to *In Progress*.
2. Against the main checkout, check the ticket's claims (root cause, files, symbols, counts), scope already done on the base branch, and sibling collisions ("This project"), with recent `git log`.
3. With the Write tool, write a new file in a `mktemp -d` folder:

```
## Premise Validation

**Claims checked:** <each: CONFIRMED | STALE | UNVERIFIABLE, found>
**Already-done scope:** <criteria met, or "none">
**Sibling collisions:** <overlapping tickets, or "none found">
**Verdict:** no-drift | minor-staleness | material-drift
**Type:** feature | design
**Branch:** <per "This project", ending /<TICKET>>
**Speed:** fast | default | slow
**Agent merge:** true | false
```

Correct minor staleness in the record. Material drift is a refuted cause, scope done or a collision. Speed: the `SPEED` input, else `default`. Agent merge: the override, else the default.

4. Other runs share the main checkout: from it, in one shell call, `cp "<that file>" premise-validation.md; scripts/concertino/persist-evidence.sh "<TICKET>" premise-validation.md; rm -f premise-validation.md`
5. Record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<persisted path> label=step-premise`
