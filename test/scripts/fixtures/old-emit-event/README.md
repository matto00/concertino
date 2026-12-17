# Frozen older emit-event.sh (CON-216)

`emit-event.sh` and the one file it sources (`lib/auditor-lease.sh`) are
copied byte for byte from commit a82d670 (`git show a82d670:core/scripts/...`).
That is the script a consuming repo (helio) still has rendered. It has no
`now-ms.sh` (it falls back to whole seconds) and none of the CON-216 waiter
changes.

Do not edit these files. `test/answer-targets-old-render.test.js` runs the
new `concertino answer` against them.
