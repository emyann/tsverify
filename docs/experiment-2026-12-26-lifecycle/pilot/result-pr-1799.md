# Lifecycle checker pilot: the teardown sweep against a retry

2026-12-26. A scratch experiment; nothing here is in a repository.

## Verdict

- Buggy commit `ef3a0293ca`: the checker finds the race. Fixed commit `116bf7fb5e`: every schedule explored, none breaks the invariant.
- Approach B, close to A: the real `teardownOnce` and the real `retryRun`, on the real store (a fresh temp root per schedule), through
  the real Run door wrapped so each call passes the checker's gate. The place and the engine are the repository's own test stand-ins.
- Source lines changed in the clones: 0. Three files added under `packages/agent-orchestrator/test/` by `gen.sh`.

## The invariant

Once the sweep and the retry are both over, a retry that was accepted has no pruned mark over its run; and the passes that follow put
its try at work in a worktree that stands. (Sweep first, then retry is fine: the retry takes the mark back and the next pass makes the
worktree again. That order passes.)

## The losing schedule on the buggy commit

```
1  sweep  runs.teardownDue > runs.ended > runs.find
2  sweep  runs.read
3  sweep  asks.read > asks.answers > runs.ended        <- judged, and found unmoved
4  retry  runs.read > asks.read > asks.write           <- while the worktree is measured
5  sweep  runs.pruned > runs.prune                     <- the mark goes over the retry
6  sweep  runs.keepBeside > runs.pruned > runs.prune > runs.ended > runs.looked
```

Broken: "the retry was accepted over a run marked pruned (1 worktree listed); after: twelve passes never put its try at work".

## Numbers

| Run | Schedules | Steps | Violations | Wall | Peak memory |
|---|---|---|---|---|---|
| buggy, one process's steps | 6 | 28 | 1 | 4.3 s | 458 MB |
| fixed, one process's steps | 6 | 30 | 0 | 4.3 s | 456 MB |
| buggy, every door call a step | 816 | 13,721 | 654 | 2 min 8 s | 2.46 GB |
| fixed, every door call a step | 969 | 16,903 | 694 | 3 min 6 s | 2.57 GB |

Lines: checker 121 (`checker.ts`, knows nothing of Nemia); world 131 (`teardown-world.ts`), on 319 lines of the repository's own test
helpers taken unchanged from `test/teardown.test.ts` (`gen.sh`, 21 lines, wraps them in a function).

## What a step is, which decided everything

- **Every door call a step** is what two processes can do to each other. It reports hundreds of violations on both commits. All of the
  fixed commit's have the ask written after the sweep put its mark, with the retry's read of the run before it, or the retry whole
  between the prune's last read of the mark and its last write. They are real only if a retry can run in another process than the sweep, or
  waits between its read and its write. Not verified.
- **One process's steps**: two door calls with no microtask between them are one step, since nothing else of the process can run there
  (the code says so of `marked`: "one stretch nothing else of this process runs in"). For this to be true to production the world had
  to make two things wait as they do there: the place's answers (the stand-in answers at once), and the disk walk (1,100 files in the
  worktree, so the real `Effect.yieldNow` of `freed.store.ts` runs). With the stand-ins as they were, the whole sweep was one step and
  the checker found nothing on either commit.

## Obstacles

- The effects not behind a service: `fs.existsSync` and the disk walk (`freed.store.ts`), inline. They did not block the pilot, because
  the store is real and on disk; they are why approach A as stated (everything in memory) was not tried.
- A stage is made per Vitest test (`eachTest`), so one stage is shared and only the store root is fresh per schedule.
- Memory grows with schedules in one process (about 2.5 MB a schedule): nothing closes a schedule's store.
- The first search order missed siblings (16 schedules of 816); fixed, and worth a test of the checker itself.

## Could an agent have written the world

Yes from the code and the existing test, with three things to know: which service is the shared state (the Run door); where the real
code waits and the stand-ins do not; and the invariant, with the legal order (sweep first) that must pass.

## Not done

- Not read: whether `retryRun` waits between its read and its write in production (`toldOf`, `tryRefused`), nor which process runs it.
- No crash steps, one run, two actors, no second sweep; no state hashing, so no pruning of equal states.
- The fixed commit is the fix's own commit, not the merge.
- The checker has no tests of its own.

## Run it

`./gen.sh buggy` (or `fixed`), then from `<clone>/packages/agent-orchestrator`:
`PILOT_ATOMIC=1 PILOT_ALL=1 PILOT_OUT=<file> npx vitest run test/pilot.test.ts` (leave `PILOT_ATOMIC` out for every door call a step).
