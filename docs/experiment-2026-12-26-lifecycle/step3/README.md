# Step 3: three bugs through the public entry for Effect

**Date:** 26 December 2026. The pilot and step 2 drove Nemia by checkers of their own. This pass drives the same three cases through
`@emyann/tsverify/lifecycle/effect`, packed by `npm pack` and unpacked into a copy of each commit, as a project installs it. No line of
Nemia was changed, on any commit. All six lock effect 4.1.5.

| Case | Buggy commit | Fixed commit |
| --- | --- | --- |
| teardown: a sweep's mark goes over a retry | `ef3a0293ca` | `116bf7fb5e` |
| duty: an answer is checked against one asking and written on the next | `4c8d78975f` | `e30b6c8a7e` |
| gate: a retry is taken after the landing it would undo | `8d9690366d` | `46bd53377b` |

## At the default budgets: 256, 64, 16, 4, one forced switch

| Run | Verdict | Orders | Steps | Sweep | Wall | Peak memory |
| --- | --- | --- | --- | --- | --- | --- |
| teardown, buggy | broken at 256, one switch | 6 | 52 | 2.7 s | 23.2 s \* | 642 MB \* |
| teardown, fixed | **broken at 256, one switch** | 11 | 106 | 4.0 s | 37.9 s \* | 795 MB \* |
| duty, buggy | broken at 256, one switch | 4 | 23 | 1.8 s | 11.1 s | 480 MB |
| duty, fixed | explored | 6, 9, 11, 13 | 407 | 8.5 s | 17.0 s | 575 MB |
| gate, buggy | broken at 256, no forced switch | 1 | 24 | 1.7 s | 10.1 s | 468 MB |
| gate, fixed | **broken at 256, one switch** | 47 | 1008 | 29.3 s | 37.5 s | 502 MB |
| gate, fixed, `switches: 0` | explored | 6 at each | 1020 | 16.0 s | 19.3 s | 497 MB |

\* The whole process, which ran the sweeps of the next table too. Wall time and peak memory are `/usr/bin/time` of the Vitest run, one
run at a time, `patience` at 2000 ms since these worlds run git. No actor was taken to wait in any run, and no call was made by no actor.

## Budget by budget

A sweep stops at the first budget that breaks, so the others were swept alone. The number is of orders run; every finding took one
forced switch.

| Run | 2048 | 1024 | 512 | 256 | 64 | 16 | 4 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| teardown, buggy | broken, 5 | | | broken, 6 | broken, 10 | broken, 15 | broken, 16 |
| teardown, fixed | clean, 6 | clean, 6 | clean, 7 | broken, 11 | broken, 14 | broken, 21 | broken, 26 |
| duty, buggy | clean, 4 | | | broken, 4 | broken, 5 | broken, 6 | broken, 8 |

So the duty bug needs the automatic yield moved, and the teardown bug does not. The defaults stay as they were proposed: each of the
four finds both. A sweep can still miss a window: 512 is clean on teardown's fix, where 256 finds a race, and the pilot saw 512 and
128 miss that race on Nemia's main.

## What the fixes still show

**Teardown's fix.** The bug that was reviewed is gone: at 2048, 1024 and 512 the fix is clean and the buggy commit is not. At 256 the
sweep finds the lost retry the pilot reported on Nemia's main (`../pilot/result-main.md`), which Nemia has filed as the card
`run-core-a-retry-is-never-lo-sny1`. The retry reads the run, gives way, and writes its ask after the sweep's mark:

```text
  1. retry starts, calls door.runs.read  (sweep could go)
  2. sweep starts, calls door.runs.teardownDue, door.runs.ended  (forced; retry could go)
  ...
  8. sweep goes on from a yield after door.runs.prune, calls door.runs.pruned, door.runs.keepBeside, door.runs.pruned, door.runs.prune  (retry could go)
  9. sweep goes on from door.runs.prune, calls door.runs.ended, door.runs.keptBeside, door.runs.looked  (retry could go)
  10. sweep goes on from door.runs.looked  (retry could go)
  11. retry goes on from a yield after door.runs.read, calls door.asks.read, door.asks.write
  12. retry goes on from door.asks.write
```

At 16 and 4 the order it reports is another one. The sweep reads its mark, the retry runs whole and takes the mark back, and the sweep
then marks the run again:

```text
  19. sweep goes on from a yield after door.runs.keepBeside, calls door.runs.pruned  (retry could go)
  20. retry starts  (forced; sweep could go)
  ...
  25. retry goes on from a yield after door.asks.read, calls door.asks.write  (sweep could go)
  26. retry goes on from door.asks.write  (sweep could go)
  27. sweep goes on from door.runs.pruned, calls door.runs.prune
```

**This second order was read in the trace and not checked against Nemia's code**: whether production can reach it is not known.

**The gate's fix.** With no forced switch it is clean. With one, the retry reads the run before the landing and is written after it:
the order step 2 had already found there, true on Nemia's main too.

## Running it

```sh
npm pack --pack-destination <folder>
docs/experiment-2026-12-26-lifecycle/step3/run.sh <clone of emyann/nemia, installed> <folder>/emyann-tsverify-<version>.tgz <work folder> duty buggy
```

The clone is only read. The work folder gets a light copy of the commit, its packages linked from the clone's, and has to be on a disk,
outside both repositories. Run one case at a time. `BUDGETS="256,64,16,4 2048"` makes two sweeps, `SWITCHES=0` sets the limit and `TAG`
names the output.

`shared.ts` is what the worlds share. The worlds are those of the two passes before with their gates taken out, since nothing has to be
declared: `teardown-world.ts`, `duty-world.ts` and `gate-world.ts`.
