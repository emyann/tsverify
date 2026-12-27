# Orders of Effect programs

> **Experimental.** Worlds written blind, by an agent that did not know the bug, were tried once, on a few bugs:
> blind-trial.md gives the figures. A clean search is no proof. And the functions and types on this page may change in any
> release.

`exploreEffects`, from `@emyann/tsverify/lifecycle/effect`, runs your real Effect programs in the orders their actors' steps
can take, and asks after each order whether an invariant still holds. It is [the search of orders](lifecycle.md) with what
only Effect needs. Read that page first: its worlds, its traces, its limits and what
[a slow call hides](lifecycle.md#what-a-slow-call-hides) are the same here. It needs `effect` in your project, `^4.1.2`. A
project without Effect uses `@emyann/tsverify/lifecycle`, which loads nothing of it.

What Effect adds is a yield nobody writes. A fiber that has run 2,048 operations gives way to the others, wherever it is, so
two calls with nothing to wait for between them can still have another actor step in. No test can know where that falls: it
moves with every operation your code, Effect or your layers add. So the search is run once for each of several smaller
**budgets** of operations, and says which it tried.

## A bug at a yield

A booking checks that the seat is free, works out the fare, then takes the seat:

<!-- file: src/book.ts -->
```ts
import { Context, Effect } from "effect"

export class Seats extends Context.Service<
  Seats,
  {
    readonly holder: (seat: string) => Effect.Effect<string | undefined>
    readonly take: (seat: string, who: string) => Effect.Effect<void>
  }
>()("Seats") {}

const fare = Effect.reduce([40, 12, 8], () => 0, (sum, part) => Effect.succeed(sum + part))

export const book = Effect.fnUntraced(function* (seat: string, who: string) {
  const seats = yield* Seats
  if ((yield* seats.holder(seat)) !== undefined) return undefined
  const price = yield* fare
  yield* seats.take(seat, who)
  return price
})
```

Nothing in it waits. The test builds a world with two bookings of one seat:

<!-- file: test/book.test.ts -->
```ts
import { test } from "node:test"
import { exploreEffects } from "@emyann/tsverify/lifecycle/effect"
import { Effect } from "effect"
import { book, Seats } from "../src/book.ts"

const memorySeats = () => {
  const held = new Map<string, string>()
  return Seats.of({
    holder: (seat) => Effect.sync(() => held.get(seat)),
    take: (seat, who) => Effect.sync(() => void held.set(seat, who)),
  })
}

test("a seat is booked once", async () => {
  await exploreEffects(({ through, budgeted }) => {
    const seats = through("seats", memorySeats())
    // The whole program an actor runs goes through `budgeted`.
    const booking = (who: string) => () =>
      Effect.runPromise(budgeted(book("12A", who).pipe(Effect.provideService(Seats, seats))))
    return {
      actors: { ada: booking("ada"), bob: booking("bob") },
      invariant: (ended) =>
        ended("ada").value !== undefined && ended("bob").value !== undefined ? "12A was sold twice" : null,
    }
  })
})
```

<!-- shows, exits 1 -->
```text
$ node test/book.test.ts
NotSwept: broken, with 1 forced switch: 12A was sold twice
  1. ada starts, calls seats.holder  (bob could go)
  2. bob starts, calls seats.holder  (forced; ada could go)
  3. bob goes on from seats.holder  (ada could go)
  4. bob goes on from a yield after seats.holder, calls seats.take  (ada could go)
  5. ada goes on from seats.holder
  6. ada goes on from a yield after seats.holder, calls seats.take
  budgets: broken at 16; no actor could step in at 256, 64; not tried: 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 16 steps (2 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

At 256 and 64 operations each booking ran whole, so nothing could go wrong. At 16, a fiber gave way between its check and its
write: `goes on from a yield after seats.holder` is that place.

The fix is to check where the seat is taken, in one operation:

<!-- file: src/book.ts -->
```ts
import { Context, Effect } from "effect"

export class Seats extends Context.Service<
  Seats,
  {
    /** Takes `seat` if nobody holds it, and says whether it did. */
    readonly take: (seat: string, who: string) => Effect.Effect<boolean>
  }
>()("Seats") {}

const fare = Effect.reduce([40, 12, 8], () => 0, (sum, part) => Effect.succeed(sum + part))

export const book = Effect.fnUntraced(function* (seat: string, who: string) {
  const seats = yield* Seats
  const price = yield* fare
  return (yield* seats.take(seat, who)) ? price : undefined
})
```

<!-- file: test/book.test.ts -->
```ts
import { test } from "node:test"
import { exploreEffects } from "@emyann/tsverify/lifecycle/effect"
import { Effect } from "effect"
import { book, Seats } from "../src/book.ts"

const memorySeats = () => {
  const held = new Map<string, string>()
  return Seats.of({
    take: (seat, who) => Effect.sync(() => !held.has(seat) && held.set(seat, who) !== undefined),
  })
}

test("a seat is booked once", async () => {
  await exploreEffects(({ through, budgeted }) => {
    const seats = through("seats", memorySeats())
    const booking = (who: string) => () =>
      Effect.runPromise(budgeted(book("12A", who).pipe(Effect.provideService(Seats, seats))))
    return {
      actors: { ada: booking("ada"), bob: booking("bob") },
      invariant: (ended) =>
        ended("ada").value !== undefined && ended("bob").value !== undefined ? "12A was sold twice" : null,
    }
  })
})
```

<!-- shows -->
```text
$ node test/book.test.ts
explored: no order tried breaks the invariant, which is no proof that none does
  budgets: clean at 16, 4; no actor could step in at 256, 64 (operations before a fiber gives way)
    In production a fiber may give way where none of these budgets makes it.
  at 256 operations: 2 orders, 2 with no forced switch; 4 steps (4 ms)
    no actor could step in, since every wrapped call answered at once, with nothing to wait for: seats.take
  at 64 operations: 2 orders, 2 with no forced switch; 4 steps (1 ms)
    no actor could step in, since every wrapped call answered at once, with nothing to wait for: seats.take
  at 16 operations: 4 orders, 2 with no forced switch, 2 with 1 forced switch; 16 steps (3 ms)
  at 4 operations: 6 orders, 2 with no forced switch, 4 with 1 forced switch; 36 steps (4 ms)
  limits at each budget: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

## What a step is here

An actor is held at its start, and then only where its fiber truly gave way. Nothing declares those places: they are seen as
the program runs.

- **Calls in one synchronous stretch are one step.** An Effect service that answers at once is no place to step in, as in
  production.
- **At a call's answer** (`goes on from runs.read`), where the fiber gave way inside the call: it waited on a promise, a
  `Deferred` or a clock, or the automatic yield fell there.
- **At a yield** (`goes on from a yield after runs.read`), where it gave way after that call and before the next one that is
  an Effect: at the automatic yield, an explicit `Effect.yieldNow`, or a wait on something not wrapped. A method that returns
  a promise or a plain value [cannot be held there](#what-a-sweep-misses).

In the data of a trace, a step's `at` says which: `start`, `answer` or `yield`.

A call is a **run** of an Effect. `through` sees a service's methods that return an Effect or a promise, and its fields that
are Effects. An `Effect.fail` or an `Effect.succeed` held in a field is already over, so it is handed on as it is, as are a
`Ref`, a `Queue` or a `Stream`.

## Writing the world

**Give `budgeted` the whole program an actor runs**, its layers inside. It puts the budget on that program and on every fiber
it forks, and says whose they are. A call that a wrapped service gets from an actor's program outside `budgeted` ends the
search with an error that names both: its verdict would claim budgets that never held.

**Wrap a service that comes from a layer** where the program reads it, with Effect's own `updateService`:

```ts
const program = Effect.updateService(sweep, Runs, (runs) => through("runs", runs))
const actor = () => Effect.runPromise(budgeted(program.pipe(Effect.provide(live))))
```

A layer that took the service before it was wrapped keeps the real one, and its calls are not seen.

**Use a test clock.** A real `Effect.sleep` makes the world slow, and `unrepeatable` where two come due together.

## The budgets

```ts
await exploreEffects(setup, { budgets: [256, 64, 16, 4], switches: 1, orders: 10_000, ms: 60_000, patience: 200 }) // the defaults
```

The whole search runs at each budget, in the order given, and stops at the first that is not clean. **The other limits hold
for each budget**, `ms` too: the four defaults can take four minutes. A budget is a whole number from 4: below it, a fiber
can give way for ever.

- `explored` needs **every** budget searched to its limits, with nothing broken. A budget at which no actor could step in is
  named in the report and does not fail the sweep, unless it is so at all of them: that is `empty`.
- Any other verdict rejects with a `NotSwept`, which is a `NotExplored` with three fields more: `ops`, the budget it came at,
  `before`, the searches that ended before it, and `left`, the budgets not tried.
- Every report has a `budgets:` line that says the same.

**`budgets: [2048]` tells whether a bug needs the yield moved at all.** Found there, it needs only a wait your code has. Found
at a smaller budget alone, it needs the automatic yield to fall in one place: rare in production, where it comes once in
2,048 operations, and real.

## What a sweep misses

- **A sweep may miss a window.** A yield falls every so many operations, and a short stretch can lie between two of them at
  every budget tried. In an earlier experiment on one real race,
  budgets of 512 and 128 found nothing where 256 and 64 found it. The counts include this entry's own operations, so a window can move from one budget to another
  between releases. More budgets miss less.
- **State read outside a wrapped service is not seen**, a `Ref` the actors share say. Put it behind a service, and wrap that.
- **A yield just before a call that is no Effect is not a place to step in.** A method that returns a promise or a plain value
  runs as soon as it is called, so nobody can be held before it: only a promise's answer is a place. A check, then a write by
  `Effect.promise(() => db.write(row))`, can so end `explored` with `db` wrapped, though another fiber can step in between the
  two. Put `db` behind a service whose methods return Effects, and wrap that service.
- **A method that does its work before it returns its Effect** is the same: the work is done by the time the call is seen. Do
  it inside, by `Effect.sync` or `Effect.suspend`, as Effect asks anyway.
- **An actor that runs several fibers at once** is taken to be at rest when one is held and no call is under way. Another of
  its fibers that is between two calls then runs on beside the next actor's step.
- **Read a finding at a call's answer against the code**, at a small budget above all. A call that gave way inside is held at
  its answer. If it waits first, and reads or changes memory last, no one can really step in after that.
- **Several forced switches at a small budget** use several automatic yields close together, which production does not have.
  One is the default.

What the agnostic search [does not see](lifecycle.md#what-the-search-does-not-see) is not seen here either.

## What it found

The entry was run once on three bugs in the order of steps that reviews of a real Effect project had caught, on the commit
that had each and the commit that fixed it, with no line of the project changed. That project is on effect 4.1.5; this
package's own tests run on 4.1.2.

| Bug | On the buggy commit | On its fix, at 256, 64, 16 and 4 |
| --- | --- | --- |
| A sweep marks a run pruned over a retry written while it measured | broken at 256, and at 2048: a wait of the code's own is enough | **broken at 256**, by another bug; clean at 2048, 1024 and 512 |
| An answer is checked against one asking and written on the next | broken at 256; clean at 2048 | clean |
| A retry is taken after the step it would undo is over | broken at 256, with no forced switch | clean with `switches: 0`; **broken with one**, by another order |

One forced switch was enough for every bug. Two fixes do not come out clean, and in both the sweep is doing its job:

- On the first, the bug that was reviewed is gone. Below 512 operations the sweep finds another race, already known and
  reported on that project's main branch: the retry reads the run, its fiber gives way, the sweep marks the run, and the retry
  is written without taking the mark back. At 64, 16 and 4 it reports a second order, in which the sweep marks the run again after
  the retry took the mark back. That one was read in a trace and not checked against the project's code.
- On the third, one forced switch finds a retry judged before the landing and written after it, which is real too.

The heaviest run took 35 seconds and held 0.8 GB.

How it was run, and every figure, is in the repository
([step 3 of the experiment](https://github.com/emyann/tsverify/blob/main/docs/experiment-2026-12-26-lifecycle/step3/README.md)).
