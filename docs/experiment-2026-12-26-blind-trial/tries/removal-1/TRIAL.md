# Trial b1: a pass over the runs' statuses, and a run removed under it

The sentence: *A pass that writes the runs' statuses writes nothing back for a run that has been removed, and still writes the status of
every other run.*

## Does it hold?

**No.** The world came back `broken`, on the second half.

- **"writes nothing back for a run that has been removed"**: not seen broken. In the broken order the pass tries to write the removed run
  back, but the database refuses it and the transaction is rolled back. The search stops at its first broken order, so this half was not
  searched further on the code as it is.
- **"still writes the status of every other run"**: broken. If one run is removed between the pass's read and its write, the pass fails and
  **no** run in it gets its status.

Why, in `packages/agent-orchestrator/src/run-status/run-status.store.ts`, `runStatusesWritten`:

1. It reads which runs have a row (line 68), outside the transaction it writes in (line 82).
2. The run is removed in between, by `runs.forget`, which `nemia delete runs` calls.
3. `runPut` (line 85) finds no row and makes a create of the write. A status write carries no record, so SQLite refuses it:
   `NOT NULL constraint failed: runs.doc`.
4. Only `KeyRefused` is caught (line 91). This is a `SqlError`, so the pass fails and the whole transaction is rolled back.

A run already gone before the read is passed over correctly; the existing tests cover that case only.

**Can it happen in production?** Yes, in one process, but only in a large pass. The removal gets in where Effect makes the pass's fiber give
way, every 2,048 operations by default. I ran the same world at that budget in temporary copies: 60 and 400 runs in one pass were clean;
900, 2,000 and 3,000 were broken. The committed world has three runs and uses smaller budgets to reach the same place. By reading only, not
run: a removal from another process could get in between the read and the write at any size.

**What it costs in the daemon** (read, not run): `recorded` in `src/tick/reconcile.verb.ts` catches the failure, logs "the runs' observed
status was not recorded on this pass" and goes on. So the daemon survives, but that batch's statuses are not written on that pass. I did not
check when a later pass writes them.

**A fix, not made**, since the source was not to change: look for the row inside the transaction and skip the run and its labels where it is
gone. `runPutIfThere` in `src/runs/rows.store.ts` already does this for the row. On a temporary copy of the writer with such a check, the
same world passed.

## The last report of the search

```text
NotSwept: broken, with 1 forced switch: aaaa and cccc stayed and got no status; the pass failed: effect/sql/SqlError: Failed to execute statement
  1. pass starts, calls keyspace.rows.all  (removal could go)
  2. removal starts, calls keyspace.within  (forced; pass could go)
  3. removal goes on from keyspace.within  (pass could go)
  4. pass goes on from a yield after keyspace.rows.all, calls keyspace.within
  5. pass goes on from keyspace.within
  budgets: broken at 64; clean at 256; not tried: 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 15 steps (69 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: pass in 1 order, at first effect/sql/SqlError: Failed to execute statement
```

## The command

```sh
cd packages/agent-orchestrator && npx vitest run src/run-status/run-status-removed.test.ts
```

It exits 1. **The test is red on purpose and will turn the package's suite red** until the writer is fixed.

## What the skill asks to report

- **Actors**: `pass`, the real `runStatusesWritten` over all three runs, and `removal`, the real `runs.forget` of one of them.
- **Scenario**: runs `aaaa`, `bbbb` and `cccc` have rows and no status yet, in a new keyspace file for each order. The pass has judged all
  three; `bbbb` is removed.
- **Tried**: 3 orders, at most 1 forced switch, stopped at the first broken one.
- **Budgets**: broken at 64, clean at 256, 16 and 4 not tried. With only three runs, no actor could step in at 2,048 (`empty`); the larger
  runs at 2,048 are above.
- **`taken to wait`**: no such line in the last report. Some temporary 2,000 and 3,000 run searches warned that calls were slower than
  `patience`, so orders around those calls may be untried. They were already broken.
- **The waits**: every method of the keyspace object is wrapped, so both actors' calls go through it. I stopped the search at its first
  order with each actor listed first. The pass went on from a yield after `keyspace.rows.all`, and both actors from `keyspace.within`.
- **Seen `broken`**: yes, on the real code, unchanged.
- **Wrapped in place**: the keyspace is not a service that can be handed in, so the world wraps the object the code keeps for its file.
- **Left out**:
  - the rest of the pass (judging the runs, the tick, later passes) and the rest of `nemia delete runs`;
  - what happens inside `keyspace.within`, which is one step here;
  - a removal from another process;
  - kills, which were not searched.
- **The search is experimental**: its functions and types may change in any release of tsverify.

## Checks

The new test passes the format, lint and type check. The orchestrator's `words` and `boundary` tests, the status store's own tests, and the
guards' `test-rules`, `test-kit`, `comments`, `suite` and `names` tests pass. I did not run the whole suite. No source file was changed.
