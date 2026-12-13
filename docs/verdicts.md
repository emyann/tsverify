# Reading a report

`npx tsverify` verifies every contract under the current folder; given files or folders, those; given a file and a name,
that one contract, with everything the verification knows of it. Each file is verified as a program of its own, through
the nearest `tsconfig.json` above it (or `--project`).

## A line per contract

Four small specs, one law of each kind:

<!-- file: src/cap.contract.ts -->
```ts
import { type Implementation, spec } from "@emyann/tsverify"

const capSpec = spec<(value: bigint, limit: bigint) => bigint>({
  requires: ({ input: [, limit] }) => limit >= 0n,
  ensures: {
    withinTheLimit: ({ input: [, limit], output }) => output <= limit,
    neverNegative: ({ output }) => output >= 0n,
    limitNotNegative: ({ input: [, limit] }) => limit >= 0n,
  },
})
export type Cap = Implementation<typeof capSpec>
```

<!-- file: src/cap.ts -->
```ts
import type { Cap } from "./cap.contract.ts"

export const cap: Cap = (value, limit) => (value > limit ? limit : value)
```

<!-- file: src/label.contract.ts -->
```ts
import { type Implementation, spec } from "@emyann/tsverify"

const labelSpec = spec<(name: string) => string>({
  ensures: {
    neverEmpty: ({ output }) => output !== "",
    unnamedWhenEmpty: ({ input: [name], output }) => (name === "" ? output == "(unnamed)" : true),
  },
})
export type Label = Implementation<typeof labelSpec>
```

<!-- file: src/label.ts -->
```ts
import type { Label } from "./label.contract.ts"

export const label: Label = (name) => (name === "" ? "(unnamed)" : name)
```

<!-- file: src/largest.contract.ts -->
```ts
import { type Implementation, spec } from "@emyann/tsverify"

const largestSpec = spec<(xs: ReadonlyArray<bigint>) => bigint>({
  ensures: {
    noneLarger: ({ input: [xs], output }) => xs.every((x) => x <= output),
    oneOfThem: ({ input: [xs], output }) => xs.length === 0 || xs.includes(output),
  },
})
export type Largest = Implementation<typeof largestSpec>
```

<!-- file: src/largest.ts -->
```ts
import type { Largest } from "./largest.contract.ts"

export const largest: Largest = (xs) => {
  let best = xs.at(0) ?? 0n
  for (const x of xs) if (x > best) best = x
  return best
}
```

<!-- file: src/score.contract.ts -->
```ts
import { type Implementation, spec } from "@emyann/tsverify"

const scoreSpec = spec<(points: number) => number>({
  ensures: { notNegative: ({ output }) => output >= 0 },
})
export type Score = Implementation<typeof scoreSpec>
```

<!-- file: src/score.ts -->
```ts
import type { Score } from "./score.contract.ts"

export const score: Score = (points) => Math.sqrt(Math.max(points, 0))
```

<!-- run, exits 1 -->
```text
$ npx tsverify
src/cap.ts
  ✗ cap  1 counterexample, 1 vacuous, 1 proved  (141 ms)
    ✗ neverNegative  (10 ms)
      e.g. (-1n, 0n) found by running
    ○ limitNotNegative  (5 ms)
      no result breaks it, whatever the function returns: it says nothing of the function
src/label.ts
  ! label  1 unsupported, 1 proved  (25 ms)
    ! unnamedWhenEmpty  (0 ms)
      src/label.contract.ts:6:76: operator == is not modeled: write `===` (and `x === null || x === undefined` for a nullish check)
src/largest.ts
  ~ largest  1 bounded, 1 proved · 2 obligations  (769 ms)
    ~ oneOfThem  (51 ms)
      not proved: the loop at src/largest.ts:5:3 is read through its invariants alone, and none rules this run out: write one that does, first in its body (`invariant((i) => ...)`); no counterexample with arrays of at most 4 elements
src/score.ts
  ! score  not verified
    src/score.ts:3:41: `Math` is a binding the verifier cannot see (a `let` or a global): read it from a `const` or an argument, or move it into a function the spec declares with `assume`

✗ 1 counterexample · ! 1 unsupported · ~ 1 bounded · ○ 1 vacuous · ! 1 not verified
✓ 3 laws, 2 obligations proved
  4 contracts in 4 files · 2.4 s
```

Each file, then a line per contract: its verdict's mark (the worst of its laws'), its name, how many laws it holds and
how long it took. Under a contract with something to look at, a line per law that needs a look: its mark, its name, how
long it took, and, first, what it says when it is written `{ description, condition }`. A line under a law says why, or gives an
input. A law proved is counted, not listed, so what needs a look is what you read. A run of one file lists every law,
and `--verbose` every law of every file. The last lines count what needs a look, by verdict, then what was proved.

| Mark | Verdict |
| --- | --- |
| ✓ | `proved` |
| ✗ | `counterexample` |
| ⊘ | `unmeetable` |
| ◐ | `undecided` (of a contract) |
| ○ | `vacuous` |
| ~ | `bounded` |
| ? | `unknown` |
| ! | `unsupported`, `not verified` or `inconsistent` |

## Each verdict, and what to do

### ✓ `proved`

No input the spec allows breaks the law: not of the inputs tried, of every one. Arrays of any length, every string, every
bigint. A proof is checked again on the exact side ([How it works](how-it-works.md)), and one that side breaks is
reported `inconsistent`, never `proved`.

A law proved with what a loop read key by key writes left unknown says so under it: "proved with what a loop read key
by key writes at each key unknown…". It holds whatever that loop writes ([What it reads](reads.md), *Maps the code
builds*).

### ✗ `counterexample`

An input the spec allows breaks the law, and `e.g.` gives it, as the arguments of a call: `cap(-1n, 0n)` is `-1n`. The
counterexample is real: the verifier takes one only from a model of JavaScript that is exact, and running the code on it
breaks the law.

Most are found by running, before Z3 is asked: a pure function's laws are run on generated inputs first (*Running
first*, below), and a law a run breaks ends `found by running`. That one is real by construction: the real function on
the input, the real law on its result. It is not asked of Z3, but for one query: the input pinned, on the proof side, at
a tenth of `--work`. Where Z3 says the law holds there, its reading and the code disagree. A law that leaned on a
declaration stays a counterexample, and the reason names the declarations, one of which is wrong about its function;
one that leaned on none is `inconsistent`. A function given as an argument is generated too, and shown as the calls it
answered on that run, `<fn("t1") → "a", fn("t2") → "b">`. For a computation, a line `where …` says what each operation gave the code on that run. One that leans on
a declared function says so: it holds of the function as declared, and may not of the real one. One that leans on a
function's spec says so too: the spec may allow what the function's body never gives, and a law added to the spec, or a
`requires` here that meets the spec's, rules the run out.

Then one of three things is wrong, and a person decides which:

- **the code**: here, `cap` passes a negative value through, and `value < 0n ? 0n : …` would mend it;
- **the law**: `neverNegative` may not be what `cap` is for;
- **`requires`**: callers may promise more, `value >= 0n`, and the spec should say so.

### ⊘ `unmeetable`

An input the spec allows breaks the law, as a counterexample's does, and no result keeps every law there at once: the
laws the verdict names leave none together, or one law alone refuses every result there. No code could keep the law, so
the code is not what to change. The verifier asks it of each counterexample: with the input held as `e.g.` gives it, is
there any value of the result's type that keeps every law? Where there is none, it names the fewest laws that leave none,
the law broken among them. Change the spec: loosen one of them, or narrow `requires` so that no caller passes the input.

### ◐ `undecided`

A verdict on the contract, not on a law: at an input `requires` allows, two results of different kinds both keep every
law, so the laws do not say which the code answers, and every law proved says nothing of which it does. The line names the
part left open (`output === undefined`, `output`, `output.status`), the two results, and the input as `e.g.` gives it.
A function that refuses every input keeps every law that says only when to refuse: the hole this finds.

The verifier asks it of the spec alone, with no code: two results free of the code, every law asserted on each, and a
part of them that differs. It asks it of a pure function's spec; a computation's is not asked yet, since its laws read
its calls and two runs that share calls no code of it could make would be undecided wherever the laws pin no trace. Two results differ in kind where a closed part of them does: a value of a few literal cases
(a union of strings, a boolean), whether it is `undefined` or `null`, or such a field of a record, two levels down. A free
string or number, such as a message, is never a kind. Add the law that picks one, or, where the choice is the code's on
purpose, say so in the spec: `open: ["output.reason"]` for one part and what is under it, `open: true` for the whole
result, as a spec of what is never done leaves it.

### ○ `vacuous`

Proved, and no result of the function could break it: the law says nothing of the function. `limitNotNegative` reads
only the inputs, which `requires` already settles. The verifier asks it of every law it proves, by giving the law any
value of the result's type in place of the function's. Rewrite the law to constrain the result, or drop it. A vacuous law
fails the command, as a law that says nothing should.

It is a question of the spec alone: its types, `requires`, the law, and a free result, never what the code does. A run
answers it first: an input meeting `requires` and a generated result that break the law say it says something. Where
none does, or nothing was run, Z3 is asked once, on the proof side, at a tenth of a query's work (`--work`), as
`unmeetable` is. One it cannot settle in that reads as saying something: the law stays `proved`, and a note under it
says the check was not settled (below). Since it counts every input `requires` allows, a law broken only where the code
throws says something: `x !== 0n || output === 1n`, of `(x: bigint) => 10n / x`, is proved, not vacuous.

### ~ `bounded`

Not proved, and no input with arrays of up to 4 elements breaks it (`--bound` sets the length). The reason says what
stands in the way:

- **a loop**, read through its invariants alone, and none of them rules out the run the solver found. Write an invariant
  that does, first in the loop's body: `oneOfThem` needs `best` to be one of `xs` throughout, which
  [Loops and proof code](proofs.md) writes. The guessed invariants are listed under `proof code:`.
- **a loop of steps** over an array of unknown length in a computation, which the proof side runs at most 4 times. Its
  whole contract is bounded at best ([Effect programs](effect.md), *Loops of steps*).
- **a count of a filtered array** compared with a count by another condition, or of another array, which the proof side
  does not compare: write both counts with the same condition, of the same array ([what it reads](reads.md), *Folds*);
- **a `number`**, any real on the proof side, where only the search side keeps to doubles;
- **an operation on `number` that may not be exact**, or **an element written outside the array**: the law is judged
  on the runs where neither happens, and its obligation, under `arithmetic:` or `element writes:`, gives the input;
- **the proof side's time**, run out before a proof, the search side finding nothing.

### ! `unsupported`

The law uses something the verifier does not read, at the place given, and the reason says what to write instead.
`==` converts its operands before it compares them, which is not modeled; `label === "(unnamed)"` asks what
`unnamedWhenEmpty` means. [What it reads](reads.md) lists every refusal and its fix.

### ! `not verified`

The contract could not be read at all, so no law of it was checked: the code, or its `requires`, uses something the
verifier does not read. Here `Math.sqrt` is a global it does not read (it reads `Math.max`, `min`, `abs`, `floor`, `ceil`,
`trunc` and `round`). Write it as the verifier reads it, or move it into a function the spec declares with `assume`, whose laws
are then trusted.

### ? `unknown`

Neither side answered: the solver gave up on each, out of work or on a query it cannot decide (quantifiers and
non-linear arithmetic can do that). The reason gives each side's. `--work` raises the work each query may do (15,000,000
of the solver's steps by default, which a query takes from seconds to minutes to spend, depending on what it asks);
splitting a law into smaller ones, or a lemma, often helps more.

### ! `inconsistent`

The proof side proved the law, and the search side, which is exact, found an input that breaks it; or a run of the code
broke the law at an input where the proof side proves it holds, leaning on no declaration. One of the two is wrong,
which is a bug of tsverify, not a verdict on the code. The input is given; please report it.

## Questions without an answer

Some questions of a verification can end without an answer and leave the verdict as it was: whether a proved law says
anything, whether a counterexample's input leaves any result (`unmeetable`), the cross-check of what the proof side
proved against the search side, and whether the laws decide every input (`undecided`). Each that ends without one is a
note, under its law or its contract, which says what was not settled, how it ended and what the verdict took of it:

```
  ✓ signed  1 law · 1 unanswered  (38 ms)
    ✓ zeroOnlyAtZero  (17 ms)
      whether it says anything of the function was not settled (out of work on the proof side, of the spec alone, at a tenth of `--work`): read as saying something
```

A law with a note is listed in a folder's run even when proved, the contract's line counts the notes, and so does the
totals line (`✓ 2 laws proved · 1 question unanswered`). The exit code does not change: a note is not a failure. A
query ends `out of work` at the work limit, the same on every run, `out of time` at the 5 minutes, or with the solver's
own reason. A lower `--work` makes more notes, and loses nothing a reader cannot see; `--work` again at the default, or
higher, answers them.

## Proof code

`proof code:` lists what the verifier had to prove along the way, its *obligations*, each with a verdict of its own:

- `invariant on entry` and `invariant kept by each iteration`: a loop invariant, written or guessed (a guess names the
  law it restates, "of the elements gone through");
- `assert`: an `assert(() => …)` where it is written;
- `lemma's requires` where a lemma is called, and `lemma` for the lemma itself.

A law proved through an obligation that is not proved is reported `bounded`, `counterexample` or `unknown`, never
`proved`.

## Divisions

`divisions:` lists each bigint `/` and `%` the code runs, with the verdict on its divisor: `proved` other than `0n` on
the branch where the division runs, or a `counterexample`, the input that makes it `0n`, on which the real code throws.
A law is judged on the runs that return, so a division that can throw leaves the laws as they are, and fails the
command on its own ([What it reads](reads.md), *Divisions*).

## Arithmetic and element writes

`arithmetic:` lists each operation on `number` the code runs, with the verdict on its exactness: `proved` exact wherever
it runs, or a `counterexample`, an input on which it may round, or meets `NaN` or `±∞`. `element writes:` lists each
element written at a computed index, `proved` inside the array, or with the input on which JavaScript grows it. A law is
judged on the runs where each operation is exact and each write lands inside, and is proved only once every one of
them is ([What it reads](reads.md), *Numbers* and *Indexes*).

## Keys read

`keys read:` lists each read of a dictionary at a key that may be a name `Object.prototype` holds, with the verdict: `proved`
the dictionary's own key, or none of those names, wherever it runs, or a `counterexample`, the input on which the read
finds Object's member instead of an entry. A law is judged on the runs where each holds, and is proved only once every one
is ([What it reads](reads.md), *Dictionaries*).

## One contract, in full

Given a file and a name, the command prints everything it knows of that contract:

<!-- run, exits 1 -->
```text
$ npx tsverify src/cap.ts cap
✗ cap  1 counterexample, 1 vacuous, 1 proved  (138 ms)
  ran 1,000 inputs (917 discarded by requires), loaded 3 modules
  ✓ withinTheLimit  (90 ms)
  ✗ neverNegative  (10 ms)
    e.g. (-1n, 0n) found by running
  ○ limitNotNegative  (5 ms)
    no result breaks it, whatever the function returns: it says nothing of the function
  assumed:
    - The code throws only where it says so (a `throw`, a failure): an exception from anywhere else, a call or a binding never read, is not seen.
    - Each argument has its TypeScript type; the code's own casts, `any` and `!` are refused.
```

- `reaches:` the ends the code can come to, each with a witness: every value of a result that is a union of strings,
  every tag of one that is a union of records told apart by a field of string literals (`type: "READY"`), and for a
  computation `Success` and each `Failure` tag its type allows. One the verifier proves out of reach is marked
  `unreachable`: an end the code never makes, or one a `requires` rules out, which leaves every law about it holding of
  nothing.
- `trusted:` each function a declaration covers, which the result leans on without proof: its purity, whether the purity
  was checked from source, its laws, and where it is declared ([What it reads](reads.md), *What it takes on trust*).
- `taken by their specs:` each function that implements a spec, which the result leans on as its spec says: the spec,
  the function's purity, the spec's laws and where it is written. Its own verification proves those laws.
- `assumed:` what the model of JavaScript took for granted on the way, each kind once.

## The command

```text
tsverify [<file or folder>...] [--project tsconfig.json] [--bound N] [--work N] [--verbose] [--json] [--watch]
         [--cache] [--cache-location <folder>] [--workers N] [--config <file>] [--no-run]
tsverify <file.ts> <export> [--json] [--watch] [--cache] [--cache-location <folder>]
```

| Flag | |
| --- | --- |
| `--project` | the `tsconfig.json` every file is read through, instead of the nearest one above it |
| `--bound` | the longest array the search side tries, 4 by default |
| `--work` | the work each query may do, in the solver's own steps (Z3's resource limit), 15,000,000 by default |
| `--verbose` | every law and every obligation of every contract, with what each trusted and assumed, as the one-contract form prints them |
| `--json` | one JSON document instead of the text, and nothing else on stdout |
| `--watch` | the same again on every change to the project's TypeScript, until stopped (below) |
| `--cache` | keep each contract's verdict, and answer a contract verified before from it (below) |
| `--cache-location` | the folder `--cache` keeps the verdicts in, instead of `node_modules/.cache/tsverify` beside the nearest `package.json` |
| `--workers` | how many processes verify the files, 1 by default: each takes the next file as it is free, with a Z3 and a memory of its own (below) |
| `--config` | the config file to read, instead of `tsverify.config.json` in the current folder (below) |
| `--no-run` | run nothing: every question is asked of Z3 alone (below) |
| `--help`, `-h` | the usage and every option, and nothing read; any other option it does not take is a usage error (exit 2) |

| Exit | |
| --- | --- |
| 0 | every law and every obligation, each division's among them, is `proved`, and no contract is `undecided` |
| 1 | one is not: a counterexample, or a law unmeetable, bounded, vacuous, unsupported, unknown or inconsistent, or a contract undecided or not verified |
| 2 | a usage error: a path that is not there, no file or no contract to verify, no `tsconfig.json`, a config file it cannot read |
| 3 | the verifier itself failed, which says nothing of the code |

### Running first

By default the command runs a pure function's laws before it asks Z3: the function's contract, an implementation of a
spec or a `contract(...)`, whose function the purity check reads as pure. It generates 1,000 inputs from the parameters'
types that meet `requires`, runs the real function on each and every law on its result, and a law one breaks is a
counterexample `found by running` (above), which Z3 is not asked to find. The same inputs answer whether each law says
anything (*vacuous*). A computation, a lemma, a function that is not pure, one with a rest parameter, and a module Node
cannot load (syntax its type stripping refuses, a path alias) are not run: Z3 answers alone, and the report says why. An
input on which the function, `requires` or a law throws is skipped and counted. A law no run breaks goes to Z3, which
proves it, or searches for its counterexample, as it does without a run.

The run loads the code's modules, so their top-level code runs. It runs in a child process of its own, never in the
verifier's, killed after a minute (a verdict so stopped is not kept by `--cache`). Its environment is not the command's:
`PATH`, `HOME` and `TMPDIR`, both a fresh folder removed after, `USERPROFILE` the same folder, and `NODE_OPTIONS` if the
command has it, nothing else. The one-contract form and `--verbose` say under each contract what its run did, and every
module it loaded, the program's files and the packages, counted on the line and named in `--json`:

```text
  ran 1,000 inputs (917 discarded by requires), loaded 3 modules
```

or `not run: <why>`. `--no-run` runs nothing, for code whose modules must not be loaded: every question is then Z3's,
as it was before running first.

### A config file

`tsverify.config.json` in the current folder, or the file `--config` names, sets what a run reads when the command line
leaves it out: the roots of a run that names none, each read through its own nearest `tsconfig.json`, and the options.
It is JSON of these keys alone:

| Key | |
| --- | --- |
| `roots` | the folders and files verified when the command names none, one or more |
| `bound`, `work` | as `--bound` and `--work`, positive whole numbers |
| `workers` | as `--workers` |
| `cache` | `true` keeps the verdicts, as `--cache` |
| `cacheLocation` | as `--cache-location` |

Its paths are read from its own folder. A root named on the command line replaces its roots, and a flag beats its key; a
flag can only turn on the cache it leaves off, not turn off one it turns on. A file that is not JSON, a key it does not
take, or a value of the wrong type is a usage error, exit 2, before anything is read. Only the current folder is
looked in, not the folders above it.

With more than one worker the files are verified at once, each in a process of its own, and the report is the one a
single process prints: the same verdicts, in the same order, the same `--json` document but for its timings, and the
same exit code, 3 when a worker fails. One `--cache` folder serves them all. Each worker loads a Z3 of its own, so the
memory a run takes grows with their number.

<!-- file: tsverify.config.json -->
```json
{ "roots": ["src"], "workers": 2 }
```

<!-- run, exits 1 -->
```text
$ npx tsverify
src/cap.ts
  ✗ cap  1 counterexample, 1 vacuous, 1 proved  (141 ms)
    ✗ neverNegative  (10 ms)
      e.g. (-1n, 0n) found by running
    ○ limitNotNegative  (5 ms)
      no result breaks it, whatever the function returns: it says nothing of the function
src/label.ts
  ! label  1 unsupported, 1 proved  (25 ms)
    ! unnamedWhenEmpty  (0 ms)
      src/label.contract.ts:6:76: operator == is not modeled: write `===` (and `x === null || x === undefined` for a nullish check)
src/largest.ts
  ~ largest  1 bounded, 1 proved · 2 obligations  (769 ms)
    ~ oneOfThem  (51 ms)
      not proved: the loop at src/largest.ts:5:3 is read through its invariants alone, and none rules this run out: write one that does, first in its body (`invariant((i) => ...)`); no counterexample with arrays of at most 4 elements
src/score.ts
  ! score  not verified
    src/score.ts:3:41: `Math` is a binding the verifier cannot see (a `let` or a global): read it from a `const` or an argument, or move it into a function the spec declares with `assume`

✗ 1 counterexample · ! 1 unsupported · ~ 1 bounded · ○ 1 vacuous · ! 1 not verified
✓ 3 laws, 2 obligations proved
  4 contracts in 4 files · 2.4 s
```

The same code gets the same verdicts on every run, on a fast machine or a slow one, idle or busy, and whatever was
verified before it, but where a query runs 5 minutes without counting its work: a clock stops that one, so where it
stops hangs on the machine. Each query may do a set amount of the solver's work, counted in its own steps and not in
seconds, and each contract is verified in a Z3 context of its own, which frees none of the solver's terms until its
verdicts are read: a term freed hands its number to the next one made, the numbers order the solver's search, and
JavaScript frees a term when it collects it, which is not at the same moment on every run. A report names a stop at
the 5 minutes "out of time", and a stop at the work limit "out of work", Z3's `canceled` before the 5 minutes among
them. A run's inputs are the same on every machine too: a count, not a time, drawn from a seed made of the program's
texts, the contract's name and `--bound`, never a path or a clock; only a run stopped at its minute hangs on the
machine. A program that calls `verify` itself (`@emyann/tsverify/api`, whose
`work` option is `--work`) gets the same.

### Verdicts kept between runs

A run over a folder reports what each contract's laws come to and leaves out what its result reaches, which it does
not print: most of a run's time when every law holds goes on those queries. The one-contract form, `--verbose` and
`--json` show it, and ask it.

With `--cache`, each contract's verdict is kept, keyed by the text of every file of the program it is read from (its
own, each it imports, the declarations of the packages and of JavaScript those bring in), the settings it is verified
under, and the verifier's own code and Z3's version. A contract whose program reads the same text again is answered
from the folder, and not verified. A change to a file verifies again each contract whose program holds it, and only
those: a contract that leans on a changed function is verified again, and one whose program never reads it is not. A
verdict left `unknown` is not kept, nor one a question of which ran out of time at the 5 minutes, whose stop hangs on
the machine; one with a question out of work is kept, note and all, as the work limit stops it alike on every run. A
verdict not used for 14 days is removed at the end of a run.

A counterexample answered from the folder is one an earlier run found. The verdict is the same, but its input may not
be the one a run without `--cache` would print, since the solver's choice among the inputs that break a law follows
what it was asked before. In CI, keep the folder between runs (GitHub's `actions/cache`, restored after the install,
since `npm ci` empties `node_modules`).

In a terminal the report is drawn live: each contract verified stays above a line naming the one being verified and how
far the run is, and a long line wraps to the window under its own first word. It is in colour: green for `proved`, red
for `counterexample`, yellow for a verdict that is neither, magenta for what was not read. Piped, as CI and coding agents
read it, or with `NO_COLOR` set, it is plain text, each line whole.

### `--watch`

Verify while you write, as a test runner watches: `npx tsverify --watch` runs again each time a TypeScript file of the
project, its `tsconfig.json` or its `package.json` changes, until you stop it, and each run ends with whether all is
proved. Each run is a process of its own, as a single run is, and a run a newer change makes stale is stopped.

```text
tsverify --watch · 8:07:10 PM · src/shipping.ts changed
src/shipping.ts
  ✓ shipping  2 laws  (131 ms)
    ✓ An order of 50 or more ships free  (freeFrom50, 114 ms)
    ✓ smallOrdersPay  (15 ms)

✓ 2 laws proved
  1 contract in 1 file · 1.1 s

all proved · waiting for a change (Ctrl+C to stop)
```

In a terminal the screen is redrawn for each run. Piped, each run's report follows the last one's under its own first
line, so a coding agent that runs it in the background edits, then reads the newest report, until all is proved. With
`--json`, each run is one line of JSON, the document `--json` prints.

## `--json`

The same verdicts as one document: `passed` (what the exit code says), `contracts` and `totals`.

```json
{
  "passed": false,
  "contracts": [
    {
      "file": "src/cap.ts",
      "contract": "cap",
      "laws": [
        {
          "name": "withinTheLimit",
          "status": "proved",
          "by": "z3",
          "ms": 90.1,
          "asked": [
            { "question": "proof", "side": "proof", "by": "z3", "end": "answered", "queries": 1, "ms": 80.9 },
            { "question": "says-anything", "by": "run", "end": "answered", "queries": 1000, "ms": 0 }
          ]
        },
        {
          "name": "neverNegative",
          "status": "counterexample",
          "by": "run",
          "args": ["-1n", "0n"],
          "ms": 11.2,
          "asked": [
            { "question": "cross-check", "side": "proof", "by": "z3", "end": "answered", "queries": 1, "ms": 5.8 },
            { "question": "unmeetable", "side": "proof", "by": "z3", "end": "answered", "queries": 2, "ms": 11.2 }
          ]
        }
      ],
      "obligations": [],
      "trusted": [],
      "cover": [],
      "notes": ["…"],
      "asked": [{ "question": "cross-check", "side": "search", "by": "z3", "end": "answered", "queries": 1, "ms": 5.6 }],
      "ran": {
        "ran": true,
        "inputs": 1000,
        "discarded": 917,
        "threw": 0,
        "modules": ["@emyann/tsverify", "src/cap.contract.ts", "src/cap.ts"],
        "env": ["PATH", "HOME", "TMPDIR", "USERPROFILE"],
        "ms": 100.9
      },
      "ms": 160.3,
      "passed": false
    }
  ],
  "totals": {
    "contracts": 1,
    "files": 1,
    "laws": { "proved": 1, "counterexample": 1 },
    "obligations": {},
    "unsupported": 0,
    "undecided": 0,
    "unanswered": 0
  }
}
```

Where the time went: each law's `asked`, and each contract's for its own questions, sums its queries by `question`
(`proof`, `says-anything`, `search` for a counterexample, `unmeetable`, `cross-check` for a counterexample found by
running; a contract's `cross-check`, `cover`, `undecided` and `obligation`, a lemma's queries and the rounds that guess a
loop's invariants among them), by `side`, by `by` and by `end`: `answered`, `out of work`, `out of time` or `gave up`.
`by` says what answered: `"run"`, the run of the code on generated inputs, whose `queries` are the inputs it ran and
which has no `side`, or `"z3"`. A decided law's `by` says the same of its verdict: `"run"` for a counterexample found by
running. A contract's `ran` says what its run did: `inputs` run that met `requires`, `discarded`, `threw`, `modules`
loaded, the `env` variables given by name, and its `ms`; or `{ "ran": false, "why": … }`, with `"stuck": true` where it
was stopped at its minute. It is there when the command runs, and not with `--no-run`. A contract's `ms` is its whole time, the reading of
its code with it. A question that ended without an answer is in `unanswered`, the law's or the contract's, each with its
`question`, `end`, the `side` where one side alone ended so, and the note's `reason`; `totals.unanswered` counts them.
Only the times differ between two runs of the same code, each named `ms`.

A counterexample's values are JSON; a value JSON cannot hold is a string of its JavaScript text (`"-1n"`, `"undefined"`,
`"NaN"`, `"-0"`). Its `world`, for a computation, holds what each operation gave the code on that run, its outcome by call, and
for a declared function its result. Places in a reason are relative to the current folder, as `file` is.
