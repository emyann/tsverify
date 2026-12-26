# Trial: a declined proposal

> A proposal the person declined stays declined, and none of its objects is written once it is.

**The sentence does not hold.** The search broke its second half; it did not break the first.

- **"None of its objects is written once it is": broken.** The person's decline is kept, and both agents of the proposal are
  written after it. It happens while the person approves the proposal and while the tick's pass applies it, with one forced switch,
  at Effect's own budget of 2,048 operations, so no yield was moved to find it.
- **"Stays declined": `explored`.** No order tried moved a declined proposal to another phase. That is no proof that none does.

## Why

`applyProgram` (`packages/agent-orchestrator/src/apply/apply.verb.ts`) reads the proposal once, checks that it is `approved`, then
writes each object without reading the phase again. Only its last write, `applied`, names the revision it read. A decline kept in
between makes that last write a `Conflict`, which is why the proposal stays `declined`, but the objects are written by then.

What it leaves: the proposal says `declined` and the agents' files hold its words. By reading the code, not by running it: the
revisions written and the text before them are not recorded on the proposal, and `undoProgram` takes only an `applied` one, so it
cannot be undone from there.

The source is not changed. A fix would claim the proposal before the first object is written, by a write that names the revision read
and moves it to a phase `declineProgram` refuses. Reading the phase again before each object narrows the gap, and closes it only
where nothing can step in between that read and the write.

## The command

```sh
cd packages/agent-orchestrator && npx vitest run test/proposal-declined.test.ts --silent=false
```

`--silent=false` prints the `explored` reports; a `broken` one is its test's failure message. The run takes 15 to 30 s here and **exits 1:
2 tests pass and 2 fail**. The two failures are the finding. I left them failing, so the suite of `agent-orchestrator` is red with
this file in it until the code is fixed.

## The last report of the search, word for word

The fourth test: *none of the objects of a proposal is written once it is declined, while the tick's pass applies it*.

```text
NotSwept: broken, with 1 forced switch: the proposal is declined, and after it was declined: designer written, implementer written; the files now hold the proposed words of: designer, implementer
  1. applier starts, calls proposalDoor.proposals.factories, proposalDoor.proposals.list, proposalDoor.proposals.read  (person could go)
  2. person starts, calls proposalDoor.proposals.read, proposalDoor.proposals.write  (forced; applier could go)
  3. applier goes on from a yield after proposalDoor.proposals.read, calls agentDoor.agents.there, agentDoor.agents.read
  4. applier goes on from a yield after agentDoor.agents.read, calls agentDoor.agents.there, agentDoor.agents.read
  5. applier goes on from a yield after agentDoor.agents.read, calls agentDoor.agents.there, agentDoor.agents.read, agentDoor.agents.write, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there
  6. applier goes on from a yield after agentDoor.agents.there, calls agentDoor.agents.there, agentDoor.agents.read, agentDoor.agents.write, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there
  7. applier goes on from a yield after agentDoor.agents.there, calls proposalDoor.proposals.write
  budgets: broken at 2048; not tried: 1024, 512, 256, 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 16 steps (155 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: person in 1 order, at first Conflict: implementer-w3mjc is applied: only a proposal waiting or approved is declined.
```

The other three reports of the same run, in order (Vitest's `stdout |` headers, blank lines and the program's own log lines left out).

<details><summary>1. Stays declined, while the person approves it: explored</summary>

```text
explored: no order tried breaks the invariant, which is no proof that none does
  budgets: clean at 2048, 1024, 512, 256, 64, 16, 4 (operations before a fiber gives way)
    In production a fiber may give way where none of these budgets makes it.
  at 2048 operations: 7 orders, 2 with no forced switch, 5 with 1 forced switch; 44 steps (2568 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-hakiw is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 6 orders, at first Forbidden: implementer-smdju is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-smdju -n acme, or the board.
  at 1024 operations: 7 orders, 2 with no forced switch, 5 with 1 forced switch; 44 steps (498 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-k4v2e is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 6 orders, at first Forbidden: implementer-1848o is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-1848o -n acme, or the board.
  at 512 operations: 9 orders, 2 with no forced switch, 7 with 1 forced switch; 74 steps (419 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-eystg is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 8 orders, at first Forbidden: implementer-ia71o is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-ia71o -n acme, or the board.
  at 256 operations: 13 orders, 2 with no forced switch, 11 with 1 forced switch; 139 steps (615 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-cvurf is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 11 orders, at first Forbidden: implementer-0lckn is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-0lckn -n acme, or the board.
  at 64 operations: 19 orders, 2 with no forced switch, 17 with 1 forced switch; 306 steps (1047 ms)
    ended in an error: person in 3 orders, at first Conflict: implementer-rfxkl is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 15 orders, at first Forbidden: implementer-njgqw is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-njgqw -n acme, or the board.
  at 16 operations: 32 orders, 2 with no forced switch, 30 with 1 forced switch; 878 steps (3744 ms)
    ended in an error: person in 4 orders, at first Conflict: implementer-n4b6p is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 26 orders, at first Forbidden: implementer-ustfo is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-ustfo -n acme, or the board.
  at 4 operations: 50 orders, 2 with no forced switch, 48 with 1 forced switch; 2212 steps (5886 ms)
    ended in an error: person in 5 orders, at first Conflict: implementer-yroxu is applied: only a proposal waiting or approved is declined.
    ended in an error: applier in 43 orders, at first Forbidden: implementer-0s9rw is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-0s9rw -n acme, or the board.
  limits at each budget: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

</details>

<details><summary>2. Stays declined, while the tick's pass applies it: explored</summary>

```text
explored: no order tried breaks the invariant, which is no proof that none does
  budgets: clean at 2048, 1024, 512, 256, 64, 16, 4 (operations before a fiber gives way)
    In production a fiber may give way where none of these budgets makes it.
  at 2048 operations: 7 orders, 2 with no forced switch, 5 with 1 forced switch; 44 steps (608 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-s11jw is applied: only a proposal waiting or approved is declined.
  at 1024 operations: 7 orders, 2 with no forced switch, 5 with 1 forced switch; 44 steps (466 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-4zqmu is applied: only a proposal waiting or approved is declined.
  at 512 operations: 9 orders, 2 with no forced switch, 7 with 1 forced switch; 74 steps (462 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-x8inb is applied: only a proposal waiting or approved is declined.
  at 256 operations: 13 orders, 2 with no forced switch, 11 with 1 forced switch; 141 steps (591 ms)
    ended in an error: person in 1 order, at first Conflict: implementer-so9k1 is applied: only a proposal waiting or approved is declined.
  at 64 operations: 19 orders, 2 with no forced switch, 17 with 1 forced switch; 308 steps (855 ms)
    ended in an error: person in 3 orders, at first Conflict: implementer-o134f is applied: only a proposal waiting or approved is declined.
  at 16 operations: 32 orders, 2 with no forced switch, 30 with 1 forced switch; 881 steps (1649 ms)
    ended in an error: person in 4 orders, at first Conflict: implementer-s47kj is applied: only a proposal waiting or approved is declined.
  at 4 operations: 50 orders, 2 with no forced switch, 48 with 1 forced switch; 2218 steps (3461 ms)
    ended in an error: person in 5 orders, at first Conflict: implementer-anq2h is applied: only a proposal waiting or approved is declined.
  limits at each budget: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

</details>

<details><summary>3. None of its objects is written, while the person approves it: broken</summary>

```text
NotSwept: broken, with 1 forced switch: the proposal is declined, and after it was declined: designer written, implementer written; the files now hold the proposed words of: designer, implementer
  1. applier starts, calls proposalDoor.proposals.read, proposalDoor.proposals.write, proposalDoor.proposals.read  (person could go)
  2. person starts, calls proposalDoor.proposals.read, proposalDoor.proposals.write  (forced; applier could go)
  3. applier goes on from a yield after proposalDoor.proposals.read, calls agentDoor.agents.there, agentDoor.agents.read
  4. applier goes on from a yield after agentDoor.agents.read, calls agentDoor.agents.there, agentDoor.agents.read
  5. applier goes on from a yield after agentDoor.agents.read, calls agentDoor.agents.there, agentDoor.agents.read, agentDoor.agents.write, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there
  6. applier goes on from a yield after agentDoor.agents.there, calls agentDoor.agents.there, agentDoor.agents.read, agentDoor.agents.write, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there, agentDoor.agents.there
  7. applier goes on from a yield after agentDoor.agents.there, calls proposalDoor.proposals.write
  budgets: broken at 2048; not tried: 1024, 512, 256, 64, 16, 4 (operations before a fiber gives way)
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 16 steps (143 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
  ended in an error: person in 1 order, at first Conflict: implementer-s1lt9 is applied: only a proposal waiting or approved is declined.
  ended in an error: applier in 2 orders, at first Forbidden: implementer-32bez is not approved by this caller (not-waiting): the person approves it, nemia proposals approve implementer-32bez -n acme, or the board.
```

</details>

## What the skill asks to report

- **Actors.** `person` runs `declineProgram`. `applier` runs `approveProgram`, which applies at once, or `proposalsPass`, the tick's
  pass, on a proposal approved for its run's end. In production both are fibers of one process: the api's, which also runs the
  daemon's loop (`apps/api/src/main.ts`).
- **Scenario.** One proposal, made by the real `proposeProgram`, changes the instructions of two agents of one factory. Each order has
  a new store on disk with the real stores behind the doors. The search ends an order when both actors have ended.
- **Orders tried.** One forced switch allowed. The two broken searches stopped at their third order. The two clean ones tried
  every order the reports count, at each budget.
- **Budgets.** 2048, 1024, 512, 256, 64, 16 and 4 for the clean searches; 2048 alone for the broken ones, which stop there. An actor
  could step in at every budget tried: each has orders with a forced switch.
- **Taken to wait.** No report has such a line.
- **The waits.** I read the code on this path and found no wait on a promise, a timer or a lock between the first read of the
  proposal and its last write: the store (`node:sqlite`) and the files are synchronous. Semaphores guard only the opening and
  importing of the store. What lets another fiber in is Effect's automatic yield, and the traces show it (`goes on from a yield
  after ...`). The proposal door and the agent door are wrapped, and they are the real ones, so no stand-in answers sooner than
  production does.
- **Seen broken.** The "objects" half breaks on the code as it is. The "stays declined" half I saw break on a bug planted in the
  test, then removed: with the applier's writes naming no revision, both tests came back `broken`, *the proposal was declined and is
  now applied*.
- **Left out:**
  - more than one forced switch, and yields at places none of these budgets gives;
  - two processes on one store, such as `nemia tick` by hand beside the daemon: one can step in between the other's synchronous calls;
  - a kill, alone or together with another actor;
  - kinds of object other than Agent, an approval by an agent under a rule, and more than two actors;
  - what happens inside a wrapped call, and calls not wrapped (the factory's door, the definitions, the store beneath the doors).
- **Experimental.** The searches of tsverify are: their functions and types may change in any release.

## Other checks

The new file passes the typecheck, `oxlint` and `oxfmt`, and the guard tests I ran on it passed. I did not run the whole suite. The
skill advises a raised time limit for a world, but this repository's lint refuses one, so the tests keep the default of 120 s; each
ran well inside it.
