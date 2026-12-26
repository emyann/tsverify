// The search: each order run from a fresh world, first those with no forced
// switch, then those with one, up to the limit. Running an order finds the
// steps it could have taken instead; each opens a branch, kept under the
// switches it needs, and one past the limit is dropped there, never run. So no
// order runs twice, and a finding's switches are the fewest that reach it.
import { type Choice, type Library, now, openStage, type OrderStage, type Played } from "./stage.ts"
import { throughOf } from "./through.ts"
import {
  type Ended,
  type Explored,
  type Limits,
  MOST_STEPS,
  NotExplored,
  placeText,
  report,
  type Setup,
  type Stage,
  type Tried,
  type Verdict,
  type World,
} from "./verdict.ts"

const DEFAULTS: Required<Limits> = { switches: 1, orders: 10_000, ms: 60_000, patience: 200 }
const limitsOf = (given: Limits): Required<Limits> => {
  const of = (name: keyof Limits) => {
    const limit = given[name] ?? DEFAULTS[name]
    const least = name === "switches" ? 0 : 1
    if (!(Number.isInteger(limit) || limit === Infinity) || limit < least)
      throw new RangeError(`\`${name}\` is a whole number from ${least}, or Infinity: ${limit}`)
    return limit
  }
  return { switches: of("switches"), orders: of("orders"), ms: of("ms"), patience: of("patience") }
}

/** An order as it ran: at each step, what could be done and what was. */
interface Path {
  readonly choices: Array<string>
  readonly taken: Array<number>
}
/** An order to run: `path` up to its step `at`, where `take` is done instead, then never a forced switch. */
interface Branch {
  readonly path: Path
  readonly at: number
  readonly take: number
}

const choiceText = (c: Choice) => `${c.actor} ${placeText(c)}${c.at === "start" ? "" : ` (its call ${c.n})`}`

/** Runs a part of the world, and names it where it throws. */
const asked = async <A>(part: string, order: number, run: () => A | Promise<A>): Promise<A> => {
  try {
    return await run()
  } catch (cause) {
    throw new Error(`${part} threw, in order ${order}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
}

/** The search itself, and its verdict whatever it is. `stageOf` makes what the setup is handed; `library` is one whose programs are driven too. */
export const search = async <S extends Stage>(
  setup: (stage: S) => World | Promise<World>,
  given: Limits,
  stageOf: (stage: OrderStage) => S,
  library?: Library,
): Promise<Verdict> => {
  const limits = limitsOf(given)
  const began = now()
  const until = began + limits.ms
  const levels: Array<Array<Branch>> = [[{ path: { choices: [], taken: [] }, at: -1, take: 0 }]]
  const orders: Array<number> = []
  const waited = new Map<string, { orders: number; on: ReadonlyArray<string | null> }>()
  const failed = new Map<string, { orders: number; first: unknown }>()
  const promised = new Set<string>()
  const atOnce = new Set<string>()
  let actors: ReadonlyArray<string> = []
  let ran = 0
  let steps = 0
  let outside = 0
  let between = false

  const tried = (): Tried => ({
    limits,
    actors,
    orders,
    steps,
    ms: Math.round(now() - began),
    waited: Object.fromEntries(waited),
    failed: Object.fromEntries(failed),
    outside,
  })
  const count = (p: Played) => {
    steps += p.trace.length
    outside += p.outside
    between ||= p.between
    for (const [name, on] of p.waited) {
      const before = waited.get(name)
      waited.set(name, { orders: (before?.orders ?? 0) + 1, on: [...new Set([...(before?.on ?? []), ...on])] })
    }
    for (const label of p.promised) promised.add(label)
    for (const label of p.atOnce) atOnce.add(label)
    for (const [name, { ok, error }] of p.ended) {
      if (ok) continue
      const before = failed.get(name)
      failed.set(name, { orders: (before?.orders ?? 0) + 1, first: before === undefined ? error : before.first })
    }
  }

  /** Runs one order of `switches` forced switches, and keeps the branches it opens. `left` is how many are known, this one among them. */
  const run = async (branch: Branch, switches: number, left: () => number): Promise<Verdict | undefined> => {
    const stage = openStage(library)
    const order = ran + 1
    const world: World = await asked("the setup", order, () => setup(stageOf(stage)))
    const path: Path = { choices: [], taken: [] }
    let differs: { readonly expected: string; readonly got: string } | undefined
    let endless = false
    const opened: Array<{ readonly to: number; readonly branch: Branch }> = []
    const choose = (choices: ReadonlyArray<Choice>): number | null => {
      const at = path.taken.length
      if (at === MOST_STEPS) {
        endless = true
        return null
      }
      const text = choices.map(choiceText).join(", or ")
      let take = 0
      if (at <= branch.at) {
        const expected = branch.path.choices[at] ?? ""
        if (text !== expected) {
          differs = { expected, got: text }
          return null
        }
        take = at === branch.at ? branch.take : (branch.path.taken[at] ?? 0)
      } else
        for (const [i, choice] of choices.entries()) {
          const to = switches + (choice.forced ? 1 : 0)
          if (i > 0 && to <= limits.switches) opened.push({ to, branch: { path, at, take: i } })
        }
      path.choices.push(text)
      path.taken.push(take)
      return take
    }

    const judged = async (): Promise<Verdict | undefined> => {
      actors = Object.keys(world.actors)
      const p = await stage.play(world.actors, { patience: limits.patience, until, choose })
      count(p)
      const { trace } = p
      const by = p.end === "late" ? "ms" : endless ? "steps" : undefined
      if (by !== undefined) return { status: "cut-short", by, switches, left: left(), trace, tried: tried() }
      // An order run again that ends before the step it was run for: that step never came.
      if (p.end !== "stopped" && path.taken.length <= branch.at)
        differs = {
          expected: branch.path.choices[path.taken.length] ?? "",
          got: p.end === "over" ? "every actor was over" : "no actor could go on",
        }
      if (differs !== undefined) return { status: "unrepeatable", ...differs, trace, tried: tried() }
      if (p.end === "stuck")
        return { status: "stuck", actors: [...p.unanswered.keys()], on: Object.fromEntries(p.unanswered), trace, tried: tried() }

      ran++
      orders[switches] = (orders[switches] ?? 0) + 1
      const ended = (name: string): Ended => {
        const e = p.ended.get(name)
        if (e === undefined) throw new RangeError(`no actor is named ${JSON.stringify(name)}: the world has ${actors.join(", ")}`)
        return e
      }
      const violation = await asked("the invariant", order, () => world.invariant(ended))
      if (violation !== null && violation !== undefined) return { status: "broken", violation, switches, trace, tried: tried() }
      for (const { to, branch: next } of opened) (levels[to] ??= []).push(next)
      return undefined
    }
    const close = () => asked("`close`", order, () => world.close?.())
    let verdict: Verdict | undefined
    try {
      verdict = await judged()
    } catch (error) {
      // What was found first is what is told: a world already at fault may well not close.
      await close().catch(() => {})
      throw error
    }
    if (verdict === undefined) await close()
    else await close().catch(() => {})
    return verdict
  }

  for (let switches = 0; switches < levels.length; switches++) {
    // It grows as it is read: an order opens branches of its own number of switches too.
    const level = levels[switches] ?? []
    for (let i = 0; i < level.length; i++) {
      const left = () => level.length - i + levels.slice(switches + 1).reduce((n, l) => n + l.length, 0)
      const by = ran >= limits.orders ? "orders" : now() >= until ? "ms" : undefined
      if (by !== undefined) return { status: "cut-short", by, switches, left: left(), trace: [], tried: tried() }
      const branch = level[i]
      const verdict = branch && (await run(branch, switches, left))
      if (verdict !== undefined) return verdict
    }
  }
  if (between) return { status: "explored", tried: tried() }
  return { status: "empty", why: whyEmpty(actors, promised, atOnce, outside), tried: tried() }
}

const whyEmpty = (actors: ReadonlyArray<string>, promised: ReadonlySet<string>, atOnce: ReadonlySet<string>, outside: number) => {
  if (actors.length < 2) return `the world has ${actors.length === 0 ? "no actor" : "one actor"}`
  if (promised.size > 0)
    return `an actor gave way only when no other was left to go, at each of the calls that waited (${[...promised].join(", ")})`
  if (atOnce.size > 0) return `every wrapped call answered at once, with nothing to wait for: ${[...atOnce].join(", ")}`
  return outside > 0
    ? `the calls of what \`through\` wraps (${outside}) were made in no actor's own async context`
    : "no actor called anything `through` wraps"
}

/**
 * Runs the world `setup` builds in the orders its actors' steps can take, a fresh world for each. Resolves, its report printed, where
 * every order within the limits kept the invariant and an actor could step in between another's steps. Rejects with `NotExplored` on
 * any other verdict, and with a plain `Error` where the world itself threw.
 */
export const exploreOrders = async (setup: Setup, limits: Limits = {}): Promise<Explored> => {
  const verdict = await search(setup, limits, (stage) => ({ through: throughOf(stage) }))
  if (verdict.status !== "explored") throw new NotExplored(verdict)
  console.log(report(verdict))
  return verdict
}
