# Frozen older emit-event.sh (CON-216)

`emit-event.sh` and the one file it sources (`lib/auditor-lease.sh`) are
copied byte for byte from commit a82d670 (`git show a82d670:core/scripts/...`).
That is the script a consuming repo can still have rendered. It has no
`now-ms.sh` (it falls back to whole seconds) and it still has the wait modes
that were later removed.

Do not edit these files. `test/verified-flow.test.js` checks that a question
this script raises is still closed by the form hook.
