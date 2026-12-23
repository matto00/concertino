# CON-201: A late timeout write can overwrite a chat-answered escalation, reporting timedOut for an escalation that was answered

## Description

Found by the CON-188 delivery lane; judged non-blocking by both final gates and filed separately at the owner's direction.

Escalation resolution events are append-only and unordered with respect to each other. A concurrent `--wait-only` deadline can write an `escalation.timeout` event after a chat-channel `escalation.answered` has already landed for the same `escalation_id`. Because the history walk takes the later event as the outcome, the escalation is reported as `timedOut: true` even though it was actually answered, through a channel that worked.

This silently corrupts the escalation metrics rather than failing loudly. After CON-188 the events are correlatable by `escalation_id`, so this is detectable (two resolution events sharing one id with the wrong one winning) but not yet corrected. CON-188 restated its AC3 to be per `escalation_id` precisely because an append-only log can legitimately carry two resolution events for one raise and cannot retract either. That makes this case representable; it does not make the history walk interpret it correctly.

Suggested direction: decide the precedence rule explicitly rather than by write order. An `answered` event should almost certainly win over a `timeout` for the same `escalation_id` regardless of which was written last, and the history walk should implement that rule.

## Acceptance criteria

1. For a single `escalation_id` carrying both an `answered` and a `timeout` event, the history walk reports the escalation as answered, independent of the order the two events were written in.
2. A test reproduces the reverse-order case directly (timeout written after answered) and fails before the fix.
3. The genuine timeout case (a raise with only a `timeout` and no `answered`) still reports as timed out.

## Priority

High. Status at pickup: Backlog. Related: CON-188, CON-200, CON-320 (all Done).
