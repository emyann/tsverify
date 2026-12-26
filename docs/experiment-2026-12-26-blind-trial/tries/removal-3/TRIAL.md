# Trial: a pass that writes the runs' statuses, beside a removal

> A pass that writes the runs' statuses writes nothing back for a run that has been removed, and still writes the status of every other run.

## Does it hold?

**No. The first half held in every order tried; the second half is broken.**

`runStatusesWritten` (`packages/agent-orchestrator/src/run-status/run-status.store.ts`) reads which runs have a row, and only later opens
the transaction that writes. If a run is removed between the two, `runPut` finds no row and tries to _create_ one from the status columns
alone. SQLite refuses it (`NOT NULL constraint failed: runs.doc`) and the whole transaction rolls back. The removed run is not written back,
but no other run's status in that batch is written either.

The refusal is a defect, not a `KeyRefused`, so the writer's own `catchTag('KeyRefused')` does not take it. By reading, `recorded` in
`src/tick/reconcile.verb.ts` catches it, logs a warning and leaves the statuses to a later pass. The loss should then last until those runs
are reconciled again; I did not run that.

The order can happen in production. It needs Effect's automatic yield, every 2,048 operations, to fall between the read and the
transaction. At that real budget the world breaks with 802, 1,502 and 3,002 observed runs. It came out clean there with 22, 62, 152 and 402.

## The last report of the search

```text
NotSwept: broken, with 1 forced switch: the status of first, last was not written; the pass failed: effect/sql/SqlError: Failed to execute statement
  1. pass starts, calls keyspace.rows.all  (remover could go)
  2. remover starts, calls keyspace.within  (forced; pass could go)
  3. remover goes on from keyspace.within  (pass could go)
  4. pass goes on from keyspace.rows.all, calls keyspace.within
  5. pass goes on from keyspace.within
  budgets: broken at 64; clean at 256; not tried: 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 15 steps (54 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: pass in 1 order, at first effect/sql/SqlError: Failed to execute statement
```

## The command

```sh
cd packages/agent-orchestrator && npx vitest run test/run-status-world.test.ts
```

The test **fails today**, because the sentence does not hold. The package's suite is red with it until the source is fixed. No source was changed.

## What the skill asks to be reported

- **Verdict**: `broken`, read against the code: the order is real, not something only the world allows.
- **Actors**: `pass`, the real `runStatusesWritten`; `remover`, the real Run door's `runs.forget`. Both use one real SQLite store, made
  afresh for each order.
- **Scenario**: three runs, `first`, `removed` and `last`, recorded as `queued` and observed since as `running`, so the pass owes each a write.
- **Tried**: up to 1 forced switch, 3 orders at the budget that broke. Budgets: clean at 256, broken at 64; 16 and 4 not tried, as the
  search stops at the first break.
- **Taken to wait**: no such line in the report.
- **The waits**: the store's calls are wrapped (`keyspace.rows.all`, `keyspace.within`). `node:sqlite` is synchronous, so they answer at once unless
  another fiber holds the client's one-permit lock. I did not make them wait artificially: the steps that `go on from` them at 64 are automatic yields.
  With an invariant that only returns `look`, at 2,048, both actors reach their write whichever is listed first. The wait to open
  the store (`keyspaceAt`, a semaphore) is not wrapped; the store is already open in the world.
- **Seen broken, and on what**: on the code as it is. As a check of the world I ran it on temporary copies of the writer, since deleted:
  - with the row looked up again inside the transaction (`runPutIfThere`) and a missing run skipped whole, labels included, it was
    `explored` at 256, 64, 16 and 4, which is no proof;
  - with `runPutIfThere` but the labels still written, it was `broken`: the removed run's labels came back. A fix must skip both.
- **Left out**:
  - the rest of the pass (judging, building the objects, the catch in `recorded`) and the rest of `nemia delete runs` (worktrees, logs, engine tasks);
  - what happens inside `keyspace.within`: one step here;
  - a removal by another process, a run removed and made again under the same id, and a kill during the write;
  - contention for the client's lock. An attempt to move the 2,048 yield with three runs, by adding operations before the writer, ended
    `empty` each time and shows nothing.
- **How the store is wrapped**: the keyspace is no service, so the world replaces the methods of the process's kept keyspace object in place.
- **The search is experimental**: its functions and types may change in any release.

The world is in `test/`, not beside the store's own test, because `no-shipped-verifier.test.ts` refuses an import of tsverify under `src/`.
`npm run check` and `npm run rules` pass with it; I did not run the whole test suite.
