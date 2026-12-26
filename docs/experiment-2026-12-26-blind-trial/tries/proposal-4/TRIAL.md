# Trial: a declined proposal

> A proposal the person declined stays declined, and none of its objects is written once it is.

**The sentence does not hold.** Its second half breaks: an object of the proposal can be written after the person's decline
was accepted. Its first half, "stays declined", broke in no order tried. That is `explored`, which is no proof.

No source file was changed. The world is `packages/agent-orchestrator/test/proposal-declined.test.ts`. Both its tests **fail**,
because of the code, and I left them failing: they will turn the package's suite red until the code is fixed.

## The command

```sh
cd packages/agent-orchestrator && npx vitest run test/proposal-declined.test.ts
```

## What goes wrong

`applyProgram` (`packages/agent-orchestrator/src/apply/apply.verb.ts:143`) reads the proposal once and checks that it is
`approved`. It then writes each object (line 181) and writes the proposal back only at the end (line 196). `declineProgram`
accepts an `approved` proposal, so a decline can land between that read and the object writes:

1. The apply reads the proposal: `approved`.
2. The person declines it. The decline is accepted, at revision 10.
3. The apply writes the first Role, at revision 11, then the second.
4. The apply's write back is refused `Conflict`, since the proposal moved.

The person is left with a proposal that says `declined` while its objects are in force. In the tick's case, the only trace is a
logged warning that the proposal "was not acted on this pass".

The order can happen in production, within one process. The api serves approve and decline by these same programs, and the
finding also came at Effect's own budget of 2,048 operations (`budgets: [2048]`), with no yield moved.

## The last report of the search, word for word

The decline against the tick's pass:

```text
NotSwept: broken, with 1 forced switch: the proposal was declined at revision 10, and its Role first was written after it, at revision 11
  1. tick starts, calls proposal door.proposals.factories, proposal door.proposals.list  (person could go)
  2. tick goes on from proposal door.proposals.list, calls proposal door.proposals.read  (person could go)
  3. person starts, calls proposal door.proposals.read, proposal door.proposals.write  (forced; tick could go)
  4. person goes on from proposal door.proposals.write  (tick could go)
  5. tick goes on from a yield after proposal door.proposals.read, calls role door.roles.read
  6. tick goes on from a yield after role door.roles.read, calls role door.roles.read, role door.roles.write
  7. tick goes on from role door.roles.write, calls role door.roles.write
  8. tick goes on from role door.roles.write, calls proposal door.proposals.write
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 4 orders, 2 with no forced switch, 2 with 1 forced switch; 23 steps (182 ms)
  limits: 1 forced switch, 10000 orders, 25000 ms, 100000 steps an order, patience 200 ms
```

The decline against the approval:

```text
NotSwept: broken, with 1 forced switch: the proposal was declined at revision 10, and its Role first was written after it, at revision 11
  1. approver starts, calls proposal door.proposals.read, proposal door.proposals.write  (person could go)
  2. approver goes on from proposal door.proposals.write, calls proposal door.proposals.read  (person could go)
  3. person starts, calls proposal door.proposals.read, proposal door.proposals.write  (forced; approver could go)
  4. person goes on from proposal door.proposals.write  (approver could go)
  5. approver goes on from a yield after proposal door.proposals.read, calls role door.roles.read
  6. approver goes on from a yield after role door.roles.read, calls role door.roles.read, run door.runs.read
  7. approver goes on from run door.runs.read, calls role door.roles.write
  8. approver goes on from role door.roles.write, calls role door.roles.write
  9. approver goes on from role door.roles.write, calls proposal door.proposals.write
  budgets: broken at 256; not tried: 64, 16, 4 (operations before a fiber gives way)
  tried: 4 orders, 2 with no forced switch, 2 with 1 forced switch; 24 steps (103 ms)
  limits: 1 forced switch, 10000 orders, 25000 ms, 100000 steps an order, patience 200 ms
```

## What the skill asks to be reported

- **Actors and scenarios.** The person's `declineProgram` runs against one of two actors:
  - the tick's `proposalsPass`, on a proposal approved to apply at its run's end, the run judged succeeded;
  - `approveProgram`, on a proposal that is waiting and applies at approval.

  Each proposal creates two Roles, on a fresh store for every order.
- **Tried.** 4 orders in each world, 1 forced switch allowed, broken at budget 256. The search stops at its first finding, so
  64, 16 and 4 were not tried for the whole sentence.
- **The first half alone.** In a temporary copy that checked only the phase, both worlds were `explored` at all four budgets
  (256, 64, 16, 4) with 1 forced switch: 64 orders against the tick and 70 against the approval. The other actor stepped in
  at every budget. No call was on the `taken to wait` line.
- **The waits.** The programs, the doors and the SQLite keyspace are the real ones; the engine and the place are the project's
  test stand-ins. The proposal, role and run doors are wrapped. In the paths run here I found no timer or promise: the
  database is synchronous, and a fiber gives way at Effect's automatic yield or at a lock. At 256, some of the steps that "go on from"
  a call are therefore probably such yields, not waits of the store. I made no door wait artificially.
- **The actors meet.** With an invariant that returns `"look"` and each actor listed first in turn, the apply wrote both
  Roles when it went first. When the person went first, the decline was written and the apply wrote nothing.
- **Seen `broken`** on the code as it is; no bug was planted.
- **Left out:**
  - objects other than Roles, updates of existing objects, an agent as approver, and factory upgrades;
  - more than one forced switch, and three actors at once;
  - calls that are not wrapped, such as file reads and the definition index, and what a wrapped call does inside;
  - two processes on one store (a `nemia tick` beside the daemon), which this search cannot see;
  - a kill between two writes: `exploreKills` does not see SQLite's writes, so that was not searched.
- **The search is experimental**, and its functions may change in any release.

## Checks

The orchestrator's source and test typechecks pass, as do lint and format on the new file, and `test/words.test.ts` (10 tests).
I did not run the rest of the suite or `npm run rules`. The temporary copies were deleted. The run at 2,048 used a copy made just
before a last change to how the test's engine is provided; the calls and the finding were the same.
