# Trial: a pass that writes the runs' statuses, and a run removed under it

> A pass that writes the runs' statuses writes nothing back for a run that has been removed, and still writes the status of every other run.

## Does it hold?

**No.** The first half held in every order tried: nothing of the removed run came back. The second half breaks: when a run is removed
between the pass's read and its write, the pass fails and writes **no** run's status.

`runStatusesWritten` (`packages/agent-orchestrator/src/run-status/run-status.store.ts`) works in two steps:

1. It reads which observed runs have a row, outside any transaction, and passes over those with none (line 75).
2. It then opens one transaction and calls `runPut` for each run to write (line 85). It does not check again that the row is there.

If a run goes between the two, `runPut` finds no row and turns the write into a `create`
(`packages/agent-orchestrator/src/runs/rows.store.ts`, line 83 on). A status write has no `doc`, so SQLite refuses the insert:
`NOT NULL constraint failed: runs.doc`. That constraint is all that stops the removed run coming back. The error is a defect, not a
`KeyRefused`, so it is not caught there, and the whole transaction is rolled back with every other run's status in it.

From reading, not from running: the run controller catches the failure, logs "the runs' observed status was not recorded on this pass"
and goes on (`packages/agent-orchestrator/src/tick/reconcile.verb.ts`, line 125). The other runs' rows would then stay stale until a
later pass takes those runs again.

The source is not changed. `runPutIfThere`, in `rows.store.ts`, checks the row inside the transaction and looks like the fix (see
"Was it seen broken, and clean" below). The labels must be skipped with it.

## The last report of the search, word for word

```text
NotSwept: broken, with 1 forced switch: no status was written for r-before, r-other; the pass failed: effect/sql/SqlError: Failed to execute statement
  1. pass starts, calls keyspace.rows.all  (person could go)
  2. person starts, calls keyspace.within  (forced; pass could go)
  3. person goes on from keyspace.within  (pass could go)
  4. pass goes on from keyspace.rows.all, calls keyspace.within
  5. pass goes on from keyspace.within
  budgets: broken at 64; clean at 256; not tried: 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 15 steps (36 ms)
  limits: 1 forced switch, 10000 orders, 25000 ms, 100000 steps an order, patience 200 ms
  ended in an error: pass in 1 order, at first effect/sql/SqlError: Failed to execute statement
```

## The command that runs the world

From `packages/agent-orchestrator`:

```sh
npx vitest run test/run-status-removed.test.ts
```

The world is `packages/agent-orchestrator/test/run-status-removed.test.ts`. **It fails today, on purpose**, because the code breaks the
sentence, so the package's suite is red until the code is fixed.

## What the skill asks to be reported

- **Verdict**: `broken`. The order can happen in production, so it is the code that is wrong, not the world (see "Budgets").
- **Actors**: `pass`, the real `runStatusesWritten`; and `person`, the real removal, the Run door's `runs.forget`.
- **Scenario**: a fresh SQLite store for each order, holding three runs with a row and no status yet. The pass observed all three, and
  the middle one is removed.
- **Tried**: 3 orders at the budget that broke, with 1 forced switch allowed. The search stops at the first break, so 16 and 4 were not
  tried on the code as it is.
- **Budgets**: broken at 64, clean at 256. With three runs the window is only a few operations wide, so it takes a small budget to land
  in it. It is not only a small-budget artefact: in a throwaway copy with 800 other runs the world was also broken at **2048**, Effect's
  own budget, and all 800 statuses were lost. At 2048 it was clean with 50, 150 and 400. In production the pass is part of a longer
  program, so the yield can fall in the window at other sizes too; that was not measured.
- **Waits**: the code between the read and the commit waits on no promise, since `node:sqlite` is synchronous. An actor can be held
  only at Effect's automatic yield, or at a semaphore: the one on opening the keyspace, or the SQLite client's one on transactions. The
  store is the real one, not a stand-in, so it answers at once as production does. I checked with an invariant that always answers
  `"look"`: at 2048 no step `goes on from` a call, and in the trace above the pass is held at `keyspace.rows.all` by the automatic yield.
- **Do the actors meet?** Yes. With `"look"` and each actor listed first in turn, each reached its own `keyspace.within`, the write.
- **`taken to wait`**: no report had that line.
- **Was it seen broken, and clean**: broken on the code as it is. With `runPutIfThere` in place of `runPut`, and the labels skipped for
  a missing row, it was `explored` at 256, 64, 16 and 4 (4, 5, 8 and 8 orders), and at 2048 with 800 other runs. That change was made
  only in memory, by a throwaway test config since deleted; no source file was touched.
- **Left out**:
  - What comes before the write in a real pass (judging the runs, `runStatusesObserved`, the controller), and what comes before
    `runs.forget` in `nemia delete runs` (worktrees, branches, the engine's tasks).
  - What happens inside one wrapped call: a transaction is one step.
  - Another process on the same store file, which can also step in between the read and the transaction. This search runs in one process.
  - Kills. The statuses are written in one SQLite transaction, and `exploreKills` does not see a database's writes.
- **The search is experimental**, and its functions and types may change in any release.

## Checks

- `vp check` passes on the new file.
- `npm run rules` passes (106 files of rules).
- The package's whole suite was not run.
