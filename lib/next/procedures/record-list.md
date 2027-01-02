# Apply the Fix before merge list

The design review confirmed the plan and listed `record` findings.

1. Read `inputs.report`. Make exactly the edits under `Fix before merge`, once.
2. Write nothing else: no other file, no code. A change beyond what a `record` finding may name sends the plan to another design review.
3. Record: `scripts/concertino/emit-event.sh evidence ticket=<TICKET> role=orchestrator ref=<inputs.report> label=step-record-list`
