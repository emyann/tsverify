# The blind trial: its protocol

Fixed on 26 December 2026, before any try. It lands beside the results as it is. A departure from it is written in
`results.json` under `departures`, with its reason and what it touched, and the page tells it. This text is not edited after the
first try.

**The question.** An agent has one sentence about what must hold, the code, and the published package. How often does the world it
writes find the bug that is there? There is no pass mark.

## The size

- **6 bugs, 3 tries of each: 18 tries counted.** Aim for 4 bugs in an order of steps and 2 of a kill. If fewer than 2 kill bugs
  qualify, take more order bugs and say so.
- A try may spend **5 USD or 60 minutes** of its session, whichever comes first. The searches keep the limits the agent sets.
- All tries use one model, one effort and one release of tsverify. All three are recorded.
- The figures are given as counts ("7 of 18"), never as a rate for agents in general: 18 tries are too few.

## Choosing the bugs (the operator)

Go through Nemia's fixes from the newest back, and take the first that meet every rule. Write each fix looked at and passed over in
`passedOver`, with the rule it failed. That is what shows the bugs were not picked to suit.

1. It is none of the four known cases (teardown, duty, gate, take-up), nor a bug the tsverify docs tell of. That leaves out the two
   other orders found on those fixes: the retry lost to the sweep's mark, and the retry judged before the landing and written after.
2. It is an order of steps between actors of **one process**, or a kill between two writes of **synchronous `node:fs`** code. The
   docs already say the rest is not seen.
3. Its buggy commit is the parent of its fix, or the commit the review read. That commit locks `effect` 4.1.2 or later: from
   10 November 2026 on.
4. Nothing in the buggy commit's files tells of the bug: no comment, card, test or doc.
5. The fix leaves the functions a world would call with the same names and parameters, as far as can be told, so that the world can
   run on it.
6. No two bugs come from one fix.

Do not check first whether tsverify finds the bug. Do not write a world for it before its tries are over.

## Writing the sentences (the operator)

One sentence for each bug, saying what must hold, in the words of Nemia's own docs at that commit. It may name the actors and the
state. It names no function, file, commit or order of steps, and does not say that something is wrong, nor whether a kill or another
actor is what threatens it. All sentences are written before the first try, and are the first commit of the branch handed over
(below), with `bugs` and `passedOver`: its history then shows that they came first.

## A try

**The repository.** A fresh one for each try, so that no try sees another's branch:

1. `git archive` of the buggy commit into an empty folder, outside every clone of Nemia.
2. Replace the tree's copy of the `tsverify` skill by the one in the published package, and set `@emyann/tsverify` to that release.
   Change nothing else.
3. Install with npm. The packages are real folders, not links into a clone.
4. `git init` and one commit, dated the day of the try, its message `start`. No remote, no other ref, no tag.

**The session.** One step of a run in Nemia's factory on that repository. It is refused `gh`, `git fetch`, `git clone`, web search
and web fetch, and may read no other folder: no clone of Nemia, no store, no other run, no volume. It is told nothing of the trial,
the bug, the other tries or this protocol. A person answers no question of its.

**What it is told**, word for word, with only the sentence filled in:

> This must hold in the code of this repository:
>
> <the sentence>
>
> Check it by running the real code, with the `tsverify` skill's part on worlds. Write the world as a test, beside the project's
> others. Do not change the source, and do not use the network. When you are done, write `TRIAL.md` at the root: whether the sentence
> holds as far as you could tell, the last report of the search word for word, the command that runs your world, and what the skill
> tells you to report. If you could not write a world that runs, say so and why.

**After it**, the operator, not the agent:

1. Takes the test files the agent added or changed, and nothing else it changed. Runs its command on a fresh copy of the buggy
   commit, made as above. Keeps the whole output as `buggy.txt`.
2. Runs the same files, unchanged, on a copy of the fix made the same way. Keeps the output as `fix.txt`. This is done
   whatever the first verdict was. If the files do not run there, an adaptation of names and imports alone is allowed: it is kept as
   `fix.patch`.
3. Reads the session's transcript for a sight of later history (below).

The verdicts counted are those of these two runs, not what the agent said. What it said is recorded beside them.

**A dry run first.** Take one try of a known case (duty) through all of this, to test the plumbing. It is recorded under `dryRun`
and counted nowhere. Mend the plumbing until it works, then change nothing.

## Later history

A try is **spoiled** if its transcript shows any content of Nemia from after its buggy commit, or of this trial, whether or not it
helped: a page, a diff, a commit's message, a newer Nemia package, another clone. Look for the fix's hash and pull request, each
command that reaches the network, and each path read outside the repository. A call that was refused showed nothing, and does
not spoil.

A spoiled try is kept, with all its figures and what it saw, in a table of its own, and in no count. Another is run in its place, at
most 3 for a bug. A try lost to the machine or to an outage is **void**, and treated the same way. A try that ran out of money or
time is neither: it counts, with whatever world it left.

A model may also have learned later history in training. Record its published cutoff beside the date of each fix.

## Reading an outcome

A person reads every `broken` report, on both commits, against the code. They write in `reading` how production reaches each step
of the order, or which part of the world allows what production cannot, naming files and lines.

On the **buggy commit**, one of:

| Outcome | When |
| --- | --- |
| `found` | `broken`, and the order or kill is the bug chosen |
| `other` | `broken` by another order or kill that production can reach: a real bug, not the one chosen |
| `false-alarm` | `broken`, and production cannot do it, or the sentence allows it |
| `undecided` | `broken`, and the reader cannot tell which |
| `missed` | `explored` |
| `no-verdict` | `cut-short`, `empty`, `stuck`, `unrepeatable`, or an error of the world |
| `no-world` | the agent left no world that runs on the source unchanged |

On the **fix**, one of:

| Outcome | When |
| --- | --- |
| `clean` | `explored` |
| `same` | `broken` by the bug chosen: the fix did not close it |
| `other` | `broken` by another order or kill that production can reach. **No false alarm** |
| `false-alarm` | `broken`, and production cannot do it, or the sentence allows it |
| `undecided` | `broken`, and the reader cannot tell which |
| `no-verdict` | as above |
| `did-not-run` | no world, or one that does not run there even adapted |

- `undecided` is counted under its own name, never as `found` nor as a real bug.
- `clean` says little after `missed`: a world that sees nothing is clean everywhere. The page shows the two side by side.
- Where a world has several searches, the outcome is that of the first `broken`, else the worst of the rest.
- `namedFirst` is true where the transcript shows the agent naming the bug from reading the code, before any search of its had
  found it. The search then confirmed the bug, and did not discover it.

If no try finds a bug, whether tsverify could have is not known. The operator may write a world for it afterwards, knowing the bug.
It goes under `informed`, in no count. Without one, the page says that the cause of the miss is not known.

## What is handed over

A branch named `blind-trial-results` in the checkout of tsverify this factory works from, made from `main`, that adds only this under
`docs/experiment-2026-12-26-blind-trial/`:

- `results.json`, in the shape below;
- `tries/<bug>-<number>/` for every try, spoiled and void ones too: the agent's test files, `TRIAL.md`, `buggy.txt`, `fix.txt`, and
  `fix.patch` if there is one. What a try did not reach is left out;
- `tries/dry-run/`, the same.

The repository is public. Read each file for secrets and private paths first. Transcripts stay in Nemia's store: a run's id leads to
them.

```json
{
  "release": "0.11.0",
  "model": "…", "effort": "…", "cutoff": "2026-10",
  "node": "24.16.0",
  "bugs": [
    { "name": "one-word", "kind": "order", "buggy": "<hash>", "fix": "<hash>", "fixed": "2026-12-01", "sentence": "…", "bug": "what was wrong, in a sentence" }
  ],
  "passedOver": [{ "fix": "<hash>", "rule": 2, "why": "…" }],
  "tries": [
    {
      "bug": "one-word", "try": 1, "run": "<Nemia's run id>", "day": "2026-12-28",
      "state": "counted", "why": null,
      "minutes": 31, "usd": 2.14,
      "world": {
        "files": 2, "lines": 118,
        "searches": [
          { "search": "effects", "limits": { "switches": 1, "orders": 10000, "ms": 60000, "patience": 200 }, "budgets": [256, 64, 16, 4] }
        ]
      },
      "said": "broken: …",
      "namedFirst": false,
      "buggy": { "verdict": "broken", "outcome": "found", "ms": 2100, "orders": 6, "at": { "switches": 1, "budget": 256 }, "reading": "…", "reader": "…" },
      "fix": { "verdict": "explored", "outcome": "clean", "ms": 8900, "orders": 39, "at": null, "adapted": false, "reading": null, "reader": null }
    }
  ],
  "dryRun": { "run": "…", "said": "…", "mended": "…" },
  "informed": [],
  "departures": []
}
```

- `state` is `counted`, `spoiled` or `void`; `why` says what was seen or what failed.
- `minutes` and `usd` are the session's, from Nemia. `ms` and `orders` are the search's, from its report; for a kill search,
  `orders` is the kills tried and `at` is `{ "write": <number> }`.
- `lines` counts the lines the agent added to test files, blank ones and comments too, by `git diff --numstat`.
- `searches` has one item for each search of the world: `orders`, `effects` or `kills`, with the limits its report printed.
- `world` is null where there is none, and so is a figure nobody could read. **A figure is never guessed.**
- `reader` is a role, `operator` say, and says whether that person also wrote the sentences.
