# Trial: the measure's count beside the daemon

## Does the sentence hold?

> The measure's count of the tasks the store holds answers with that count while the daemon runs beside it in the same process.

**No.** The search is `broken`. While the daemon is inside a write transaction that has given way, the count does not answer: it throws
`AsyncFiberError: An asynchronous Effect was executed with Effect.runSync`.

Why, in the code:

- `tasksIn` (`tools/store-measure/served.ts:79`) counts through `taskRowsCounted` (`packages/agent-orchestrator/testing.ts:1510`), which
  runs its query with `Effect.runSync`.
- The process keeps one client per store file (`keyspaceAt`), and its connection has one permit, held for a whole transaction.
- Effect makes a fiber give way every 2,048 operations, inside a transaction too. The count then has to wait for the permit, and
  `runSync` cannot wait, so it throws.
- `tools/store-measure/daemon.ts:465` (`countedRuns`) makes this call while `up` runs in the same process.

**The order can happen in production.** I followed the trace against the code, then ran it with no search and no wrapper, in a throwaway test: the real
`taskStoreOps(...).mark` of 200 tasks, with `tasksIn` called in a loop beside it. All 3 counts made during the marking threw the same
error; the count after it answered 200. I did not run the whole measure (`start.ts`, `warm.ts`) to see it fail there.

A likely fix is to run the count with `Effect.runPromise`, so that it waits (the control below). I did not make it: the source is
unchanged.

## The last report of the search, word for word

First test, 2 tasks held:

```text
broken, with 1 forced switch: the count did not answer: AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
  1. daemon starts, calls tx.all, tx.run, tx.run, tx.run  (measure could go)
  2. measure starts  (forced; daemon could go)
  3. daemon goes on from a yield after tx.run, calls tx.all, tx.run, tx.run
  4. daemon goes on from a yield after tx.run, calls tx.run, tx.run, tx.run
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 12 steps (41 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: measure in 1 order, at first AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
```

Second test, 200 tasks held, at Effect's own budget:

```text
broken, with 1 forced switch: the count did not answer: AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
  1. daemon starts, calls tx.all, tx.run, tx.run, tx.run, tx.all, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run  (measure could go)
  2. measure starts  (forced; daemon could go)
  3. daemon goes on from tx.run, calls tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run
  4. daemon goes on from tx.run, calls tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run
  5. daemon goes on from tx.run, calls tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run, tx.run
  budgets: broken at 2048 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 15 steps (141 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: measure in 1 order, at first AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
```

## The command

From `packages/agent-orchestrator`:

```sh
npx vitest run test/measured-count.test.ts
```

The world is `packages/agent-orchestrator/test/measured-count.test.ts`. **Both its tests fail, on purpose**: they state the sentence, so
the package's suite stays red until the source is fixed.

## What the skill asks to be reported

- **Actors.** `daemon`: the engine's own task writes (`taskEventRows`), which file one task, append its next entry, then mark every task settled in one
  transaction. `measure`: the real `tasksIn`.
- **Scenario.** A store on disk that already holds 2 tasks (first test) or 200 (second). The count must answer the number held before,
  or one more.
- **Tried.** 3 orders in each test, 1 forced switch allowed; the search stops at the first broken order.
- **Budgets.** Broken at 256 in the first test, so 64, 16 and 4 were not tried. Broken at 2,048 in the second, the only one asked.
- **Seen `broken`**, on the unchanged code, as above.
- **Control.** In a throwaway copy, I ran the count with `Effect.runPromise` instead. It was `explored` at 256, 64, 16 and 4 (4, 9, 15 and 22
  orders) and at 2,048 (5 orders). So the synchronous run is what breaks the world. `explored` is not a proof.
- **Taken to wait.** None in the reports above. In the control, `measure` was taken to wait in 2, 7, 13 and 20 orders, and in 3 at 2,048: it waits for
  the connection's permit, which is a lock.
- **Waits.** The daemon's statements, inside its transactions and out, are wrapped, and the trace shows it going on from them and from
  its yields. Two waits of the count are not wrapped: the connection's permit, and its `await import` of its reader.
- **A fault of my world, fixed.** The first run was `stuck`, because that import's first load took longer than the patience of 200 ms. The test now
  calls the count once before the search. The import comes before the count reads anything.
- **Left out.** The rest of the daemon (`up`) and its other writers; the first opening of the store's file, which has a lock of its own
  that a `runSync` might also meet; the import of old journals; tasks still kept as files in `ae/tasks`, the other half of the count;
  what happens inside a statement; other processes; kills.
- **The search is experimental**: its functions and types may change in any release.

## Checks

- `npx vp check` on the new file: clean.
- Nine test files that read the tests or the package's rules pass: `words`, `boundary`, `contract` and `root-given` in the orchestrator;
  `test-rules`, `test-kit`, `suite`, `comments` and `names` in the guards.
- Not run: the whole `npm test`, `npm run rules`, and `npm run check` over the repository.
