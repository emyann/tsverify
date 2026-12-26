# Step 2: three more lifecycle bugs

The pilot found one race (a retry against a teardown). This step asks whether that was one lucky case: three more defects a review
caught in Nemia, each an order of steps between two parties and each different in kind, driven by the same checker on the commit
before the fix and on the fix.

All three were found on the commit before the fix and none on the fix, at the cut each case calls for. One of them took a second
explorer, because the checker has no kill. The second case turned up a race that is still true on Nemia's main.

| | 1. duty answer against a pass | 2. retry at a gate against its yes | 3. take-up cut by a kill |
| --- | --- | --- | --- |
| Kind | check, then act, in two transactions | order of whole verbs | one program and a kill |
| Buggy / fixed commit | `4c8d78975f` / `e30b6c8a7e` | `8d9690366d` / `46bd53377b` | `967f7a69f6` / `e879bdedba` |
| Found on buggy | yes, 3 of 7 schedules | yes, 1 of 6 (10 of 57 with one preemption) | yes, 6 of 23 kills |
| Clean on fixed | yes, 0 of 10 | yes without preemption (0 of 6); **no** with one (4 of 57, a new race) | yes, 0 of 25 |
| Wall time, buggy / fixed | 5.3 s / 4.4 s | 18 s / 14 s (86 s / 67 s with one preemption) | 0.7 s / 0.7 s |
| Peak memory | 475 MB / 491 MB | 500 MB / 495 MB (541 / 559 MB) | 156 MB / 180 MB |
| Lines of world | 61, and a 12-line door | 62, and a 3-line door | 50, and a 3-line door |
| Lines shared | checker 122, harness 76 | checker 122, harness 76 | crash explorer 92 |
| Nemia lines changed | 0 | 0 | 0 |
| Made to wait | nothing; the answer's fiber given a budget of 256 operations | nothing | nothing; a recursive removal split into its entries |
| Coarse cut | bounded to two preemptions: 17 of 109 on buggy, 0 of 117 on fixed, no false alarm, 84 s and 1.6 GB | no preemption: 1 of 6 on buggy, 0 of 6 on fixed | removal as one call: 0 of 20 on buggy, the bug hidden |
| New, beyond the review | nothing | a retry judged before the landing and written after it | nothing |

Wall time and peak memory are `/usr/bin/time -v` of the whole Vitest run, one at a time, on a laptop under WSL. A schedule count is
what the search ran, not the size of the space.

## How the commits were pinned

Each finding names the run that fixed it. The run's merged pull request gives its commits; the fix is the commit whose subject and
changed files match the finding, and the buggy commit is its first parent.

## What I knew before writing each world

The instruction was to write each world as an agent would who is told only the two parties, the state they share and the invariant in
one sentence. That is not what I was: I had read each finding's text, which names the function and the window. For case 2 and case 3 I
had also read the fix's diff before the world was written (to find the test helpers), so those two worlds are not blind. For case 1 I
had read the buggy verb and the store, not the fix. In no case did I choose a schedule: the worlds name actors and an invariant, and
the search found the order. What a world needed that the one sentence does not give is in each section, under *What had to be known*.

## Case 1: a duty's answer against a pass

**Invariant.** An answer given for asking N never settles another asking, and a True the verb accepts leaves the duty done.

**The parties.** A program answers a setup duty's first asking again (`dutyAnswered`, try 1). The daemon's pass (`tickRun`) runs over
the same run, which was retried after its teardown duty was asked: the pass opens every duty again and asks the setup duty a second
time.

**Losing trace** (buggy commit, the answer's fiber at 256 operations):

```
1  answer runs.exists > runs.read > duties.of
2  pass   runs.opened > runs.stamp > runs.find > refresh.stands > asks.read > asks.answers > runs.exists > runs.calledOff > duties.reopen > duties.ask > runs.settle
3  pass   asks.read > asks.answers
4  pass   runs.ids > runs.opened > runs.claims > forgetting.list
5  answer duties.answer
-- the answer for asking 1 was accepted, and database stands done at asking 2: asking 2 was never answered
```

With the answer aimed at the teardown duty instead (`PILOT_DUTY=teardown`), the same order gives the finding's second half: the True
is accepted and answered `pending`, and nothing was written (3 of 7 on buggy, 0 of 10 on fixed).

**The step cut decided it, again.** At the runtime's own budget (2048 operations) the verb reads and writes in one synchronous
stretch, and the search finds nothing on the buggy commit: 4 schedules, 0 violations. The window opens only if the fiber gives way
between `duties.of` and `duties.answer` (`src/condition/duty.verb.ts:82` and `:89` on the buggy commit), which an Effect fiber does
every 2048 operations counted from wherever the request began (`apps/api/src/objects/runs.ts:408` runs the verb inside a request's
fiber). The world cannot know that count, so it tries a small budget. Budgets of 256, 64, 16 and 4 all find it (7, 7, 13 and 23
schedules); the fixed commit is clean at all of them (10, 10, 20, 35).

**What had to be known.** The scenario: a duty is asked a second time only after a retry that follows a teardown asking. That is
eight lines of setup taken from an existing test of the same file. An agent told only "an answer and a pass share the duties" would
have had to find that the pass re-asks at all.

**Obstacles.** The test file's per-test hook resets the store's root; the generator drops the hook and the door does the same work per
schedule. The fixed commit writes the hook on several lines where the buggy one writes it on one, which broke the first generator.

## Case 2: a retry at a gate against its yes

**Invariant.** A retry at a gate of files is taken only while the step waits at its gate: once what follows the gate has succeeded, a
retry is refused and nothing is run again.

**The parties.** A person approves the gate (`APPROVE`). The daemon passes over the run three times (`advanceRun`), and the step after
the gate succeeds once it is filed. Another person retries the gate with words (`RETRY`), which at such a gate sends the work back.

**Losing trace** (buggy commit, no preemption):

```
 1  approve runs.exists > runs.read > runs.exists > runs.read
 2  approve asks.read > asks.read > asks.write > runs.read
 3  daemon  refresh.stands
 4  daemon  asks.read > asks.answers > runs.settle
 5  daemon  refresh.stands
 6  daemon  asks.read > asks.answers > runs.exists > runs.calledOff > runs.exists > runs.calledOff
 7  daemon  runs.settle
 8  daemon  refresh.stands
 9  daemon  asks.read > asks.answers > runs.settle
10  retry   runs.exists > runs.read
11  retry   asks.read > runs.exists > runs.read
12  retry   asks.read > asks.write
-- a retry of publish was taken after land had succeeded: implement stands at <run>-implement-try2 (pending)
```

This bug is an order of whole verbs, so it needs no interleaving inside one: the six orders of three actors are enough, and a plain
test would have found it too, had anyone written that order. The checker's part is that nobody had to think of the order.

**The search had to be bounded.** Every pass and every verb here runs `git`, each a true yield, so three actors give a space the
unbounded search did not finish in 14 minutes (about 1.3 s a schedule). Bounded to no preemption it is 6 schedules; to one, 57.

**New: the fix leaves a race, true on main.** With one preemption the fixed commit is not clean: 4 of 57 schedules.

```
 1  approve runs.exists > runs.read > runs.exists > runs.read
 2  approve asks.read > asks.read > asks.write > runs.read
 3  retry   runs.exists > runs.read
 4  retry   asks.read > runs.exists > runs.read
 5  daemon  refresh.stands
 ...
11  daemon  asks.read > asks.answers > runs.settle
12  retry   asks.read > asks.write
-- a retry of publish was taken after land had succeeded: implement stands at <run>-implement-try2 (pending)
```

The retry reads the run after the yes and before the follower is filed, which the fix allows on purpose ("approved with nothing after
it filed yet"). It then lists the branch's files, which runs `git` and gives way. The daemon files the follower and it succeeds. The
retry then writes its send-back from the record it read. The same world gives the same 4 of 57 on Nemia's main at `2bc9201248`:
`packages/agent-orchestrator/src/gate-files/answers.verb.ts`, `retryAtGate`, reads at line 245, judges at 249, gives way at 268
(`listedNow`) and writes at 269 (`sentBackWith`). `declineAtGate` (lines 213 to 230) has the same shape and was not driven.

What is not verified: how wide the window is in production. In the world the follower succeeds the instant it is filed; in production
it is a command that takes time, so "after it succeeded" needs a slow `git` under the retry. The narrower harm, a send-back written
after the follower was filed and before it ended, needs only one pass inside the retry's `git` calls, and was not measured apart.

**What had to be known.** That a pass is what files the follower, and that the board in the test settles tasks by hand, so the world's
daemon must end the follower itself. Both come from the test file's helpers.

## Case 3: a take-up cut by a kill

**Invariant.** After a take-up cut short at any point, and the next take-up, the session's folder holds the conversation whole.

**The parties.** One program, `claudeFolderReady`, on real files; the other party is the process's death.

**The checker cannot drive this, and why.** The code is synchronous `fs` calls. The checker parks an actor at a gate by a promise;
synchronous code cannot be parked, and nothing of the same process could run inside it anyway. What can happen inside it is a kill,
and the checker has no step that ends an actor for good and then runs something else. So this case has an explorer of its own,
`crash.ts` (92 lines): it runs the program once to count its writes, then once per write with a throw before it and before every write
after, then runs the recovery and asks the invariant.

**The cut, once more.** The defect is inside one call: `fs.rmSync(folder, { recursive: true })` is many writes on disk. With that call
as one write, the buggy commit shows 20 kills and no violation. With it replaced by the walk it stands for, one entry a write, it
shows 23 kills and 6 violations:

```
-- killed before write 17 (rmdir <id>/subagents): the session's folder holds the transcript and nothing beside it
-- killed before write 18 (rmdir projects/-srv/<id>): the session's folder holds the transcript and nothing beside it
-- killed before write 19 (unlink projects/-srv/<id>.jsonl): the session's folder holds the transcript and nothing beside it
-- killed before write 20 (rmdir claude/projects/-srv): the session's folder holds no transcript and nothing beside it
-- killed before write 21 (rmdir run.own/claude/projects): the session's folder holds no transcript and nothing beside it
-- killed before write 22 (rmdir run.own/claude): the session's folder holds no transcript and nothing beside it
```

The old folder is half removed, the new one stands whole beside it as `.next`, and the next take-up removes `.next` first because the
old folder is still there. The fixed commit puts the old folder aside by a rename before it removes it: 25 kills, 0 violations.

The first three lines are a loss the finding does not spell (the files beside the transcript, with the transcript kept); it is the
same window, so it is not counted as new.

**What had to be known.** That a recursive removal is not one step. Nothing in the one-sentence invariant says so; an agent that
models `rmSync` as a call gets a clean result on the buggy commit. This is the same lesson as the pilot's instant stand-ins, on the
other side: there a stand-in hid a wait, here a library call hides a sequence.

**Not done.** A kill during the recovery (two kills in a row). A kill between a `write` and its reaching the disk. `recordsTaken`, the
take-back, which the same explorer would drive.

## What a library must supply

**A common harness: yes, and it is small.** `harness.ts` (76 lines) names nothing of a case and served cases 1 and 2 unchanged:

- `gated(service, gate)` wraps any service whose methods answer an Effect, one or two levels deep, so each call passes the gate;
- `through(tag, program, gate)` provides that wrapped service to a program;
- `budgeted(program, ops)` gives one actor's fiber an operation budget;
- `checked(make)` explores, prints the traces and writes the result.

In the pilot those were written inside the world. A world is now its setup, its actors and its check: 61 and 62 lines.

**Two explorers, one shape.** Interleaving (`checker.ts`) and kill (`crash.ts`) are different searches, and a lifecycle bug is one or
the other, or both. They share the shape "make a fresh world, drive it one way, ask the invariant", and a library should offer the
kill as a step of the same scheduler: an actor ended at a gate, then a named recovery. Nemia has no seam for its `fs` calls, so here
the kill patches `node:fs`, which only works because the code calls `fs.x(...)` on the module object.

**Yield detection: what is settled and what is not.**

- A true yield is seen by a microtask queued when a call ends. That held in all three cases with interleaving.
- The yield that mattered in case 1, as in the pilot, was Effect's automatic one, and its place depends on a count the world cannot
  know. The library has to sweep it. Sweeping 256, 64, 16 and 4 cost seconds here and agreed; whether a sweep can miss a window is not
  shown.
- A synchronous call that is many steps on disk is invisible to both. The library needs a table of such calls (a recursive removal, a
  recursive copy, a write of a large file) and their expansion. Only the removal is written.
- The coarse cut gave no false alarm in cases 1 and 2 (the pilot's teardown case gave many). It cost 16 times the time and 3 times the
  memory in case 1, and found nothing the fine cut with a budget missed.

**What an agent must be told.** For each case, beyond the two parties and the invariant:

1. the scenario that makes the two parties meet (case 1: a retry after a teardown asking; case 2: a gate with a follower);
2. which stand-ins settle by hand, so the world settles them (case 2's follower);
3. which single calls are sequences (case 3's removal).

The first two are in the test file whose helpers the world borrows; an agent that reads that file gets them. The third is in no file
of the project.

**The helpers come from the project's own tests.** `gen.sh` takes a test file's lines above its first test, drops its per-test hooks
and appends a short door. That worked on three files of two packages with one fix to the script. It depends on the project writing its
helpers at the top of the file and not inside a `describe`.

**Bounding.** Case 2 shows the search needs a preemption bound as soon as the actors do real I/O, and that the bound decides what is
found: 0 shows the reviewed bug, 1 shows the new race. A library should run bounds 0, 1, 2 in turn and say which bound each finding
needed.

## Files

- `checker.ts`: the pilot's checker (`pilot/checker-main.ts`), unchanged.
- `harness.ts`: the shared harness.
- `crash.ts`: the kill explorer.
- `duty-world.ts`, `gate-world.ts`, `takeup-world.ts`: the three worlds; `*-door.ts.txt`: what `gen.sh` appends to the borrowed helpers.
- `gen.sh <clone> <case> <package> <test file> <world>`: puts a case into a clone of Nemia.

To run a case, in a clone of Nemia at the commit, with temporary `WF_ROOT` and `AE_ROOT`:

```
gen.sh <clone> duty   packages/agent-orchestrator test/duties.test.ts duty-world.ts
PILOT_OPS=256 PILOT_ATOMIC=1 PILOT_ALL=1 npx vitest run test/pilot.test.ts

gen.sh <clone> gate   packages/agent-orchestrator test/gate-files-walk.boundary.test.ts gate-world.ts
PILOT_BOUND=1 PILOT_ATOMIC=1 PILOT_ALL=1 npx vitest run test/pilot.test.ts

gen.sh <clone> takeup packages/agent-runtime src/harness/claude/taken.boundary.test.ts takeup-world.ts
npx vitest run src/harness/claude/pilot.test.ts
```

Without `PILOT_ATOMIC` every door call is a step (the coarse cut); `PILOT_RM=atomic` leaves a recursive removal one call.
