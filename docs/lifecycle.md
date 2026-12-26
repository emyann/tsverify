# Orders of actors' steps

> **Experimental.** Worlds written blind, by an agent that did not know the bug, were tried once, on a few bugs:
> blind-trial.md gives the figures. A clean search is no proof. And the functions and types on this page may change in any
> release.

A law reads one call of one function. Some bugs are in no one call: each function is right, and the order of two actors'
steps is wrong. `exploreOrders`, from `@emyann/tsverify/lifecycle`, runs your real code in the orders its actors' steps can
take, and asks after each order whether an invariant still holds. It is called from your own tests, under any test runner.
It needs nothing more to install, and nothing of Effect. For programs written in Effect, use
[its own entry](lifecycle-effect.md), which sees where their fibers give way. A bug that needs no second actor, only a
process that dies between two writes, is for its neighbour `exploreKills`: [Kills between two writes](kills.md).

It is no part of what `npx tsverify` runs, and its word for a clean search is `explored`, never `proved`: it says what was
tried, and nothing of the orders that were not.

## A bug in an order

A withdrawal reads the balance, then writes what is left:

<!-- file: src/withdraw.ts -->
```ts
export interface Accounts {
  readonly read: (id: string) => Promise<number>
  readonly write: (id: string, balance: number) => Promise<void>
}

export const withdraw = async (accounts: Accounts, id: string, amount: number): Promise<boolean> => {
  const balance = await accounts.read(id)
  if (balance < amount) return false
  await accounts.write(id, balance - amount)
  return true
}
```

One withdrawal at a time, it is right. The test builds a **world** with two of them:

<!-- file: test/withdraw.test.ts -->
```ts
import { test } from "node:test"
import { exploreOrders } from "@emyann/tsverify/lifecycle"
import { withdraw } from "../src/withdraw.ts"

const memoryAccounts = (balances: Map<string, number>) => ({
  read: async (id: string) => balances.get(id) ?? 0,
  write: async (id: string, balance: number) => void balances.set(id, balance),
})

test("two withdrawals never pay out more than the account holds", async () => {
  await exploreOrders(({ through }) => {
    // Built afresh for each order. The actors are handed the wrapped service, so each of its calls is seen.
    const accounts = through("accounts", memoryAccounts(new Map([["ada", 100]])))
    return {
      actors: {
        first: () => withdraw(accounts, "ada", 80),
        second: () => withdraw(accounts, "ada", 80),
      },
      // Asked once both are over: the violation in words, or null.
      invariant: (ended) => (ended("first").value === true && ended("second").value === true ? "160 was paid out of 100" : null),
    }
  })
})
```

<!-- shows, exits 1 -->
```text
$ node test/withdraw.test.ts
NotExplored: broken, with 1 forced switch: 160 was paid out of 100
  1. first starts, calls accounts.read  (second could go)
  2. second starts, calls accounts.read  (forced; first could go)
  3. second goes on from accounts.read, calls accounts.write  (first could go)
  4. second goes on from accounts.write  (first could go)
  5. first goes on from accounts.read, calls accounts.write
  6. first goes on from accounts.write
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 16 steps (5 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

Read the steps from the top. `forced` marks the one place where the search made an actor stop although it could go on, and
`could go` names who else could have gone there. In the data, `at` says where the actor was held: at its `start` or at an
`answer`. Here `second` reads the balance before `first` has written it.

The fix is to write only if the balance is still the one that was read:

<!-- file: src/withdraw.ts -->
```ts
export interface Accounts {
  readonly read: (id: string) => Promise<number>
  /** Writes `balance` if the account still holds `was`, and says whether it did. */
  readonly swap: (id: string, was: number, balance: number) => Promise<boolean>
}

export const withdraw = async (accounts: Accounts, id: string, amount: number): Promise<boolean> => {
  for (;;) {
    const balance = await accounts.read(id)
    if (balance < amount) return false
    if (await accounts.swap(id, balance, balance - amount)) return true
  }
}
```

<!-- file: test/withdraw.test.ts -->
```ts
import { test } from "node:test"
import { exploreOrders } from "@emyann/tsverify/lifecycle"
import { withdraw } from "../src/withdraw.ts"

const memoryAccounts = (balances: Map<string, number>) => ({
  read: async (id: string) => balances.get(id) ?? 0,
  swap: async (id: string, was: number, balance: number) => {
    if (balances.get(id) !== was) return false
    balances.set(id, balance)
    return true
  },
})

test("two withdrawals never pay out more than the account holds", async () => {
  await exploreOrders(({ through }) => {
    const accounts = through("accounts", memoryAccounts(new Map([["ada", 100]])))
    return {
      actors: {
        first: () => withdraw(accounts, "ada", 80),
        second: () => withdraw(accounts, "ada", 80),
      },
      invariant: (ended) => (ended("first").value === true && ended("second").value === true ? "160 was paid out of 100" : null),
    }
  })
})
```

<!-- shows -->
```text
$ node test/withdraw.test.ts
explored: no order tried breaks the invariant, which is no proof that none does
  tried: 6 orders, 2 with no forced switch, 4 with 1 forced switch; 34 steps (4 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

## What a slow call hides

**This is the weakest part of the search, and the first thing to check in a report that says `explored`.** A promise does
not say what it waits for. When an actor shows nothing for `patience` milliseconds (200 by default) while another can go
on, the search takes it to wait for that other, on a lock say, and lets the other go. A call that is only slow looks
exactly the same. The search then goes on without that actor, the orders in which it would have gone next are never
tried, **and the verdict can still be `explored`**.

So every report names each actor that was taken to wait, in how many orders, and every call it waited on, on its
`taken to wait` line:

- **Each call named waits for another actor by design** (it takes a lock): the waits are what they seem, as long as taking
  a free lock is itself faster than `patience`.
- **Any other call is named**: it took longer than `patience`, and orders around it may be untried. Set `patience` above
  your slowest call, or have the world answer from memory, and run again until the call is gone from the line.
- **Something `through` does not wrap is named**: the search cannot say whether that was a lock or a slow `await`. Wrap
  what the actor waits on, and run again.

A wait costs one `patience` for **each step** the others take while it lasts, in each order. Two actors that make five calls
under one lock can so take about 8 seconds at the default 200 ms. A world with locks runs faster with a small `patience`, if
all else in it is fast.

## What a step is

An actor is held at its start, and then at the answer of every wrapped call that returns a promise. One is let go at a
time. A step is what runs from there to the actor's next wait: its synchronous code, and the start of its next call. In
plain async code that is where another actor can really step in, at an `await`, and nowhere between.

Nothing declares these places. The search sees them as the code runs:

- **A call that answers at once**, with no promise, is no place to step in. It belongs to the step that made it. So state
  that is synchronous (a `Map`, a counter) needs no wrapping: it changes inside a step, as it does in production.
- **Two calls made at once**, as in `Promise.all`, start in one step. Their answers are then handed on one by one, in the
  order of the calls. Taking one out of turn is a forced switch, so a bug that needs two out of turn needs a limit of 2.
- **A forced switch** is one the search makes although the actor could have gone on. Going on to another when an actor has
  ended or waits is free. The search tries every order with no forced switch, then every one with one, up to `switches`,
  so a finding comes with the fewest it needs.

## What the search does not see

Only what goes through `through` is seen. An order that depends on anything else is not tried, and the report cannot say so:

- an `await` on something not wrapped: a timer, a `fetch`, another module's function;
- **what happens inside a wrapped call, which is one step.** The calls a service makes to its own methods are among it: with
  `through("bank", new Bank())`, a `bank.withdraw()` that awaits `this.read()` then `this.write()` runs whole, and a race
  between the two ends `explored`. So wrap what the code under test calls, never the code under test;
- a class or an array inside a wrapped service: it is handed on as it is, and so are the static functions of the one and
  the services in the other (`db.shards[0]`). Wrap each of those by a `through` of its own. Handed to `through` itself,
  either is refused;
- async iterators, streams and callbacks, and the methods of an object a wrapped function returned (wrap a function that
  does the whole job, and hand the actors that: the job is then one step);
- calls between processes that are synchronous, `readFileSync` say: another process can step in there, and this search,
  in one process, cannot. What a kill between two such calls leaves is [searched apart](kills.md);
- code that loses its async context, as some callback pools do: its calls belong to no actor. The report counts them
  under `made by no actor`.

So when you write a world:

- **Wrap what the actors share**, once, in the setup, and build the rest of your code over the wrapped service as
  production does. Wrap a lock too, so a wait on it is told by its name.
- **Answer with a promise where production waits.** A stand-in that answers at once hides the place where another could
  step in.
- **Build everything afresh** in the setup, and keep clocks and random numbers fixed: an order is run again from its start
  to reach each of its branches. A world that differs is `unrepeatable` where the search notices, which is only in the
  part it runs again.
- A call that answers a thenable that is no promise, as a query builder does, is refused by name: wrap a function that
  awaits it. Of a promise that carries more than its answer, the actor gets the answer alone.

## What it answers

`exploreOrders` resolves only when the search is `explored`, and prints its report with `console.log`. On every other
verdict it rejects with a `NotExplored`, so a test fails without reading anything: its message is the report, and its
`verdict` holds the same as data, with `search` set to `"orders"`.

| Verdict | What it means | What to do |
| --- | --- | --- |
| `explored` | Every order the search saw within the limits ran, and none broke the invariant. [A slow call](#what-a-slow-call-hides) can hide others. No proof. | Read the `taken to wait` line, if there is one. |
| `broken` | An order broke the invariant. | Follow the steps, and fix the code. |
| `cut-short` | `orders`, `ms` or the 100,000 steps an order may take ran out first. It says how many orders, at the least, were left. | Raise the limit, or make the world smaller. At 100,000 steps, look for a loop that never ends, such as one that polls. |
| `empty` | No actor could ever step in between another's steps, so nothing was checked. | It says why: one actor, nothing wrapped, or only calls that answer at once. |
| `stuck` | No actor can go on, for ten times `patience`. | A deadlock, or a wait on something outside the world. It names each actor and the call it waits on. |
| `unrepeatable` | An order run again offered other steps than before. | Build the same world each time, and set `patience` above the slowest call. |

Where the setup, the invariant or `close` throws, that is a fault of the world and no verdict: the call rejects with an
`Error` that says which, its `cause` the error thrown. An actor that throws is only an actor that failed: the invariant
reads it, `ended("first").ok` false and its `error`, and the report counts it.

## The limits

```ts
await exploreOrders(setup, { switches: 1, orders: 10_000, ms: 60_000, patience: 200 }) // the defaults
```

| Limit | What it bounds |
| --- | --- |
| `switches` | The forced switches an order may take. `Infinity` for every order the search can see. |
| `orders` | The orders run. |
| `ms` | The time of the whole search. It is looked at between steps, so it cannot stop code in a synchronous loop, nor a setup, an invariant or a `close` that takes long or never ends. |
| `patience` | How long an actor may show nothing before it is taken to wait ([above](#what-a-slow-call-hides)). |

Every report prints them. Your runner has a limit of its own for a test, 5 seconds in Vitest and Jest: raise it for a long
search, or lower `ms` below it so the search says itself what it left.

A world may have a `close` beside its `invariant`, called once an order is done with, whatever it found.

`exploreOrders` is tested under Node's own runner. It uses only Node's modules and `console.log`, so it should run the same
under Vitest and Jest, which is not tested yet: Vitest ran [one case of the kill search](kills.md#on-a-real-bug), and Jest
is not tried.
