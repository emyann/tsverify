# Trial: what a watch of the runs in a state says

> A watch of the runs in a state says ADDED for a run it holds that the watcher was not sent, and MODIFIED only for a run the watcher was sent.

## Does it hold?

**No.** The real code breaks it. A run that was made before the watch opened, and that moves into the watched state while the watch is
open, is sent as MODIFIED. The watcher was never sent that run, so it should have been ADDED.

The cause is in `framesOfChanges`, `apps/api/src/watch/watch.ts:363`. The frame's type is `change.change`, which says whether the run was
*created* since the last revision replayed. It does not say whether this watcher was sent the run. The function has that answer
(`known`, and `sentBefore` at line 354) but uses it only to decide on DELETED.

The order can happen in production, and it is no rare race: a watch of `status.state=inFlight` is open, a person approves a run that was
waiting, and the run controller records its new state. A client that ignores a MODIFIED for an object it does not hold would miss the run.

The source is not changed, so **the new test fails, and will until the code is fixed**.

## The last report of the search, word for word

```
broken, with 1 forced switch: moving was sent MODIFIED and the watcher was never sent it: ADDED held, BOOKMARK, MODIFIED moving
  1. person starts, calls person.approve  (watcher, controller could go)
  2. person goes on from person.approve  (watcher, controller could go)
  3. watcher starts, calls store.ask  (controller could go)
  4. watcher goes on from store.ask, calls store.ask  (controller could go)
  5. watcher goes on from store.ask, calls runs.list  (controller could go)
  6. controller starts, calls controller.pass  (forced; watcher could go)
  7. controller goes on from controller.pass  (watcher could go)
  8. watcher goes on from runs.list, calls store.ask
  9. watcher goes on from store.ask, calls store.ask
  10. watcher goes on from store.ask, calls runs.list
  11. watcher goes on from runs.list, calls beat.wait
  12. watcher goes on from beat.wait, calls store.ask
  13. watcher goes on from store.ask, calls beat.wait
  14. watcher goes on from beat.wait, calls store.ask
  15. watcher goes on from store.ask
  tried: 28 orders, 6 with no forced switch, 22 with 1 forced switch; 380 steps (2000 ms)
  limits: 1 forced switch, 10000 orders, 110000 ms, 100000 steps an order, patience 10000 ms
```

In step 5 the watch reads its first list, before the controller's pass; in step 10 it reads the list again, now with `moving` in it.
The test's failure prints `NotExplored: ` before this report.

## The command

```
cd apps/api && npx vitest run test/watch-orders.test.ts
```

## What the skill asks to report

- **Verdict**: `broken`, at the first order that broke the sentence. The orders after it were not tried.
- **Actors**: `watcher` opens a watch of `/api/runs?watch=true&fieldSelector=status.state=inFlight` and reads it to its end; `person`
  approves the run `moving`; `controller` makes one pass, which records the runs' states.
- **Scenario**: `held` is in flight from the start and `moving` waits at its gate. Each order has a store and an app of its own. The watch,
  the list, the approval and the controller's pass are the real code.
- **Orders tried**: 28, of which 6 with no forced switch and 22 with 1. One forced switch was allowed.
- **`taken to wait`**: no such line in any report. `patience` was raised to 10,000 ms.
- **The waits wrapped, and how that was seen**: the watch's reads of the head and of the replay (`store.ask`), its reads of the list
  (`runs.list`) and its beat (`beat.wait`); the approval; the pass. With an invariant that returns "look", and each actor listed first in
  turn, each of these had a step that `goes on from` it. Only the watch's first beat reads the head and nothing more in those orders; the
  replay and the second list read are steps 9 and 10 above.
- **Whether the world can tell right from wrong**: seen on temporary copies of `watch.ts`, since deleted.
  - A corrected copy (ADDED where the run is not in `known`, else MODIFIED) was `explored`: 66 orders, 6 with no forced switch and 60 with
    1, 918 steps. That is not a proof.
  - A copy that sends nothing for a run it had not sent was `broken` by the other half of the sentence: "moving is held by the list the
    watch read and was never said".
  - These ran while the test was in `src/watch/`. It then moved to `test/`, because a rule of the repository refuses an import of
    tsverify under `src/`; only its imports and a comment changed, and the search on the real code was run again after.
- **What the world replaces**: the clock of the watch. Two beats are answered, then the watch is interrupted; the 30 s bookmark never comes.
- **What it leaves out**:
  - a watch resumed from a `resourceVersion`, which goes through the same function and was not run;
  - other states, a run leaving the state, and a run created or deleted while the watch is open;
  - more than one controller pass, more than one watcher, and other processes;
  - what happens inside a wrapped call: a list read, an approval and a pass are one step each;
  - the writes to the stream and the reading of the list's body, which are not wrapped, and the scheduling of Effect's own fibers;
  - kills.
- The search is **experimental**: its functions may change in any release of tsverify.

## Other checks

`npm run check` and `npm run rules` pass with the new file. The whole suite (`npm test`) was not run.
