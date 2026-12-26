// The entry `@emyann/tsverify/lifecycle/effect`: real Effect programs run in the
// orders their actors' steps can take. Experimental (docs/lifecycle-effect.md).
// An actor can be left only where its fiber truly gave way: at a wait, or at the
// automatic yield, which comes after a number of operations no world can know,
// so the whole search is run once for each of several such budgets. It runs the
// project's code and loads `effect`, so nothing of the verifier imports it.
import { Context, Effect, Exit, Fiber, Scheduler } from "effect"
import { search } from "../../../lifecycle/orders.ts"
import type { Call, Library, OrderStage } from "../../../lifecycle/stage.ts"
import { throughOf } from "../../../lifecycle/through.ts"
import {
  type Explored,
  headText,
  type Limits,
  limitsText,
  NotExplored,
  notesText,
  ranText,
  report,
  type Stage,
  type Tried,
  type Verdict,
  type World,
} from "../../../lifecycle/verdict.ts"

export interface EffectStage extends Stage {
  /**
   * The whole program an actor runs, on the budget the sweep is at: the operations a fiber runs before Effect makes it give way. It
   * says whose program it is too, to the fibers it forks as well, so a call a wrapped service gets from any other program is refused.
   */
  readonly budgeted: <A, E, R>(program: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>
}
/** Builds a fresh world: it is called once for each order, at each budget. */
export type EffectSetup = (stage: EffectStage) => World | Promise<World>

/** What a sweep may do. Each limit but `budgets` holds for the search at one budget, not for them all. */
export interface EffectLimits extends Limits {
  /** The operations a fiber runs before it gives way, a search for each, in this order: 256, 64, 16, 4. Each is a whole number from 4. */
  readonly budgets?: ReadonlyArray<number>
}

/** The search at one budget that ran to its limits and broke nothing. */
export interface Swept {
  /** The budget, in operations. */
  readonly ops: number
  readonly tried: Tried
  /** Why no actor could step in between another's steps at this budget, where none could: nothing was checked there. */
  readonly empty?: string
}
export interface EffectExplored {
  readonly status: "explored"
  readonly budgets: ReadonlyArray<Swept>
}

const DEFAULT_BUDGETS: ReadonlyArray<number> = [256, 64, 16, 4]
/** Below it a fiber can give way for ever, each resumption spending the budget before the program's own next operation. */
const LEAST_BUDGET = 4
const budgetsOf = (given: ReadonlyArray<number>) => {
  if (given.length === 0) throw new RangeError("`budgets` is empty: name one budget at least")
  for (const ops of given)
    if (!Number.isInteger(ops) || ops < LEAST_BUDGET)
      throw new RangeError(`each of \`budgets\` is a whole number of operations from ${LEAST_BUDGET}: ${ops}`)
  return [...given]
}

/** Whose program a fiber runs, and inside which wrapped call: kept in its context, so a fiber it forks has it too. */
interface Here {
  readonly stage: OrderStage
  readonly actor: string
  readonly within: Call | undefined
}
const Here = Context.Reference<Here | undefined>("@emyann/tsverify/lifecycle/Here", { defaultValue: () => undefined })

/** Who the fiber `here` was read from runs for in this order. A program of an actor's that `budgeted` was not given ends the search. */
const driven = (stage: OrderStage, label: string, here: Here | undefined): Here | undefined => {
  if (here?.stage === stage) return stage.runs() ? here : undefined
  const actor = stage.here()
  if (actor === undefined) return undefined
  throw stage.refuse(
    `${actor} called ${label} from a program \`budgeted\` was not given, so no budget holds for it: hand \`budgeted\` the whole program the actor runs`,
  )
}

/** Waits until the search lets the actor go on. Interrupted, it gives the hold up. */
const held = ({ stage, actor }: Here, at: "yield" | "answer", call: Call) =>
  Effect.callback<void>((resume) => {
    const giveUp = stage.hold(actor, at, call, () => resume(Effect.void))
    return Effect.sync(giveUp)
  })

/**
 * Whether Effect makes the fiber give way before the operation this one answers. Asked for, since a yield there would fall after the
 * call is begun and before anything of it has run, where nobody would be held.
 */
const givesWayNext = (fiber: Fiber.Fiber<unknown, unknown>) =>
  !fiber.getRef(Scheduler.PreventSchedulerYield) && fiber.currentOpCount + 1 >= fiber.getRef(Scheduler.MaxOpsBeforeYield)

/** `program`, each run of which is a call `label`. */
const seen = <A, E, R>(stage: OrderStage, label: string, program: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.withFiber((fiber) => {
    const here = driven(stage, label, fiber.getRef(Here))
    if (here === undefined) {
      stage.outside()
      return program
    }
    const { actor } = here
    const call = stage.number(actor, label, here.within)
    let begun = false
    let waited = false
    const begin = () => {
      begun = true
      stage.begin(actor, call)
      return program
    }
    // Asked and begun in one operation: between two of them the fiber could give way unseen.
    return Effect.withFiber((now) =>
      stage.gaveWay(actor) || givesWayNext(now) ? Effect.andThen(held(here, "yield", call), Effect.suspend(begin)) : begin(),
    ).pipe(
      Effect.provideService(Here, { stage, actor, within: call }),
      // On an interruption too, and before anything more of the actor's runs.
      Effect.onExit(() =>
        Effect.sync(() => {
          if (!begun) return
          waited = stage.gaveWay(actor)
          stage.end(actor, call)
        }),
      ),
      Effect.exit,
      Effect.flatMap((exit) => (waited ? Effect.andThen(held(here, "answer", call), exit) : exit)),
    )
  })

const library: Library = {
  // An `Exit` is an effect too, but one already over: a value.
  program: (stage, label, value) => (Effect.isEffect(value) && !Exit.isExit(value) ? seen(stage, label, value) : undefined),
  // A `Ref`, a `Queue`, a `Stream`: Effect's own functions read what is inside, which a wrapped one would hide.
  whole: (value) => "pipe" in value,
  caller: (stage, label) => {
    const fiber = Fiber.getCurrent()
    return fiber && driven(stage, label, fiber.getRef(Here))
  },
}

const stageAt =
  (ops: number) =>
  (stage: OrderStage): EffectStage => ({
    through: throughOf(stage),
    budgeted: (program) =>
      Effect.suspend(() => {
        const actor = stage.here()
        if (actor === undefined) return program
        return program.pipe(
          Effect.provideService(Here, { stage, actor, within: undefined }),
          Effect.provideService(Scheduler.MaxOpsBeforeYield, ops),
        )
      }),
  })

const opsText = (budgets: ReadonlyArray<number>) => budgets.join(", ")
/** The budgets searched to their limits, by whether an actor could step in at them. */
const sweptText = (swept: ReadonlyArray<Swept>): Array<string> => {
  const [clean, empty] = [swept.filter((s) => s.empty === undefined), swept.filter((s) => s.empty !== undefined)]
  return [
    ...(clean.length > 0 ? [`clean at ${opsText(clean.map((s) => s.ops))}`] : []),
    ...(empty.length > 0 ? [`no actor could step in at ${opsText(empty.map((s) => s.ops))}`] : []),
  ]
}
const budgetsText = (said: ReadonlyArray<string>) => `  budgets: ${said.join("; ")} (operations before a fiber gives way)`

const exploredText = (v: Explored, swept: ReadonlyArray<Swept>) =>
  [
    ...headText(v),
    budgetsText(sweptText(swept)),
    "    In production a fiber may give way where none of these budgets makes it.",
    ...swept.flatMap(({ ops, tried, empty }) => [
      `  at ${ops} operations: ${ranText(tried)}`,
      ...(empty === undefined ? [] : [`    no actor could step in, since ${empty}`]),
      ...notesText(tried).map((line) => `  ${line}`),
    ]),
    `  limits at each budget: ${limitsText(v.tried.limits)}`,
  ].join("\n")

type Found = Exclude<Verdict, Explored>
const STOPPED: Readonly<Record<Found["status"], string>> = {
  broken: "broken",
  "cut-short": "cut short",
  empty: "no actor could step in",
  stuck: "stuck",
  unrepeatable: "unrepeatable",
}

/** What `exploreEffects` rejects with on every verdict but `explored`: `verdict` is that of the search at `ops` operations. */
export class NotSwept extends NotExplored {
  declare readonly verdict: Found
  /** The budget the verdict came at. */
  readonly ops: number
  /** The searches before it, each run to its limits with nothing broken. */
  readonly before: ReadonlyArray<Swept>
  /** The budgets not tried. */
  readonly left: ReadonlyArray<number>
  constructor(verdict: Found, ops: number, before: ReadonlyArray<Swept>, left: ReadonlyArray<number>) {
    const said =
      verdict.status === "empty"
        ? sweptText([...before, { ops, tried: verdict.tried, empty: verdict.why }])
        : [`${STOPPED[verdict.status]} at ${ops}`, ...sweptText(before), ...(left.length > 0 ? [`not tried: ${opsText(left)}`] : [])]
    super(verdict, report(verdict, [budgetsText(said)]))
    this.name = "NotSwept"
    this.ops = ops
    this.before = before
    this.left = left
  }
}

/**
 * Runs the world `setup` builds in the orders its actors' steps can take, all of them once for each budget. Resolves, its report
 * printed, where every search ran to its limits, none broke the invariant, and at one budget at least an actor could step in between
 * another's steps. Rejects with `NotSwept` at the first budget with any other verdict, and with a plain `Error` where the world itself
 * is at fault.
 */
export const exploreEffects = async (setup: EffectSetup, limits: EffectLimits = {}): Promise<EffectExplored> => {
  const { budgets: given = DEFAULT_BUDGETS, ...each } = limits
  const budgets = budgetsOf(given)
  const swept: Array<Swept> = []
  let clean: Explored | undefined
  let last: { readonly verdict: Extract<Verdict, { status: "empty" }>; readonly ops: number } | undefined
  for (const [i, ops] of budgets.entries()) {
    const verdict = await search(setup, each, stageAt(ops), library)
    if (verdict.status !== "explored" && verdict.status !== "empty") throw new NotSwept(verdict, ops, swept, budgets.slice(i + 1))
    if (verdict.status === "explored") clean = verdict
    else last = { verdict, ops }
    swept.push({ ops, tried: verdict.tried, ...(verdict.status === "empty" ? { empty: verdict.why } : {}) })
  }
  if (clean === undefined) {
    // Of every budget, then: there is one at least.
    if (last === undefined) throw new Error("a sweep of no budget")
    throw new NotSwept(last.verdict, last.ops, swept.slice(0, -1), [])
  }
  console.log(exploredText(clean, swept))
  return { status: "explored", budgets: swept }
}

export type { Ended, Limits, Stage, Step, Trace, Tried, Verdict, World } from "../../../lifecycle/verdict.ts"
