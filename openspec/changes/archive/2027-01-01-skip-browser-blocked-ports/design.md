## Context

`DEV_PORT = frontendBase + teamOffset + ticketNumber`, `BACKEND_PORT = backendBase + teamOffset + ticketNumber`, `teamOffset` 0..259. `derivePorts()` repeats this and a test compares the two.

## Decisions

1. **List = Chromium and Firefox together.** Chromium `net/base/port_util.cc` `kRestrictedPorts` (commit 9fee7940, 2026-11-18) plus Firefox `netwerk/base/nsIOService.cpp` `gBadPortList` (commit 6b5ba8cc, 2026-12-07; the final 0 is a sentinel). Firefox adds 4190 and 6679; 6679 is reachable with the default bases. The union is: 0 1 7 9 11 13 15 17 19 20 21 22 23 25 37 42 43 53 69 77 79 87 95 101 102 103 104 109 110 111 113 115 117 119 123 135 137 139 143 161 179 389 427 465 512 513 514 515 526 530 531 532 540 548 554 556 563 587 601 636 989 990 993 995 1719 1720 1723 2049 3659 4045 4190 5060 5061 6000 6566 6665 6666 6667 6668 6669 6679 6697 10080. It is written as plain data next to a comment naming both sources and dates.
2. **A blocked port moves up by 20000, once; each of the two ports on its own.** Every listed port is at most 10080, so the result (at most 30080) is never listed, is a valid port, and with the default bases is below Linux's ephemeral range (from 32768). A port that is not listed is not touched.
3. **Neighbours.** All moved ports move by the same step, so two moved ports are equal only if the unmoved ones already were. A moved port could meet another ticket's unmoved port only if that port is about 20000 higher: with one base, that is a ticket number about 20000 away. With configured bases it happens when the two bases differ by about 20000, so: **if the two bases differ by 19000 to 21000, the step is 40000 instead** (result at most 50080). For a pair of tickets fewer than 700 numbers apart this closes both cases.
4. **Both copies.** The list and the step are written in bash and in `derivePorts()`. The tracked render `scripts/concertino/setup-worktree.sh` gets the same change, by hand or by the project's render step run inside the worktree only.
5. **Testing.** Creating a worktree per ticket is too slow for a wide range. The test runs the script's own port arithmetic (cut out of the script between two marker comments) over thousands of ticket numbers, several prefixes and several base pairs, and compares it with `derivePorts()`; it also checks the old formula's result is kept wherever it was not listed.

## Risks

- A browser can lengthen its list later. The comment names the sources and dates so it can be compared.
- A ticket that was on a listed port gets a new port when its setup is run again. That is the fix; `cleanup.sh` takes the ports as arguments, and a re-run of setup writes the new ports to `run.start` and to its `READY` lines.
