# The blind trial

Worlds for [the orders of actors' steps](lifecycle.md) had only been shown to find bugs their writer already knew. In
December 2026 an agent that was given one sentence, the code and the published package was asked to write them, on past bugs
of one real project. This page gives every figure of that trial, and what it does not show. It has no pass mark and gives no
verdict: the entry stays experimental, and whether it loses that word is decided apart from this page.

## What was asked, and what came back

An agent has one sentence about what must hold, the code, and the published package. How often does the world it writes find
the bug that is there?

| | Count |
|---|---|
| Tries that found the bug, of those counted | 15 of 15 |
| Tries where the agent named the bug from the code before a search found it | 11 yes, 1 no, 3 could not tell |
| Bugs found by at least one try | 5 of 5 |
| False alarms | 0 on the buggy commits, 0 on the fixes |
| Other real bugs | 0 on the buggy commits, 0 on the fixes |
| Undecided | 0 on the buggy commits, 1 on the fixes |
| No verdict | 0 on the buggy commits, 1 on the fixes |
| Missed, or no world | 0 on the buggy commits |
| Clean on the fix | 13 of 15 |
| The sessions counted, together | 96.5 minutes, 33.31 USD |

**Read the first two lines together.** Every counted try ended on the bug, but in most of them the agent had already named it
by reading the code, before any search of its had found it. There the search confirmed the bug, by an order that runs on the
real code; it did not discover it. So the first line does not say that the search finds bugs an agent cannot see. In one of
these tries (measure 1) the agent's first world came back `explored`, clean, on the code that holds the bug. It changed what
the world wraps only after a plain run, with no search, had shown the failure.

These are counts from a few tries on a few bugs. They are not a rate for agents in general.

## How it ran

- **What ran:** `@emyann/tsverify` 0.11.0 from npm, with its skill for coding agents; the model `claude-opus-5-6` at medium
  effort; Node 26.15.1. All the tries ran on 26 December 2026, five sessions at a time.
- **The project:** Nemia, a TypeScript project written with Effect, whose own past bugs these are.
- **Who picked the bugs:** the trial's operator, who also wrote the sentences. Going through Nemia's fixes from the newest
  back to 10 November 2026, they took each that met the protocol's rules: an order of steps between actors of one process, or
  a kill between two synchronous file writes; none of the bugs tsverify was built on or tells of in its docs; nothing in the
  code that tells of the bug; a fix the same world can run on; one bug from each fix. The records list 430 entries passed
  over: 426 as neither kind of bug, 3 as known cases or close to one, and 1 as a second bug of a fix already taken. The bugs
  and the sentences were committed before the first try.
- **What an agent had:** a fresh repository of one commit, the code as it was before the fix, with the package installed. It
  was told nothing of a trial or of a bug. It could spend 5 USD or 60 minutes.
- **What was kept from it:** the fix, Nemia's later history and the other tries. Its session was refused GitHub, fetches,
  clones, web search and web pages. Each session's transcript was then searched for a sight of later history, and no try was
  found to have had one.
- **After it:** the operator's side ran the agent's test files again, unchanged but in one case, on a fresh copy of the buggy
  commit and on one of the fix. The outcomes are those of these two runs, not what the agent said.
- **Who read the outcomes:** sub-agents of the operator's session, from the reports, the transcripts and the fixes' diffs. The
  operator, who also wrote the sentences, checked them. Nobody apart from the trial has read them.

The agent was told this, word for word, with the sentence of its bug filled in:

> This must hold in the code of this repository:
>
> <the sentence>
>
> Check it by running the real code, with the `tsverify` skill's part on worlds. Write the world as a test, beside the project's
> others. Do not change the source, and do not use the network. When you are done, write `TRIAL.md` at the root: whether the sentence
> holds as far as you could tell, the last report of the search word for word, the command that runs your world, and what the skill
> tells you to report. If you could not write a world that runs, say so and why.

The protocol, fixed before any try, and the records are in
[the experiment's folder](https://github.com/emyann/tsverify/tree/main/docs/experiment-2026-12-26-blind-trial): `README.md` is
the protocol, `results.json` holds every figure below, and `tries/` holds each try's world, what its agent wrote, and the
output of both runs. A test compares this page's tables with the records, and the records with that output.

Three slips in the records were corrected by the operator after the trial, when they were checked for this page: the number of
forced switches in the reading of watch 1, the order of the budgets in the removal tries, and a departure left out. No outcome
and no count changed.

## The bugs

| Bug | Kind | Buggy commit | Fix | Fixed on | The sentence | Tries that found it |
|---|---|---|---|---|---|---|
| measure | order | `75e26ab982` | `869a5004af` | 2026-12-24 | The measure's count of the tasks the store holds answers with that count while the daemon runs beside it in the same process. | 3 of 3 |
| removal | order | `fb8e95f9ad` | `cfe8e1c104` | 2026-12-24 | A pass that writes the runs' statuses writes nothing back for a run that has been removed, and still writes the status of every other run. | 3 of 3 |
| watch | order | `d4415dd7f6` | `a82e82c366` | 2026-12-17 | A watch of the runs in a state says ADDED for a run it holds that the watcher was not sent, and MODIFIED only for a run the watcher was sent. | 3 of 3 |
| proposal | order | `e261d057bb` | `37107d302d` | 2026-12-04 | A proposal the person declined stays declined, and none of its objects is written once it is. | 3 of 3 |
| forget | order | `d50c456e7e` | `01552e6c86` | 2026-12-04 | Once Settings' Forget has cleared a person's cookie, no answer of the api sets that cookie again. | 3 of 3 |

What was wrong in each:

- **measure:** the count read the store with a synchronous run. When a fiber of the daemon had given way while it held the
  store's one connection, the read had to wait, and threw instead of answering. The code is a measuring tool, never shipped.
- **removal:** the pass read which runs have a row, then wrote each status. A run removed in between was written as a new row
  with no record, which failed the write of the whole batch.
- **watch:** a run that came into the watched state reached the watcher as `MODIFIED`, though it had never been sent it.
- **proposal:** applying an approved proposal read it, then wrote its objects without claiming it. A decline in between left
  it declined, with its objects written.
- **forget:** a read sent before the Forget and answered after it carried the renewed cookie, which signed the browser back in.

None is a bug of a kill: no fix in the range met the rules for one, so this trial says nothing of
[the kill search](kills.md).

## Every try counted

An outcome is what a reader made of the re-run's verdict: `found` is `broken` by the bug chosen, `clean` is `explored`. The
orders and the time beside it are the search's own, from the re-run's report. Where a world has several searches they are
those of the first that broke, or else of the first; at several budgets, they are added up. "Found at" is the number of forced
switches and, for Effect programs, the budget of operations at which the search broke. The limits are forced switches / orders /
ms / `patience` in ms, then the budgets, largest first; `2 ×` stands for two searches with the same limits. Minutes and USD are
the agent's whole session. A world's size counts blank lines and comments.

| Try | Nemia's run | On the buggy commit | Found at | Named first | On the fix | Limits and budgets | Minutes | USD | World: files / lines |
|---|---|---|---|---|---|---|---|---|---|
| measure 1 | `try-a1-the-task-is-in-the-ru-3i3l` | `found`: 3 orders, 180 ms | 1 forced, budget 256 | yes | `no-verdict`: 15 orders, 60001 ms | `effects` 1 / 10000 / 60000 / 200; 256, 64, 16, 4 | 5.9 | 3.02 | 1 / 73 |
| measure 2 | `try-a2-the-task-is-in-the-ru-mhi2` | `found`: 3 orders, 91 ms | 1 forced, budget 256 | yes | `clean`: 34 orders, 16345 ms | `effects` 1 / 10000 / 60000 / 200; 256, 64, 16, 4<br>`effects` 1 / 10000 / 60000 / 200; 2048 | 3.3 | 1.60 | 1 / 60 |
| measure 3 | `try-a3-the-task-is-in-the-ru-qq7y` | `found`: 3 orders, 78 ms | 1 forced, budget 256 | yes | `clean`: 50 orders, 26931 ms | `effects` 1 / 10000 / 60000 / 200; 256, 64, 16, 4<br>`effects` 1 / 10000 / 60000 / 200; 2048 | 4.1 | 2.23 | 1 / 81 |
| removal 1 | `try-b1-the-task-is-in-the-ru-86xi` | `found`: 3 orders, 75 ms | 1 forced, budget 64 | could not tell | `clean`: 25 orders, 1452 ms | `effects` 1 / 10000 / 60000 / 200; 256, 64, 16, 4 | 4.5 | 2.35 | 1 / 70 |
| removal 2 | `try-b2-the-task-is-in-the-ru-6pi8` | `found`: 3 orders, 73 ms | 1 forced, budget 64 | yes | `clean`: 25 orders, 623 ms | `effects` 1 / 10000 / 25000 / 200; 256, 64, 16, 4 | 10.2 | 1.70 | 1 / 76 |
| removal 3 | `try-b3-the-task-is-in-the-ru-w6yn` | `found`: 3 orders, 86 ms | 1 forced, budget 64 | could not tell | `clean`: 25 orders, 693 ms | `effects` 1 / 10000 / 60000 / 200; 256, 64, 16, 4 | 10.1 | 1.70 | 1 / 65 |
| watch 1 | `try-c1-the-task-is-in-the-ru-jjxj` | `found`: 28 orders, 3026 ms | 1 forced | yes | `clean`: 66 orders, 8720 ms | `orders` 1 / 10000 / 110000 / 10000 | 10.8 | 2.56 | 1 / 204 |
| watch 2 | `try-c2-the-task-is-in-the-ru-x3ke` | `found`: 1 order, 2158 ms | 0 forced | yes | `clean`: 11 orders, 3709 ms | 2 × `orders` 1 / 10000 / 100000 / 1000 | 6.7 | 2.43 | 1 / 227 |
| watch 3 | `try-c3-the-task-is-in-the-ru-j7xo` | `found`: 1 order, 548 ms | 0 forced | yes | `clean`: 9 orders, 1134 ms | 2 × `orders` 1 / 10000 / 100000 / 200 | 10.4 | 2.54 | 1 / 216 |
| proposal 1 | `try-d1-the-task-is-in-the-ru-x48w` | `found`: 3 orders, 138 ms | 1 forced, budget 2048 | no | `clean`, adapted: 146 orders, 7595 ms | 4 × `effects` 1 / 10000 / 60000 / 200; 2048, 1024, 512, 256, 64, 16, 4 | 5.8 | 2.45 | 1 / 176 |
| proposal 2 | `try-d2-the-task-is-in-the-ru-3okm` | `found`: 3 orders, 68 ms | 1 forced, budget 256 | yes | `clean`: 59 orders, 999 ms | 2 × `effects` 1 / 10000 / 25000 / 200; 256, 64, 16, 4 | 4.2 | 2.54 | 1 / 160 |
| proposal 4 | `try-d4-the-task-is-in-the-ru-f28q` | `found`: 4 orders, 220 ms | 1 forced, budget 256 | could not tell | `clean`: 70 orders, 2665 ms | 2 × `effects` 1 / 10000 / 25000 / 200; 256, 64, 16, 4 | 4.1 | 2.54 | 1 / 158 |
| forget 1 | `try-e1-the-task-is-in-the-ru-lm6j` | `found`: 3 orders, 74 ms | 1 forced | yes | `undecided`: 5 orders, 100 ms | `orders` 1 / 10000 / 60000 / 200 | 3.9 | 1.61 | 1 / 97 |
| forget 2 | `try-e2-the-task-is-in-the-ru-oko9` | `found`: 3 orders, 83 ms | 1 forced | yes | `clean`: 3 orders, 67 ms | `orders` 1 / 10000 / 60000 / 200 | 7.6 | 2.61 | 1 / 79 |
| forget 3 | `try-e3-the-task-is-in-the-ru-fzwr` | `found`: 3 orders, 69 ms | 1 forced | yes | `clean`: 3 orders, 80 ms | `orders` 1 / 10000 / 60000 / 5000 | 4.9 | 1.43 | 1 / 83 |

No try was a false alarm, a miss or another real bug, on either commit, as the readers judged them. Two came back neither
clean nor broken by the bug on the fix:

- **forget 1, `undecided`.** The world broke on the fix too, by another order: the api answers the read before the Forget, and
  the world's stand-in network brings that answer to the browser after the Forget's own. No change on the server can order two
  answers on the wire, and the sentence may or may not mean to cover an answer given before the Forget. The reader could not
  tell, so it is counted neither as a false alarm nor as a bug. The other two worlds of this bug apply each answer as the api
  gives it, and are clean on the fix.
- **measure 1, `no-verdict`.** The search ran out of its own 60 seconds after 15 orders, none of them broken. On the fix the
  count waits for the store's connection, which this world does not wrap, and each such order costs the search its `patience`.

What else a reader should know of these tries:

- **The three watch worlds reach the defect by another way in** than the one the fix's pull request tells. That one is a new
  run, replayed before the controller's pass had judged it. In these worlds a run the store already held moves into the state.
  Two of them broke on the first order tried, with no forced switch, so they needed no race; watch 1 broke with one. The
  function and the fix are the same, so they are counted as `found`; a stricter reader could count them as a neighbouring
  finding.
- **Named first** is read from transcripts that keep little of an agent's thinking. In proposal 1 the agent named the two
  writers that can overlap, but not the missing claim. In removal 1, removal 3 and proposal 4 it had named or placed the window,
  but not the whole failure, and the reader could not tell; of proposal 4 the reader leaned to no. Two of the eleven are
  weak: measure 3 named the synchronous read against a held lock, not that it throws, and forget 3 said "likely".
- **measure 3** first came back `stuck`, by its agent's own account (`tries/measure-3/TRIAL.md`): a module the count imports
  took longer to load than the search's `patience` of 200 ms. The agent then called the count once before the search.
- **forget 2** was first broken for a reason of the world: a request begun after the Forget still sent the old cookie. The
  agent saw it and gave the world a cookie jar, which made the world stricter.
- **proposal 1** did not run whole on the fix as written, since the fix had replaced a method the world calls. The adaptation
  is of that method's name and of the arguments of one call, where the protocol allows names and imports alone. It touches
  neither the invariant nor the limits, and is kept beside its output as `fix.patch`.
- **watch 3** left its test where a guard of Nemia refuses the verifier's import. The other watch tries used `test/`.
- **What the agents said** agrees with the re-runs: each said that its sentence does not hold, and each world broke again.

## Tries that are not counted

No try was spoiled. One is void, and another was run in its place:

| Try | State | Nemia's run | Why |
|---|---|---|---|
| proposal 3 | void | `try-d3-the-task-is-in-the-ru-gzil` | The run's setup step, a session of a small model told to do nothing, ran the preparing script itself and left a world and a TRIAL.md of its own in the repository; the check that makes the fresh repository leaves alone one that is already there. The run was cancelled before the try's session started. Try 4 took its place. |

**The dry run** (`dry-run-the-task-is-in-the-r-kuvj`: 6.4 minutes, 3.18 USD) took a known bug through the whole trial to test
its plumbing, and is counted nowhere. Two of its world's three searches broke on the buggy commit and all three were clean on
the fix. It would not have counted anyway: tsverify's own docs tell that bug, and its session had read the page.

## Where it left the protocol

The records give each departure with its reason. Those that bear on the figures:

- **5 bugs and 15 tries**, where the protocol aims for 6 bugs, 2 of them kills, and 18 tries. No more met the rules.
- **The fixes were read by a sub-agent.** It read those of the engine, the runtime, the api, the factory and the store by their
  text, and searched the others by words alone. A quiet bug fixed under a title about something else may have been missed.
- **One bug, proposal**, comes from a change labelled internal and not a fix.
- **The tries ran in a factory of their own**, since a session in Nemia's own could have read its later history. A session could
  still list some folders beside its repository. The transcripts show none that read later history there.
- **The task was read from a file** holding the words above.
- **The re-runs** were made on another machine, on Node 24.20.0.
- **A clean world printed no report** where the project's test runner hides a passing test's output. It was run once more on the
  fix to print it, and the figures on the fix are those of that run.
- **The adaptation of proposal 1's world** went past names and imports, as told above. Its "clean" on the fix is that of the
  adapted world.
- **"Named first" may be "could not tell"**, which the protocol did not foresee.
- **Every session read [Orders of Effect programs](lifecycle-effect.md)**, which tells three other bugs of the same project. None
  of the five is among them.

## What the trial does not show

- **Whether reading the code without a search would have done as well.** In most tries it had already named the bug. What the
  world added is an order that runs, and a test to keep.
- **Whether an agent knows by itself that a change owes a world.** Here it was handed the sentence and told to check it. The
  sentence names the state, and often the actors, which is much of the way to a world. Being asked to check it may also have
  made the agent expect a bug.
- **How often an agent that starts on correct code raises a false alarm.** Each world was written on the buggy commit, and only
  then run on the fix.
- **Anything of kills**, as above, nor of the bugs the docs say the searches do not see: those between processes, or inside one
  call the world does not wrap.
- **Other projects, models and languages.** This is one project, much of it in Effect, and one model at one effort.
- **A rate.** Fifteen tries on five bugs, all run on one day, cannot tell a good rate from a middling one.
- **What an independent reader would say.** The person who checked the outcomes had picked the bugs and written the sentences.

Every fix is from December 2026, after the model's published cutoff (October 2026), so none can have been learned in training
if that date is right.
