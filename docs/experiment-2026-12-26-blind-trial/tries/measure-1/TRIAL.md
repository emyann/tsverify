# Trial: the measure's count of the tasks beside the daemon

> The measure's count of the tasks the store holds answers with that count while the daemon runs beside it in the same process.

## Does it hold?

**No.** The search came back `broken`. When the daemon's fiber gives way inside a keyspace transaction, the count throws
`AsyncFiberError: An asynchronous Effect was executed with Effect.runSync` instead of answering. I never saw it answer a wrong number.

Why, read from the code against the trace:

- A transaction holds the keyspace client's only permit until it commits (`makeSqliteAcquirers`, `effect/src/sql/SqlClient.ts`), and
  `keyspaceAt` keeps one client per file per process, so the daemon and the measure share it.
- The daemon's definition sweep (`indexSweep`) writes all its rows in one transaction, on an ordinary fiber that Effect makes give way
  every 2,048 operations.
- `tasksIn` (`tools/store-measure/served.ts:79`) calls `taskRowsCounted` (`packages/agent-orchestrator/testing.ts:1510`), which reads by
  `Effect.runSync`. It has to wait for the permit, and `runSync` cannot wait, so it throws.
- `countedRuns` (`tools/store-measure/daemon.ts`) makes this call in the daemon's own process.

## Which case is it: can it happen in production?

Yes, but only when a sweep has a lot to write. I ran the real sweep and the real `tasksIn` with nothing wrapped and Effect's default
budget, asking for the count once per event loop turn (a scratch test, since deleted):

| Agents in the library | Sweep | Rows written | Counts answered | Counts that threw |
| --- | --- | --- | --- | --- |
| 3 | first | 12 | 1 | 0 |
| 100 | first | 109 | 1 | 6 |
| 1000 | first | 1009 | 11 | 52 |
| 100 | second, nothing changed | 0 | 1 | 0 |
| 1000 | second, nothing changed | 0 | 1 | 0 |

So a small store, or one whose index is up to date, did not show it. I did not start the whole daemon (`up`) or run the measure
end to end, so I have not seen it fail there.

## The last report of the search, word for word

```
NotSwept: broken, with 1 forced switch: the count did not answer: AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
  1. daemon starts, calls sql.statement, sql.statement  (measure could go)
  2. measure starts  (forced; daemon could go)
  3. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement
  4. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  5. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  6. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  7. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  8. daemon goes on from sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  9. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  10. daemon goes on from sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  11. daemon goes on from a yield after sql.statement, calls sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement, sql.statement
  12. daemon goes on from a yield after sql.statement, calls sql.statement
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 36 steps (74 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: measure in 1 order, at first AsyncFiberError: An asynchronous Effect was executed with Effect.runSync
```

## The command

```
cd packages/agent-orchestrator && npx vitest run test/tasks-counted.test.ts
```

**This test fails today, on purpose**: it states the sentence, and the source was not to be changed. The package's suite is red while
it is there and the code is as it is.

## What the skill tells me to report

- **Verdict**: `broken`, with 1 forced switch. The invariant was not loosened.
- **Actors**: `daemon`, one real `indexSweep`; `measure`, one real `tasksIn`.
- **Scenario**: a fresh store per order, its keyspace already open, 3 tasks filed, 3 library agents not yet indexed. The sweep files no
  task, so the right count is always 3.
- **Tried**: 3 orders (2 with no forced switch, 1 with 1), with 1 forced switch allowed.
- **Budgets**: broken at 256, so 64, 16 and 4 were not tried. A separate search at 2,048, Effect's default, was `broken` with the same
  error, so the finding does not need the automatic yield moved. That search's statement hook adds operations of its own; the table above has none.
- **Taken to wait**: the report has no such line.
- **Is each wait wrapped, and seen to wait?** Each SQL statement of the sweep is wrapped, through Effect SQL's `CurrentTransformer`, and
  the trace shows the daemon held at yields between them. Not wrapped: the wait for the client's permit (in the count it is the failure
  itself), and `tasksIn`'s dynamic `import`.
- **An earlier version of this world was `explored`, and wrong.** It wrapped only the door the sweep reads agents by. The search holds a
  fiber at a yield only if a wrapped call comes next, and there was none inside the transaction, so it passed at 256, 64, 16 and 4 while
  the plain run was already failing. That is why the statements are wrapped.
- **Left out**: every other fiber of the daemon (passes, compaction, the other sweeps), the store's first open, the `ae/tasks` folder half of the count (absent
  here), other processes, and what SQLite does inside a statement. Compaction also uses a transaction, so it may do the same; I did not try it.
- **The search is experimental**: its functions and types may change in any release.

## Checks

- `vp check` on the new test: clean. `words`, `boundary`, `comments` and `test-rules` tests pass with it. The whole suite was not run.
- No source was changed and nothing was committed.
