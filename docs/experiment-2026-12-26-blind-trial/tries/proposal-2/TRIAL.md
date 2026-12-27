# Trial: a declined proposal

> A proposal the person declined stays declined, and none of its objects is written once it is.

## Does it hold?

**No.** The second half is broken: a proposal's objects can all be written after the person's decline has succeeded.
The first half held in what I ran: the proposal still read `declined` at the end, because the applier's last status write is refused `Conflict`.

The cause, in `packages/agent-orchestrator/src/apply/apply.verb.ts`: `applyProgram` reads the proposal and checks that it is `approved` once
(lines 150-151). It then writes each object in a loop (181-195) without looking at the phase again. The only write that notices a decline is
the last one, of the proposal's own status (196), and by then the objects are written. The person sees a declined proposal whose changes are
in force, and nothing on the proposal says so. Both callers are affected: the tick's pass on an approved run-end proposal, and an approval
from another request.

The order can happen in production. The daemon and the api run in one process (`apps/api/src/main.ts`), and an Effect fiber gives way by
itself every 2,048 operations. The world is also `broken` at `budgets: [2048]`, the ordinary place, so moving that place is not needed.

I also raced the two programs with no tsverify at all, by a plain `Promise.allSettled` on the unwrapped programs. In one run of each, the
decline succeeded at revision 18 and the roles were written at 19 and 20 (the pass); it succeeded at 25 and they were written at 26 and 27
(the approval). That was a throwaway test, since deleted.

I changed no source.

## The last report of the search

From the last run, one report for each world, word for word.

While the pass applies it:

```text
NotSwept: broken, with 1 forced switch: declined, and then written: Role first, Role second
  1. applier starts, calls proposals.proposals.read  (person could go)
  2. person starts, calls proposals.proposals.read, proposals.proposals.write  (forced; applier could go)
  3. person goes on from proposals.proposals.write  (applier could go)
  4. applier goes on from a yield after proposals.proposals.read, calls roles.roles.read
  5. applier goes on from a yield after roles.roles.read, calls roles.roles.read, roles.roles.write
  6. applier goes on from roles.roles.write, calls roles.roles.write
  7. applier goes on from roles.roles.write, calls proposals.proposals.write
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 16 steps (78 ms)
  limits: 1 forced switch, 10000 orders, 25000 ms, 100000 steps an order, patience 200 ms
  ended in an error: person in 1 order, at first Conflict: implementer-751jj is applied: only a proposal waiting or approved is declined.
  ended in an error: applier in 1 order, at first Conflict: the proposal implementer-hx2tg of declined changed since it was read (it is at 28, not 27): read it again and write from what you read.
```

While an approval applies it:

```text
NotSwept: broken, with 1 forced switch: declined, and then written: Role first, Role second
  1. applier starts, calls proposals.proposals.read, proposals.proposals.write  (person could go)
  2. applier goes on from proposals.proposals.write, calls proposals.proposals.read  (person could go)
  3. person starts, calls proposals.proposals.read, proposals.proposals.write  (forced; applier could go)
  4. person goes on from proposals.proposals.write  (applier could go)
  5. applier goes on from a yield after proposals.proposals.read, calls roles.roles.read
  6. applier goes on from a yield after roles.roles.read, calls roles.roles.read
  7. applier goes on from a yield after roles.roles.read, calls roles.roles.write
  8. applier goes on from roles.roles.write, calls roles.roles.write
  9. applier goes on from roles.roles.write, calls proposals.proposals.write
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 4 orders, 2 with no forced switch, 2 with 1 forced switch; 24 steps (86 ms)
  limits: 1 forced switch, 10000 orders, 25000 ms, 100000 steps an order, patience 200 ms
  ended in an error: person in 1 order, at first Conflict: implementer-22sgg is applied: only a proposal waiting or approved is declined.
  ended in an error: applier in 2 orders, at first Forbidden: implementer-6rw8a is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-6rw8a -n declined, or the board.
```

## The command

```sh
cd packages/agent-orchestrator && npx vitest run test/proposal-declined.test.ts
```

It exits 1: **both tests fail today, and so does the package's suite**, until the code is fixed. I did not loosen the invariant to make them
pass.

## What the skill asks to be reported

- **Verdict**: `broken`, in both worlds. The search is experimental.
- **Actors**: `applier` and `person`. In the first world the applier is `applyProgram`, called as `proposalsPass` calls it, with the run's
  state given as `succeeded`; in the second it is `approveProgram`. The person is `declineProgram` in both.
- **Scenario**: a proposal that creates two Roles, neither of them there. In the first world it is a run-end proposal already approved; in the
  second it is waiting. The store is the real SQLite keyspace, on a scratch root.
- **Orders tried**: 3 for the pass and 4 for the approval, with 1 forced switch allowed. The search stops at the first order that breaks.
- **Budgets**: the test tries 256, 64, 16 and 4, and stops at 256. In throwaway probes I ran budgets one at
  a time: the pass was `broken` at each of 2048, 1024, 512, 256, 64, 16 and 4, and the approval at 2048, 1024, 512 and 256. I have no
  result to give for the approval at 64, 16 and 4: my output was cut before them. No report named a budget at which no actor could step in.
- **Calls taken to wait**: no report had that line.
- **Waits**: the calls to the proposal store and the role store are wrapped. SQLite here is synchronous, so these calls hold no real wait, and
  I made none up. I found no promise or sleep in the apply path, by reading and grep, not by a tool that proves it. What lets the other actor
  in at 2048 is the fiber's own yield: the traces say `goes on from a yield after roles.roles.read`.
- **The actors meet**: with an invariant that returns `"look"` and each actor listed first in turn, the applier wrote both roles when first,
  and the person wrote the decline when first.
- **Seen `broken`, and on what**: on the code as it is, with no bug planted.
- **Seen clean**: with a throwaway guard in the test that read the phase again before each role's write, both worlds were clean at 256 and
  `broken` at 64, where the decline landed between the guard's read and the write. So the invariant can be met, and **a second read before
  each write narrows the gap without closing it**: the check and the write must be one step.
- **Left out**:
  - another process, such as `nemia tick` beside the daemon;
  - a kill between two writes, alone or while another actor goes on. `exploreKills` does not see SQLite's writes;
  - every object kind but Role, and proposals that update or delete;
  - calls that are not wrapped (the run, factory and definition reads), and what a wrapped call does inside;
  - more than two actors, and more than one forced switch;
  - the orders after the first broken one. The search stopped there, so "stays declined" is checked only in the few orders tried.

## Other checks

On the new test file, the typecheck of the package's tests and the lint pass. I did not run the whole suite.
