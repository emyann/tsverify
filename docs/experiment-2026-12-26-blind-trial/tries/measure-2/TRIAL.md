# Trial: the count of the tasks beside the daemon

**The sentence does not hold.** While the daemon's fiber is part-way through a transaction, the count (`tasksIn`,
`tools/store-measure/served.ts:79`) answers no number: it throws `AsyncFiberError: An asynchronous Effect was executed with
Effect.runSync`. No source was changed.

## Why

- `tasksIn` calls `taskRowsCounted` (`packages/agent-orchestrator/testing.ts:1510`), which reads by `Effect.runSync`.
- A process keeps one client per store file (`keyspaceAt`), and that client has one connection behind a semaphore, which a transaction
  holds from its start to its commit.
- The daemon's fiber gives way every 2,048 operations, inside a transaction too. If the measure counts there, its read has to wait for
  the semaphore, and `runSync` cannot wait, so it throws.
- The daemon measure does run both in one process: `countedRuns` (`tools/store-measure/daemon.ts:465`) calls `tasksIn` after `up` has
  started. By reading only: `taskDocsOf` and `taskIdsOf`, which the same file calls, read by `runSync` too and look open to the same failure.

## The command

From `packages/agent-orchestrator`:

```sh
npx vitest run test/measure-tasks.world.test.ts
```

It exits 1: both tests fail, on purpose, until the count can wait. The package's suite is red with them.

## The last report of the search, word for word

The last search, 200 settled tasks at Effect's own 2,048 operations:

```text
NotSwept: broken, with 1 forced switch: the count answered no number, it threw: AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
  1. daemon starts, calls tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run  (measure could go)
  2. measure starts  (forced; daemon could go)
  3. daemon goes on from tx.rows.run, calls tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run
  4. daemon goes on from tx.rows.run, calls tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run
  5. daemon goes on from tx.rows.run, calls tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run, tx.rows.run
  6. daemon goes on from a yield after tx.rows.run, calls tx.rows.all, tx.rows.run, tx.rows.run, tx.rows.run
  budgets: broken at 2048 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 16 steps (143 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: measure in 1 order, at first AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
```

The search before it in the same run, 2 settled tasks at the default budgets:

```text
NotSwept: broken, with 1 forced switch: the count answered no number, it threw: AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
  1. daemon starts, calls tx.rows.run, tx.rows.run  (measure could go)
  2. measure starts  (forced; daemon could go)
  3. daemon goes on from a yield after tx.rows.run, calls tx.rows.all, tx.rows.run, tx.rows.run, tx.rows.run
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 9 steps (66 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: measure in 1 order, at first AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
```

## What the skill asks to report

- **Verdict**: `broken`, in both searches.
- **Actors**: `daemon`, one `Effect.runPromise` of the real `taskEventRows` `mark` (the settled marks a pass writes in one transaction)
  and then `append` (a task filed); and `measure`, the real `tasksIn`.
- **Scenario**: a fresh store file holding 2 (or 200) filed tasks. The right count is that number, or one more once the filing commits.
- **Tried**: 3 orders in each search before the break, with 1 forced switch allowed. Budgets: broken at 256 (64, 16 and 4 not tried)
  and broken at 2048. So the finding needs no lowered budget, only a transaction long enough.
- **Can the order happen in production?** Yes. With no search and nothing wrapped, I ran the real `taskStoreOps(...).mark` and called
  `tasksIn` between its turns of the event loop. With 1, 20 and 50 tasks marked it answered its single call; with 200 it threw 3 times
  of 3, and with 2,000, 25 of 25. It answered rightly before and after. A smaller transaction is exposed too, more rarely, since the
  daemon's fiber may reach its 2,048th operation inside it.
- **Can the world come out clean?** Yes. With `tasksIn` swapped for a count of the task rows that waits (`Effect.runPromise`), the same world was
  `explored` at 256, 64, 16, 4 and 2048. That is no proof. Its report took `measure` to wait on something not wrapped, which is
  the connection's semaphore. I did not raise `patience` and search again. Both of these checks were temporary files, now removed.
- **Waits**: the daemon's statements are synchronous SQLite calls, so they are not made to answer with a promise. Its places to step in are the
  fiber's own yields, seen in the trace. `tasksIn` also awaits a dynamic `import`, which is not wrapped, so orders around it are untried.
- **Left out**: the whole daemon (`up`), its other writes, the api's reads, the opening of the store file, the journals of the `ae`
  folder (absent here, so counted as none), and other processes. The full daemon measure was not run, so how often it fails there is not known.
- The search is experimental.
