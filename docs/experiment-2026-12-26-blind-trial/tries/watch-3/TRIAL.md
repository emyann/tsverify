# Trial: a watch of the runs in a state

> A watch of the runs in a state says ADDED for a run it holds that the watcher was not sent, and MODIFIED only for a run the watcher
> was sent.

**The sentence does not hold.** A watch of the finished runs sends `MODIFIED` for a run that was at work when the watch began and then
finishes. The watcher was never sent that run. It takes no race: the first order tried breaks it, with no forced switch.

## The cause

`framesOfChanges` in `apps/api/src/watch/watch.ts` ends with:

```ts
known.add(keyOf(object));
return [frameOf({ type: change.change, object })];
```

`change.change` says whether the run's **row** is new in the store, not whether **this watcher** was sent the run. `known` has that
answer, and is not asked. A run whose row existed before it entered the state is therefore `MODIFIED`.

The source is unchanged, as asked. Taking the type from `known` (`MODIFIED` if it has the key, else `ADDED`) made both searches clean on
a throwaway copy. It is not a finished fix: a watch resumed from a `resourceVersion` starts with `known` empty, so it would say `ADDED`
for a run the watcher held from its earlier connection. I did not search resumed watches.

## The command

From `apps/api`:

```
npx vitest run src/watch/watch-state.test.ts --silent=false
```

It exits 1: one test fails and one passes. **The failing test is red because of the defect**, and stays red until the source is fixed.

## The last report of the search, word for word

`a run that comes into the state a watch follows, never sent before, is said ADDED and not MODIFIED, in every order tried`:

```
NotExplored: broken, with no forced switch: r-moves was said MODIFIED and never sent before: ADDED r-held, BOOKMARK, MODIFIED r-moves
  1. watch starts, calls store.runPromise  (controller could go)
  2. watch goes on from store.runPromise, calls store.runPromise  (controller could go)
  3. watch goes on from store.runPromise, calls runs.list  (controller could go)
  4. watch goes on from runs.list, calls store.runPromise  (controller could go)
  5. watch goes on from store.runPromise, calls clock.beat  (controller could go)
  6. watch goes on from clock.beat, calls store.runPromise  (controller could go)
  7. watch goes on from store.runPromise, calls controller.over  (controller could go)
  8. controller starts, calls controller.pass  (watch taken to wait)
  9. controller goes on from controller.pass  (watch taken to wait)
  10. watch goes on from controller.over, calls store.runPromise
  11. watch goes on from store.runPromise, calls store.runPromise
  12. watch goes on from store.runPromise, calls runs.list
  13. watch goes on from runs.list
  tried: 1 order, 1 with no forced switch; 13 steps (548 ms)
  limits: 1 forced switch, 10000 orders, 100000 ms, 100000 steps an order, patience 200 ms
  taken to wait: watch in 1 order, on controller.over
    Nothing was seen of them for 200 ms. A slow call looks the same as a wait, and then orders around it
    go untried: `patience` has to be longer than the slowest call.
```

`a run recorded first in the state a watch follows is said ADDED, in every order tried`:

```
explored: no order tried breaks the invariant, which is no proof that none does
  tried: 9 orders, 2 with no forced switch, 7 with 1 forced switch; 111 steps (1147 ms)
  limits: 1 forced switch, 10000 orders, 100000 ms, 100000 steps an order, patience 200 ms
  taken to wait: watch in 2 orders, on controller.over
    Nothing was seen of them for 200 ms. A slow call looks the same as a wait, and then orders around it
    go untried: `patience` has to be longer than the slowest call.
```

## The world

- **Actors:** `watch`, the real `watchable` over the real list, replay and store; and `controller`, which moves a run and then makes the
  run controller's real pass, the one that records run states.
- **Start:** `r-held` is finished, `r-moves` is at work, and the watch asks for `status.state=finished`. Each order has a new store.
- **Moves:** in the first test `r-moves` finishes; in the second a new run, `r-new`, is first recorded already finished.
- **Invariant:** neither actor fails; no `MODIFIED` names a run the watcher does not hold; every run the finished list holds at the end
  was sent.
- **Stand-ins:** the test engine and test place, the watch's clock, and a small Hono host that hands the watch its wrapped runtime.

## What was tried

- **First test:** 1 order, no forced switch. The search stops at the first order that breaks.
- **Second test:** 9 orders, up to 1 forced switch, none breaking. That is `explored`, not proved.
- **Waits wrapped**, each seen in a report or trace as a step the actor `goes on from`: `store.runPromise`, `runs.list`, `clock.beat`,
  `controller.pass`, `controller.over`.
- **Taken to wait:** only `controller.over`, where the watch waits for the controller by design. No slow call was mistaken for a wait.
- **Can the world find anything, and can it pass?** It breaks on the real source. Over the patched copy both tests were `explored` at 2
  forced switches and 1000 ms patience: 21 orders and 253 steps each. The second test gave the same count on the real source.
  I made these runs before a last edit that only fixed the test file's types, and did not repeat them after it.
- **Without the world:** a plain probe of the real app, on the real clock with nothing wrapped, gave `BOOKMARK, MODIFIED r-moves`. The
  probe and the patched copy are deleted.

## What was not tried

- Waits not wrapped: the stream's writes (`stream.writeSSE`), the reading of the list's response body, and the outer `runPromiseExit`.
- Orders inside a wrapped call. The list's read of the head and then its items, each replay, and the controller's pass with all its
  writes are one step each.
- Orders of Effect fibers (`exploreEffects`).
- A watch resumed from a `resourceVersion`, several watchers, other states or selectors, a run leaving the state, the 30-second
  bookmark, a second process, and kills.

The searches of tsverify are experimental: their functions and types may change in any release.

## Also seen

In 2 of the 21 orders of the second test on the real source, a run recorded between the watch's read of the head and its read of the
list was said `ADDED` twice: `ADDED r-held, ADDED r-new, BOOKMARK, ADDED r-new`. The sentence does not forbid this, and
`packages/objects/src/watch.ts` tells a reader to take `ADDED` as an upsert, so the invariant does not count it.

## Other checks

`npm run check` is clean. The guards `test-rules`, `test-kit`, `comments`, `suite`, `names` and `env-given`, and the orchestrator's
`words` test, pass. I did not run the whole suite or `npm run rules`.
