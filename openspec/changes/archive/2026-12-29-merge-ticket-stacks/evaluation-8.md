## Evaluation Report — EVAL_CYCLES=2 (evaluation-8.md)

Reviewed head: `567b7cbc6c144e1825447e060d62d886b656f69a`, base `bc665739124b95dcf88966cb99233132a7e54cad` (now the tip of `origin/main`). Scope: the diff since `277e82f`.

### Phase 1: Spec Review — PASS

- The first three notes of evaluation-7.md are done: the role sentence with case D29, the suite name in design.md, and "last offer of the delivery" in D5 and the spec scenario. The fourth is done by the merge.
- No merge script and no rendered copy changed.

### Phase 2: Code Review — PASS

**Gates**
- Full run, read from `npm-test-ec05c27.log`: node 4943 pass, 0 fail, 0 skipped; all 70 shell suites are in it and none reports a failure; last line `exit 0`. After `ec05c27` only the two warning texts and `openspec/` changed.
- Own run in the foreground: `stack-review` 720/0. `openspec validate` passes. The rendered copies equal `core/scripts` apart from the header line.

**The merge.** It has no hand edits: git's own merge of the two parents gives the same result. `skills/concertino-fleet-driver/SKILL.md` is the only file both sides changed. It keeps main's queue text whole; the diff to main is our one paragraph.

**The warning against `lib/queue/state.js`** (I called its functions on made-up event lists; nothing was written)

| Ticket | What `queue` shows |
| --- | --- |
| offered 1 hour ago | `running`, takes a lane |
| offered 13 hours ago | `running`, takes no lane, and is told to mark it `abandoned-stale` if dead |
| marked `abandoned-stale` | `ready`, so `queue next` could dispatch it again |
| marked, then offered again | still `ready` |
| landed and cleaned up | `landed` |

So each statement of the skill text is right: running, 12 hours for the lane, do not mark it, a new offer changes nothing. `--hold` exists and turns such an entry into `held`. The offer does still count after `abandoned-stale`: the stack scripts end a delivery only at `delivered`.

**Do the two sides disturb each other?** No.
- The queue keeps `queue.json`, a log and a lock directly under `.concertino/`. The stack scripts read only `runs/`, and there only `STACK-<n>` and the members' folders.
- The queue writes no run events. Our events are unknown kinds to it, and only count as activity.
- A stack run shows as a `running` lane of its own, which is right.
- The commands do not overlap: `concertino queue` is new, and stacks have none.

### Phase 3: UI Review — N/A

### Overall: PASS

### Change Requests

None.

### Non-blocking Suggestions

1. (low) `docs/ticket-stacks.md`: "still shows it as `running` for 12 hours" is not exact. It stays `running`; after 12 hours it only stops counting as a busy lane. From then on `queue` itself suggests `abandoned-stale`, which is when the warning matters most. Better: "`concertino queue` still shows it as `running`, and after 12 hours suggests marking it `abandoned-stale`. Do not (...)".
2. (low, for the queue follow-up) A closed stack whose run was not cleaned up also shows as `running` and takes a lane for 12 hours. Role step 3 says how to remove it.
