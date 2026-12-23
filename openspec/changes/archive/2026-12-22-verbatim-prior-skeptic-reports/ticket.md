# CON-199: Round-N design skeptic is briefed by the orchestrator's paraphrase of prior objections, not the prior report

## Description

When a design-gate skeptic returns REFUTE and the orchestrator revises, the next-round skeptic does not read the prior skeptic's report. It receives the orchestrator's restatement of the objection in its task input.

The orchestrator is the party whose selection was refuted. So the loop has the refuted party writing the brief for the reviewer who rules on its revision. Each skeptic being cold prevents bias from accumulating across rounds, but it also means round N knows only what the orchestrator chooses to relay about round N-1.

Observed in a consuming repo (a direction-setting ticket):

1. Round 1 REFUTE with two distinct arguments against the selected option: (a) the option's subject is named, by the repo's own rules document, as part of the category the selection criterion excludes; (b) the decisive one: the subject would not exist at all absent that category, which is the literal counterfactual test the rules document specifies.
2. The orchestrator revises in about 9 seconds. It rebuts (a) by relocating the criterion from "would this exist without X" to "is this statable in vocabulary that doesn't presuppose X." It does not address (b), and does not revisit the selection.
3. Round 2 CONFIRM. The report states it "re-read the round-1 objection as restated in my task input". It received (a) only. It found the relocated criterion sound and explicitly endorsed the relocation.

Argument (b) was never adjudicated. The selection criterion moved between rounds and the reviewer followed it.

Why it matters: a gate whose second round can be steered by paraphrase cannot reliably hold; it is invisible from the verdicts (REFUTE then CONFIRM reads as "resolved"); it applies to every consuming repo using the design gate.

## Scope

1. Round-N skeptic receives every prior `skeptic-design-*.md` verbatim (path and full contents), not an orchestrator summary. The orchestrator may add context but may not substitute for the report.
2. Round-N skeptic must map each prior change request to resolved / unresolved, quoting it, before issuing a verdict. An unaddressed prior argument is itself grounds for REFUTE.
3. Flag criterion drift. If the selection criterion or axis stated in the design artifacts changed between rounds, the skeptic must name the change and rule on whether it is legitimate refinement or substitution.

## Acceptance criteria

- A round-2 skeptic's task input contains the round-1 report's full text.
- A round-2 report enumerates every round-1 change request with an explicit disposition.
- A revision that rebuts one of two objections and ignores the other cannot reach CONFIRM without the skeptic stating why the ignored one no longer applies.

## Related, smaller: duplicate event emission (not an acceptance criterion)

The same run emitted `verdict REFUTE` twice, five seconds apart, for a single skeptic report. A prior run emitted `escalation.raised` twice for one question. Suggested: deduplicate at emit time.

Note from premise validation: repeated `verdict` events are now treated as repeats at read time (openspec/specs/emit-write-status).
