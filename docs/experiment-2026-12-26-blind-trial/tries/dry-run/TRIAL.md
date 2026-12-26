# Trial: an answer to a duty

## Does the sentence hold?

> A program's answer to one asking of a duty never settles another asking, and an answer accepted as True leaves that duty done.

**No, as far as I could tell: both halves are `broken` in the search.** One caveat matters. The orders below appear when a fiber gives
way every 512 operations or fewer. At Effect's default, 2048, I did not see them in the real code by itself (*What was tried at 2048*).

The cause is in `packages/agent-orchestrator/src/condition/duty.verb.ts`. `dutyAnswered` reads the duty and judges the answer's `try`
(`dutyWriteRefusal`), then writes with a separate call, `door.duties.answer(id, name, {...})`, which does not carry the `try`. The
write's transaction (`src/runs/duties.store.ts`) therefore cannot tell that the duty has moved. If the pass of a run that goes on again
(`setUp`, `src/setup/setup.verb.ts`) opens and asks duties between the two:

1. **Another asking is settled.** The answer to asking 1 of `cache` is written on asking 2, which reads done though nobody answered it.
2. **An accepted True is lost.** `preview-gone` is opened again and is idle, so the write changes nothing. The call still succeeds
   instead of being refused, and answers `pending` (`NotAsked`).

A likely fix, not made since the source was not to change: judge the asking inside the write's transaction, by handing `answer` the
`try` and refusing `NotAsked` or `OtherTry` there.

## The last report of the search, word for word

The world has three searches. All three reports are from the last run.

An answer to a setup duty, beside a pass that asks again:

```text
NotSwept: broken, with 1 forced switch: program answered asking 1, and cache is done on asking 2
  1. program starts, calls door.runs.exists, door.runs.read, door.duties.of  (pass could go)
  2. pass starts, calls door.runs.exists, door.runs.calledOff, door.duties.reopen  (forced; program could go)
  3. pass goes on from door.duties.reopen  (program could go)
  4. pass goes on from a yield after door.duties.reopen, calls door.duties.ask  (program could go)
  5. pass goes on from door.duties.ask  (program could go)
  6. program goes on from a yield after door.duties.of, calls door.duties.answer
  7. program goes on from door.duties.answer
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 20 steps (81 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: program in 1 order, at first Conflict: cache of r-1 is on asking 2, and this speaks of 1: what was done then may be gone. Do it again, then: nemia condition r-1 cache --status True --try 2.
```

An answer to a teardown duty, beside a pass that opens it again (the last report printed):

```text
NotSwept: broken, with 1 forced switch: program was accepted as True and told pending (NotAsked): preview-gone is idle on asking 1
  1. program starts, calls door.runs.exists, door.runs.read, door.duties.of  (pass could go)
  2. pass starts, calls door.runs.exists, door.runs.calledOff, door.duties.reopen  (forced; program could go)
  3. pass goes on from door.duties.reopen  (program could go)
  4. pass goes on from a yield after door.duties.reopen, calls door.duties.ask  (program could go)
  5. pass goes on from door.duties.ask  (program could go)
  6. program goes on from a yield after door.duties.of, calls door.duties.answer
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 19 steps (45 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: program in 1 order, at first Conflict: Nobody has asked for preview-gone of r-1 yet: it is asked when the ended run gives back what it holds. Read where it stands with nemia get runs/r-1, and write it once it is asked: nemia condition r-1 preview-gone --status True.
```

Two answers to one asking, True and False, with no pass:

```text
explored: no order tried breaks the invariant, which is no proof that none does
  budgets: clean at 256, 64, 16, 4 (operations before a fiber gives way)
    In production a fiber may give way where none of these budgets makes it.
  at 256 operations: 6 orders, 2 with no forced switch, 4 with 1 forced switch; 37 steps (87 ms)
  at 64 operations: 10 orders, 2 with no forced switch, 8 with 1 forced switch; 100 steps (120 ms)
  at 16 operations: 14 orders, 2 with no forced switch, 12 with 1 forced switch; 196 steps (154 ms)
  at 4 operations: 18 orders, 2 with no forced switch, 16 with 1 forced switch; 324 steps (210 ms)
  limits at each budget: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

## The command

From `packages/agent-orchestrator`:

```sh
npx vitest run --silent=false test/duty-answers.world.test.ts
```

It exits 1: 2 tests fail, 1 passes. **The two failures are the finding, and were left failing**, so this package's suite is red with
the file in it until the code is fixed. `--silent=false` prints the passing search's report too.

## What the skill tells to report

- **The word**: `broken` for the first two searches, `explored` for the third, which is not a proof.
- **The actors**: `program`, the real `dutyAnswered`, answering True for asking 1; `pass`, the real `setUp`. In the third search, `done`
  and `failed`, two `dutyAnswered` calls.
- **The scenario**: a run whose optional setup duty `cache` and teardown duty `preview-gone` were each asked once and not answered, and
  which goes on again. The store is the real Run door over SQLite in memory, new for each order.
- **Orders tried**: 3 for each broken search, the breaking one with 1 forced switch. The third tried 6, 10, 14 and 18 orders at 256, 64,
  16 and 4 operations, with at most 1 forced switch.
- **Budgets**: the broken searches stop at 256, so the committed tests did not try 64, 16 and 4. Run one budget at a time in a temporary
  test, since removed, both broke at 512, 256, 64, 16 and 4, were clean at 1024, and at 2048 no actor could step in (`empty`).
- **The waits**: no report has a `taken to wait` line. Every call of the Run door is wrapped (`through('door', ...)`), and its store is
  synchronous (`node:sqlite`), as in production, so a fiber gives way only where Effect makes it. The traces show it: `program goes on
  from a yield after door.duties.of`.
- **Seen broken**: the first two on the code as it is. The third on a bug planted in a stand-in door, where the False answer opened the
  duty again: `done was accepted as True, and cache is idle on asking 1`. Stopped at its first order with each actor first in turn, the
  search showed the actors reach their writes.
- **Left out**: the rest of the pass before and after `setUp`; the teardown sweep; the prune, which also opens setup duties; a second
  process on the store; a kill between writes; two or more forced switches. Files read directly, such as the factory's, are not
  wrapped, and neither is what happens inside a door call.
- **The search is experimental**: tsverify says its functions and types may change in any release.

### What was tried at 2048

- With 1,520 to 1,880 operations of padding put before the answer, both searches break at 2048 in the same way. The code has no
  guard against the order; only where the yield lands keeps it away.
- That padding is artificial. The api starts a new fiber for each answer (`inRequest`, `apps/api/src/layer.ts`), so earlier work of
  the request does not add to its count. Adding factories to the store, up to 40, did not bring the yield into the gap either.
- So I did not show that this happens in production today. It would take more operations before the gap, a wait added inside it, or
  another process writing there, which I did not test.

## Other checks

`npm run check` passes for the whole repository, and so do `test/words.test.ts` and the guards `test-rules`, `comments`, `test-kit` and
`local-paths` on the final test file. I did not run the whole suite. No source file was changed.
