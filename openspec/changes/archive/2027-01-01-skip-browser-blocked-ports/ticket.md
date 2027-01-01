# CON-230: A worktree's dev server never gets a port that browsers refuse

## Description

Every dev server port that setup gives a worktree can be opened in Chromium and Firefox.

**Why:** Setup works the port out from the ticket number, and some results are on the browsers' fixed list of blocked ports. The page then fails with ERR_UNSAFE_PORT and the UI review cannot load it. Reported in HEL-1233 (got 6665) and HEL-1235 (got 6667); read from code at 6b921362.

## Done when

* No ticket id gives a frontend or backend port that is on the browsers' blocked list, with the default port bases and with configured ones. (fails today)
* The same ticket id still gives the same ports every time.
* A ticket whose ports were fine before keeps exactly those ports.

## Must not

* Move a blocked port onto one that a ticket with a nearby number gets, because those run at the same time.
* Change how a port that is already in use is handled.

## Agent notes (not binding, may be stale)

`core/scripts/setup-worktree.sh` derives the ports; `derivePorts()` in `lib/ui/screens/launchplan.js` repeats the arithmetic until CON-345 removes the dashboard. The list is Chromium's `kRestrictedPorts` in `net/base/port_util.cc`. A fixed large step for blocked ports only would keep them away from neighbours.
