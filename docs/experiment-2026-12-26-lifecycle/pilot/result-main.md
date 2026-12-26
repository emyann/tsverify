# Are the 694 real? The sweep against a retry on origin/main (`90bbe3cb0f`)

2026-12-26. A scratch experiment in a throwaway clone (`main/`); no source line changed, three test files added by `gen.sh`.

## Verdict

**Real, and reachable in one process, through one mechanism: Effect's automatic yield.** Not through any explicit wait.

- With steps cut only where the real code leaves its synchronous stretch, the retry is ONE step on main (`runs.read > asks.read >
  asks.write`): 7 schedules, 0 violations. Every dependency it asks between its read and its write answers synchronously, in the world
  and in production.
- But every Effect fiber gives way after 2048 operations since it last resumed (`node_modules/effect/dist/Scheduler.js:219`,
  `internal/effect.js:476-492`). The retry runs about 346 operations between its read of the run and its ask's write (measured, one
  task, no earlier try). Where that budget runs out inside those 346, the sweep can run in between.
- With the retry's fiber given a budget that puts one automatic yield in that stretch (`PILOT_RETRY_OPS=256`): 28 schedules, 12 break
  the invariant. So the 694 of the first pilot were mostly noise (cross-process orders that cannot happen: every retry goes over HTTP
  to the one process), and shape 1 is a real, narrow bug.

## The losing schedule (one automatic yield, PILOT_RETRY_OPS=256)

```
1  sweep  runs.teardownDue > runs.ended > runs.find
2  sweep  runs.stamp > runs.read
3  sweep  asks.read > asks.answers
4  retry  runs.read > asks.read            <- reads the run: not pruned
5  sweep  runs.pruned > runs.prune         <- the retry's fiber gave way; the mark is put (its stamp check passes: no ask yet)
6  sweep  runs.pruned
7  retry  asks.write                       <- written with no `unprune`, decided from the read of step 4
8  sweep  runs.keepBeside > runs.pruned > runs.prune > runs.ended > runs.looked
```

Broken: "the retry was accepted over a run marked pruned (1 worktree listed); after: twelve passes never put its try at work". The
retry is lost: the ask is accepted, the run stays pruned, and no pass starts the try.

## How a true yield is detected

The Run door is wrapped (`gated`, `teardown-world-main.ts`). When a door call ends, a `queueMicrotask` callback is queued that clears a
flag. The next door call of that actor passes the checker's gate only if the flag is cleared, that is, only if the JavaScript stack
unwound to the microtask queue in between, which is the only moment another fiber of the process can run. Otherwise it is noted as
part of the same step. A yield inside one door call is not seen (the call is one transaction anyway).

## What waits, and why

- The sweep: the place's answers (production's git place answers by `Effect.callback`, `place/git/git.ts:291`) and the disk walk
  (`forget/prune/freed.store.ts:138,146`, `Effect.yieldNow` at a burst's end; 1,100 files in the worktree). As in the first pilot.
- The retry: nothing made slow. Only its fiber's operation budget is lowered (`Scheduler.MaxOpsBeforeYield`), which moves where the
  automatic yield falls, not whether production has one.

## Why the retry is otherwise synchronous (read after the run)

- `taskPhasesRead` asks the engine's `view` per task (`views/views.verb.ts:226-236`). Production's `view` reads the journal
  synchronously and looks at the harness by `Effect.try`/`Effect.sync` (`agent-runtime/src/service/engine.ts:941-958`,
  `harness/detached/detached.ts:1112`, `harness/sdk.ts:128`). Probed: the production engine's `view` and `taskPhasesRead` leave no
  synchronous stretch (`probe-main.ts`; the probed task was unknown to the production store, so only the recorded path ran).
- `broughtBack` is synchronous (`setup/brought-back.store.ts:21-33`); `toldOf` reads the Factory door's servers and, for a step whose
  rendered folder is gone, the Skill door (`tick/told.verb.ts:94-104`): not probed.
- The ask's transaction checks neither the run's stamp nor its mark (`runs/records.store.ts:702-717`): it takes the mark back only
  where the caller's stale read said pruned.

## Numbers

| Run | Schedules | Steps | Violations | Wall | Peak memory |
|---|---|---|---|---|---|
| main, true yields only (budget 2048, 1024, 512, 128) | 7 | 38 | 0 | 10 s | 574 MB |
| main, budget 256 (one yield before the write) | 28 | 201 | 12 | 6.7 s (test) | not measured |
| main, budget 64, 32, 16 (two yields) | 84 | 715 | 54 | 21 s | 849 MB |

Operations counted on the retry's fiber: `asks.read` at 203, `asks.write` at 346 after the read of the run.

## How likely in production: not verified

The budget counts from the fiber's last resumption (`internal/effect.js:476`). In the api, that is the request's last asynchronous
step before the verb. The yield falls between the read and the write only where the handler has run between about 1,700 and 2,048
operations by the time the verb reads the run (or the run has enough tries that the stretch itself is longer: each task viewed adds
operations), AND the sweep is parked just before its mark at that moment. Narrow, but nothing forbids it. I did not measure the api
handler's operation count, nor run the api.

## For a fix card (not filed)

- **True today:** `retryRun` reads the run (`retry/retry.verb.ts:129`), decides `unprune` from that read (`:181`,
  `setup/brought-back.store.ts:21`), and writes the ask in a transaction that checks neither the stamp nor the mark
  (`runs/records.store.ts:702-717`). The same holds for any verb that uses `broughtBack` (a merge, an approve: not read).
- **Invariant:** an ask is never written under a pruned mark it did not take back.
- **Reproduction:** `./gen.sh main` with `teardown-world-main.ts` and `checker-main.ts`, then from
  `main/packages/agent-orchestrator`: `PILOT_RETRY_OPS=256 PILOT_ATOMIC=1 PILOT_ALL=1 npx vitest run test/pilot.test.ts`.
- **Likely fix:** decide `unprune` inside the ask's transaction (read `pruned` there), or compare-and-set the ask on the run's stamp
  as the mark is (`runs/marks.store.ts:428-434`), refusing as `Raced`.

## Not done

- No check of the fix. No crash steps, one run, two actors.
- The other callers of `broughtBack`, `toldOf`'s doors, `answerJudged` and the keyspace's `within` were not read.
- The budget values tried are a sample, not every operation of the stretch.
