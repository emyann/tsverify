# How it works

A contract is read twice from source, through the TypeScript compiler API, into terms for the Z3 solver: once to prove,
once to search. Neither runs the code: the verifier never imports what it judges, so nothing in a module can change what
it reads. Before them, a pure function's laws are run on generated inputs, in a child process of their own (*Running
first*, below).

## In logic

A spec of a function f : A₁ × … × Aₙ → R, with `requires` P and laws Q₁ … Qₖ, says for each law:

```text
∀ x̄ ∈ A₁ × … × Aₙ.  P(x̄)  ⟹  Qᵢ(x̄, f(x̄))
```

A law reads one run, its `input` and its `output`: x̄ and f(x̄). The README's `shipping`, over 𝔻, JavaScript's
numbers (`NaN` and ±∞ among them):

```text
∀ t ∈ 𝔻.  t ≥ 0  ⟹  ( t ≥ 50 ⟹ f(t) = 0 )      freeFrom50
∀ t ∈ 𝔻.  t ≥ 0  ⟹  ( t < 50 ⟹ f(t) = 5 )      smallOrdersPay
```

JavaScript has no implication, so a law writes A ⟹ B as `A ? B : true`, or as `!A || B`: `total < 50 || output === 0`
is ¬(t ≥ 50) ∨ f(t) = 0.

The verifier never checks the ∀ itself. It lowers f's code to a term, f(t) = (t ≥ 50 ? 0 : 5), and asks Z3 whether the
negation has a model:

```text
∃ x̄.  P(x̄) ∧ ¬Qᵢ(x̄, f(x̄))
```

`unsat` is a proof: no input breaks the law. A model is an input that does, the counterexample: for `t > 50 ? 0 : 5` it is
t = 50. A law that would hold whatever f returned, ∀ x̄. P(x̄) ⟹ ∀ r. Qᵢ(x̄, r), is `vacuous`.

A computation's result depends on what its calls returned, so that is quantified too. With w the world, the outcome of
each call it makes, and (o, c) its outcome and the calls it made when it runs in w:

```text
∀ x̄, w.  P(x̄)  ⟹  Qᵢ(x̄, o, c)
```

A counterexample's `where names.get gave ""` is the part of w the model chose.

## The source

| File | Role |
|---|---|
| `src/contract.ts` | what a spec author writes (`@emyann/tsverify`): `spec`, `Implementation`, `contract`, `computation`, `assume`, `invariant`, `assert`, `lemma` |
| `src/adapters/effect/contract.ts` | the same for an Effect program (`@emyann/tsverify/effect`): `spec`, `computation` |
| `src/api.ts` | the verifier as a program calls it (`@emyann/tsverify/api`): `loadProject`, `verify`, `openZ3`, `purityOf` |
| `src/mutants.ts` | laws against planted bugs, the solver beside property testing (`@emyann/tsverify/mutants`) |
| `src/trust.ts` | the declarations in force, read from source (each `assume`, and each implementation's spec), and the report's trusted base |
| `src/purity.ts` | the purity check of a declared function's source |
| `src/effects.ts` | what JavaScript's library changes when it is called, as the purity check needs it |
| `packs/` | declarations of a library's functions, tested against the library (`@emyann/tsverify/packs/lodash`) |
| `examples/` | the worked examples: a charge written against its spec, an order's status, an account's ledger and a withdrawal, a program calling lodash |
| `src/project.ts` | the program (a file's text can be replaced or added in memory), diagnostics, a contract read from source |
| `src/symbolic.ts` | any value of a TypeScript type, built lazily: a field becomes an unknown only when read; and whether a value lies inside a type (`memberOf`), the guard of a declared call's laws |
| `src/lower.ts` | pure TypeScript to symbolic values, with JavaScript's semantics, and the branch each runs on, which a division's obligation holds on: the state of a lowering, names, members, conditions, operators and the dispatch of calls |
| `src/lower/` | the rest of the lowering, a file to what it reads: `patterns`, `closures` (and the check of a closure kept for later), `calls`, `library` (`Math`, `Number`, `Object`, `Date`), `numbers`, `strings`, `arrays`, `records` |
| `src/resolve.ts` | what a name refers to: its symbol, through an import or a shorthand property, and the function a declaration holds |
| `src/exec.ts` | statements: state, places and ownership, loops through their invariants (or read whole, where a loop only builds maps and arrays), and the obligations of the proof code and of each division |
| `src/maps.ts` | a map the code builds (a dictionary it writes, a `Map` or a `Set` it allocates): writes over what it held, a key's entry, its keys listed, a loop's writes read whole or key by key |
| `src/ops.ts` | truthiness, `===`, `<`, `??` and conditional values, exactly as JavaScript defines them |
| `src/narrow.ts` | a field read where the type checker has narrowed its object: the paths whose value can have the read's type |
| `src/universe.ts` | the Z3 context, its unknowns (one function per path through arrays), assumptions and quantifier scopes |
| `src/concrete.ts` | model to JS values (replay), and JS values to constraints (the translator check) |
| `src/verify.ts` | the queries: laws, vacuity, reachability, the cross-check of every proof, the loop invariants it guesses, and a first ask of each law with a loop's writes unknown, where a loop is read key by key; each contract in a Z3 context of its own, deleted after, so its verdicts are the same on every run, but where a query runs into the 5-minute clock |
| `src/run/` | running first: the run's plan and the child it is handed to (`runs.ts`), the shapes of the inputs read from the checker (`shape.ts`), fast-check's generators of them (`arbitrary.ts`), and the child that loads the code and runs it (`child.ts`) |
| `src/lifecycle/` | the entry `@emyann/tsverify/lifecycle` ([Orders of actors' steps](lifecycle.md), [Kills between two writes](kills.md)), which runs a project's code in its own tests and which the verifier never loads: the search of orders (`orders.ts`), one order driven to its end (`stage.ts`), a service wrapped so its calls are seen (`through.ts`), the search of kills (`kills.ts`), the writes of a program seen and cut (`writes.ts`), what both searches do with a world's parts (`part.ts`), and the verdicts and their words (`verdict.ts`) |
| `src/adapters/effect/lifecycle/` | the entry `@emyann/tsverify/lifecycle/effect` ([Orders of Effect programs](lifecycle-effect.md)): the same search on Effect programs, once for each budget of operations. It loads `effect` as it runs, and neither the verifier nor `src/lifecycle/` ever loads it |
| `src/cache.ts` | the verdicts kept between runs (`--cache`), keyed by the text of every file of a contract's program |
| `src/computation.ts` | outcomes, traces, operations, and the lowering of a computation's body step by step |
| `src/adapter.ts`, `src/adapters/` | the adapter interface and the three adapters |
| `src/cli.ts` | `tsverify`: every contract found, or one by name; the text report and `--json` |
| `bench/mutants.ts` | the planted-bug benchmark on the order example (`npm run bench`) |
| `bench/coverage.ts` | how much of a code base the verifier reads (`npm run coverage -- <tsconfig>`) |

## Two sides

Each contract is lowered twice:
- The **proof side** keeps arrays of any length and real quantifiers. It may over-approximate: a filtered array is known
  element by element and counted, but its count is compared only with counts of the same array by the same condition,
  and numbers are reals. Its `unsat` is a proof. Its models aren't trusted once an
  approximation was used.
- The **search side** holds the arrays a contract is given to 4 elements, and an array the code makes from them to as
  many as it can hold (`[...xs, x]`, five), writes quantifiers out element by element over all of them, counts filtered
  elements exactly, and keeps numbers to values a double holds exactly. Every model it finds is a real input.

A law the proof side can't settle in time, and the search side can't break, is reported as `bounded`, never as `proved`. A
law proved that no result could break is reported as `vacuous`, and a law broken at an input where no result keeps every
law at once is reported as `unmeetable`, naming the laws that leave none: the spec is at fault there, not the code. Last,
on the proof side and with no code, a contract whose laws let two results of different kinds through at one input is
reported `undecided`.

**Every proof is checked against the search side.** The proof side's encoding (havoc, loops read through invariants) is
where a verifier's own bugs hide, and one did: a loop left early was once read as having run to its end. So each proof
is checked against the search side, whose every model is a real input: one query for all the proved laws, one for all the
proved obligations, each obligation asked as the first of the proof code to fail on a run. A proof the search side breaks
is reported `inconsistent`, with the input, as a bug of tsverify rather than a verdict on the code. It costs about a
second on the account fold.

**Numbers.** A `number` is a class (finite, NaN, +∞ or −∞) plus a real value. `===`, `<` and truthiness follow IEEE-754
exactly. Every double is such a value, so proofs cover all doubles. Exact IEEE floats in Z3 were tried first: comparing
one with an array length needs `fp.to_real`, which Z3 handled so poorly that queries timed out at 30 s. With the
real-valued model, the same queries take milliseconds.

Arithmetic is read where it is exact, as Verus reads machine integers: the exact result, with an obligation that the
double holds it (a whole number or a half within 2^53, from finite operands), so where a double would round, the input
that makes it round is a counterexample to the obligation, never a wrong verdict on a law. To reason about indexes the
solver must know when a sum is whole, which Z3 cannot prove of reals from facts about their summands. So each number is
held in parts: on the proof side, whether it is whole, the integer it is if so, and otherwise an integer and a fraction
strictly between 0 and 1; on the search side, an integer count of 1/1024. Whole numbers then add as integers do. A flag
beside says whether a zero is `-0`, which only `Object.is` can see, and each operation gives it as IEEE 754 does. A
bitwise operator is integer arithmetic mod 2^32 on the 32-bit integers JavaScript makes of its operands. `|`, `&` and
`^` of two values neither of which is 0 or -1 go through Z3's 32-bit vectors, solved by integer blasting, which decides
`x & (x - 1)` in milliseconds where bit-blasting beside the integers runs out of time; a sign mask, `x >> 31`, is 0 or
-1 by construction, and needs no vectors.

**Checked against the code.** The translator is the part everything else trusts, so the tests check it against the real
function on 300 random inputs, on both sides (`test/order.test.ts`). Every counterexample the benchmark and the tests find
is run on the planted code: a refutation the code does not confirm stops the run as the verifier's bug. Two bugs in the
verifier were caught that way while building it.

## Running first

Z3 answers a proof fast, since it can stop at the first contradiction, and an example slowly, since it must build the
whole of it. So an example is looked for first by running the code. The checker's types give each parameter a shape:
records, unions, literals, arrays and tuples, dictionaries, `Map`, `Set`, `bigint`, `number` at its edges, strings drawn
from the program's own literals, and functions that give the same result for the same arguments. fast-check generates
inputs of those shapes, collections no longer than `--bound`, and keeps 1,000 that meet `requires`, each drawn at most
ten times. The seed is made of the text of every file of the program, the contract's name and `--bound`, never a path
or a clock, so a run is the same on every machine.

The run is a child process per contract, forked as `--workers` forks its workers, with a throwaway `HOME` and `TMPDIR`
and an environment of its own (`PATH`, `HOME`, `TMPDIR`, `USERPROFILE`, and `NODE_OPTIONS` where the command has it).
It loads the code and the spec through Node's type stripping, calls the real function on each input and each law on its
result, and shrinks an input that breaks a law. The verifier's own process never imports the code nor fast-check.

What is routed to it, for a pure function's contract alone:

- **Counterexamples.** A law a run breaks is a `counterexample` by `run`, real by construction, and is not asked of Z3,
  but for one pinned query of the proof side, at a tenth of `--work`, that checks Z3 reads the code as it runs.
- **Says-anything**, of the spec alone: a generated input meeting `requires` and a generated free result that break a
  law say it says something. It is asked at the first 100 inputs `requires` met, one free result each, its strings drawn
  from those the input holds.

Inputs come from the parameters' types: records, unions, literals, arrays, tuples, `Record<string, V>`, `Map`, `Set`,
functions (each answering the same for the same arguments), `Date`, and `unknown` as any primitive. A record with keys
of its own beside its fields is given its fields alone, and `object` an empty one: each a value of its type, if not
every one. A type with no value a run can make (`any`, a class's instance, a library object such as `RegExp`) leaves
the contract to Z3, and says why.

What stays Z3's: every proof, the search for a counterexample no run found, `cover`, `undecided`, `unmeetable`, the
obligations, computations and lemmas. A run that finds nothing proves nothing: "no counterexample in 1,000 inputs" is no
verdict, and only sends the question on to Z3.

## Modes and trust, after Verus

Verus sorts code into three modes. The same three are here, in TypeScript:

| Verus | Here | Rule |
|---|---|---|
| `spec`: pure, deterministic, ghost | the laws and `requires` of a spec, and whatever they call | runs no computation, calls no operation, reads no clock, calls nothing declared `pure: false` |
| `proof`: lemmas, invariants, asserts | typed no-op calls in the program: `invariant(i => ...)`, `assert(() => ...)`, a lemma's call | each proved where it is written, then known; spec code inside |
| `exec`: the compiled code | the program | |
| `assume_specification`, `external_body` | `assume(fn, { pure, ensures? })` | trusted without proof, listed in every report |
| a call takes the callee's `requires`/`ensures` | a call of an `Implementation<S>` takes `S` wherever its arguments lie inside `S`'s parameter types, and on the branch that makes it where the verifier cannot say so of them, where `requires` holds | proved by the callee's own verification; its body read where `S` would lean on itself |
| `vstd` | a pack (`@emyann/tsverify/packs/lodash`) a spec imports | tested against the real library |

## The core and its adapters

The core knows computations, not libraries:
- **Values:** primitives, records, tagged unions, arrays.
- **Computations:** a body that runs steps (`yield*` or `await`) and ends in `{ _tag: "Success", value }` or
  `{ _tag: "Failure", error }`.
- **Operations:** methods of something the code is given. Each call is recorded in a trace `{ target, op, args, outcome }`
  and ends in any outcome its types allow.

An adapter (`src/adapter.ts`) tells the core which forms are which:

| Adapter | What it reads |
|---|---|
| `src/adapters/ts.ts` | `new Date()`, `Date.now()` (a fresh time per call); `Error` subclasses with field initializers |
| `src/adapters/async.ts` | async functions as computations; `await` steps; methods returning a promise as operations; `Rejects<A, E>` for what a promise rejects with |
| `src/adapters/effect/` | `Effect.fn(...)(function* ...)` and `fnUntraced`; `Effect.gen`, and a function that returns an Effect; `yield*`; `Context.Service` keys as services; methods returning an Effect as operations; `Effect.succeed`, `fail`, `void`, `sync`; `Effect.try` and `tryPromise`, the code they run not read (any value of its type, or what `catch` makes of a thrown `unknown`); `map`, `flatMap`, `catch`, `catchTag`, effect first or last; `x.pipe(f, g)` and `pipe(x, f, g)`; `Schema.TaggedError` and `Data.TaggedError` construction; a `computation` helper typed from the Effect |

A computation's body, in the core, whatever marks its steps: `const`, a step as a statement, `return`, `throw` (a
rejection in async code, a defect in a generator),
`if`, blocks, `for (const x of xs)` over an array, and steps anywhere inside an expression, run in the order JavaScript
evaluates them and only on the paths that reach them.

The core never names a library. What no adapter reads is refused where the code uses it, naming the function: for Effect
today, `forEach`, concurrency, resources and schedules; for promises, `.then` and `.catch`; and, in a computation's
body, `let`, `try`, `switch`, `for`, `while` and `break`. An outcome is a success or a failure, or, for an adapter whose
computations can die (Effect's defects), a death: an end no handler of failures sees and no law judges.
