# CON-337: Fleet pane shows what is up next

## Description

The Claude Code fleet pane lists the queue under the running lanes, in order, with the reason each ticket waits.

**Why:** The owner follows the fleet from this pane and cannot see what will run when a lane opens.

## Acceptance criteria

- An "Up next" list shows ticket, title, state and reason in the same order and with the same states as `concertino queue`.
- It updates by itself when the queue or a run changes.
- An older concertino without a queue, an empty queue and an unreadable queue each show a clear line and not an error.
- Long titles and reasons stay readable at the pane's normal dock width.

## Must not

- Change the queue from the pane.
- Remove the draft-an-answer buttons here. That happens with the old answer paths.

## Notes

- Priority: Medium. Parent: CON-326. Surfaces: ui. Decide: none.
- Night constraint from the driver: an error in the queue part may not take the lanes away (the plugin is read live
  from the main checkout).
