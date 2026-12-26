# Experiment: a lifecycle checker that runs the real code

**Date:** 26 December 2026. **Status:** a pilot that ran, kept here as it was. The entry built after it is
`@emyann/tsverify/lifecycle` ([Orders of actors' steps](../lifecycle.md)), which shares none of its code. It follows
`../experiment-2026-11-02-tla-and-quint.md`, which asked where tsverify's job ends, and tries another answer to it: check the order of
steps between actors on the code itself, with no model written beside it.

## The question

tsverify proves one function's laws, one call at a time. Some bugs are in no one call: every function is right and the order of two
actors' steps is wrong. A review of Nemia found such a bug (its pull request 1799): the teardown sweep judged a run unmoved, a retry was written
while the sweep measured the worktree, and the sweep's mark then went over the retry. The pure decisions in that sweep were proved, and
each was correct.

The experiment asks whether a small checker can find that bug by running the real programs in every order, and what it costs.

## What was tried

A checker of about 120 lines (`pilot/checker.ts`) that knows nothing of the code it drives. A world gives it actors, each a real
program, and a gate each actor passes before a call to the shared state. The checker lets one parked actor through at a time, so a
schedule is the sequence of its choices, and it explores them depth first, running again from the start for each (stateless model
checking). When every actor is over, the world's check says the invariant's violation in words, or nothing.

The world for this case (`pilot/teardown-world.ts`, about 130 lines) drives Nemia's real `teardownOnce` and real `retryRun` on the real
store, a fresh temporary root for each schedule, through the real Run door wrapped so each call passes the gate. It reuses 319 lines of
Nemia's own test helpers unchanged (`pilot/gen.sh`). No source line of Nemia was changed.

The invariant is one sentence: once the sweep and the retry are both over, an accepted retry has no pruned mark over its run, and the
passes that follow put its try at work.

## What it found

On the commit the review read (`ef3a0293ca` of emyann/nemia), the checker prints the losing schedule. On the commit that fixed it
(`116bf7fb5e`), it explores every schedule and finds none. `pilot/result-pr-1799.md` holds the trace and the figures.

| Run | Schedules | Violations | Wall | Peak memory |
|---|---|---|---|---|
| buggy, one process's steps | 6 | 1 | 4.3 s | 458 MB |
| fixed, one process's steps | 6 | 0 | 4.3 s | 456 MB |
| buggy, every door call a step | 816 | 654 | 2 min 8 s | 2.46 GB |
| fixed, every door call a step | 969 | 694 | 3 min 6 s | 2.57 GB |

Then on Nemia's main (`90bbe3cb0f`), with a step counted only where the code truly yields, it found a bug nobody had reported
(`pilot/result-main.md`, `pilot/checker-main.ts`, `pilot/teardown-world-main.ts`):

- The retry reads the run as not pruned, its fiber yields, the sweep puts its mark, and the retry writes its ask without taking the mark
  back, since it decided that from its earlier read. Twelve passes later the try has not started: the retry is lost.
- The stretch between the retry's read and its write is synchronous, about 346 Effect operations long. The way in is Effect's own
  scheduler, which makes a fiber give way after 2,048 operations since it last resumed. With true yields alone the checker finds nothing
  in 7 schedules; with one such yield placed in the stretch, 12 of 28 schedules break the invariant.

## What it taught

- **What counts as a step decides everything.** Cut at every call to the store, both commits show hundreds of violations, real only
  between two processes. Nemia's sweep and its retries run in one process, so nearly all of them are noise. Cut where one process can
  truly be interrupted, the count falls to the real ones.
- **A stand-in that answers at once hides the bug.** With the test helpers as they were, the whole sweep ran as one step and the checker
  found nothing on either commit. The bug showed once the place waited as production's does and the worktree held enough files for the
  real disk walk to yield. A checker is as honest as its world.
- **The yield that mattered was one nobody writes.** No `await` and no explicit yield sits in the stretch. A checker that is told the
  yield points would have been told wrong; it has to observe them, and to know its runtime's implicit ones.
- **Effects outside a service did not block it**, because the store was the real one, on disk. A world held wholly in memory was not
  tried.
- **It needs no knowledge of a library.** The code runs; the checker only decides who goes next. That is the opposite of the proof side,
  where every call into a dependency needs a model of it.

## What it is not

- **Not a proof.** It is exhaustive within a small world: one run, two actors, no crash. A larger world may hold a bug this one lacks.
- **Not liveness in general.** It observes that twelve passes never start the try; it does not prove nothing ever will.
- **Not tested itself.** The checker has no tests, and its first search order missed sibling schedules until it was fixed.
- **Not measured in production.** How often the lost retry happens there is unknown.

## Step 2: three more bugs

`step2/README.md` holds the second pass: three more order bugs that Nemia's reviews caught, each driven on its buggy and its fixed
commit, with no line of Nemia changed. All three were found on the buggy commit. A harness of 76 lines that names no case served two
of the worlds, which fell to about 60 lines each. The third, a take-up cut by a kill, needed a second explorer (`step2/crash.ts`),
since synchronous `fs` code cannot be parked at a gate. On the second case's own fix the checker found an order the review had not: a
retry at a gate written after the run had moved on, which is true on Nemia's main too.

## Step 3: the entry for Effect

`step3/README.md` holds the third pass: the pilot's case and the first two of step 2, run through the entry built after them for
Effect programs, `@emyann/tsverify/lifecycle/effect` ([Orders of Effect programs](../lifecycle-effect.md)), at its default budgets.

## Next

1. Three more lifecycle bugs that Nemia's reviews caught, each with a world of its own: how many the checker finds without being told
   where to look, how many lines each world takes and how much they share, and the false alarms once steps are cut at true yields.
2. If that holds, the checker as a second entry of this library, beside the proofs: a scheduler over Effect programs that detects true
   yields itself, the implicit one included, explores orders and prints a trace; then crash steps between two writes.
3. What an agent is given: how to write a world and an invariant from a sentence, and when a change owes one (two actors over one
   state).

Where the two halves meet is as the earlier note says: a proved contract says what a step may answer, and the checker says what the
order of steps may do. A proof for every size of world stays a model checker's or a prover's work, after this.
