// One order, driven to its end. Every actor is held at its start, then at the
// answer of each wrapped call that is a promise; one is let go at a time, and
// the next choice waits until all have come to rest. So a step runs from one
// answer to the next wait, its synchronous code and the start of the next call
// in it: between them, in plain async code, no other actor can step in.
import { AsyncLocalStorage } from "node:async_hooks"
import { performance } from "node:perf_hooks"
import timers from "node:timers"
import { isPromise } from "node:util/types"
import type { Ended, Step, Trace } from "./verdict.ts"

// Taken once, as this loads: a runner's fake timers, set later, do not stop the search.
const { setImmediate, setTimeout, clearTimeout } = timers
export const now = performance.now.bind(performance)
/** The longest a timer of Node's waits: one asked for more fires at once. */
const LONGEST = 2 ** 31 - 1

/** A call under way: the actor's `n`th, made inside another of its calls or of none. */
interface Call {
  readonly n: number
  readonly label: string
  readonly within: Call | undefined
}
/** Who runs: kept by Node along everything the actor awaits. */
interface Who {
  readonly stage: object
  readonly actor: string
  readonly within: Call | undefined
}
const running = new AsyncLocalStorage<Who>()

/** What an actor may go on from: its start, or a call's answer. */
interface Held {
  readonly call: Call | undefined
  readonly go: () => void
}
interface Actor {
  readonly name: string
  calls: number
  /** In the order of the calls. */
  held: Array<Held>
  /** The calls made that have not answered. */
  readonly flying: Set<Call>
  ended: Ended | undefined
}

/** One of the steps that can be taken next. */
export interface Choice {
  readonly actor: string
  readonly from: string | null
  /** Which of the actor's calls that is, from 1; 0 is its start. */
  readonly n: number
  readonly forced: boolean
}

export interface Played {
  /** `over`: every actor ended. `stuck`: none can go on. `late`: past `until`. `stopped`: by `choose`. */
  readonly end: "over" | "stuck" | "late" | "stopped"
  readonly trace: Trace
  readonly ended: ReadonlyMap<string, Ended>
  /** Of each actor not over, the calls that have not answered. */
  readonly unanswered: ReadonlyMap<string, ReadonlyArray<string>>
  /** The actors taken to wait, and on which calls: null for something no wrapped call shows. */
  readonly waited: ReadonlyMap<string, ReadonlySet<string | null>>
  readonly outside: number
  /** Whether, at some point, an actor held an answer while another could go. */
  readonly between: boolean
  /** The calls actors made, by whether what they answered was a promise. */
  readonly promised: ReadonlySet<string>
  readonly atOnce: ReadonlySet<string>
}

export interface Rules {
  readonly patience: number
  /** When to stop, by `now`. */
  readonly until: number
  /** The index of the step to take, or null to stop here. The first never forces a switch. */
  readonly choose: (choices: ReadonlyArray<Choice>) => number | null
}

export interface OrderStage {
  /**
   * Makes a call of something wrapped. `actor` is who makes it, found by the async context where it is not named: a library that runs
   * several actors in one context has to name it.
   */
  readonly call: (label: string, make: () => unknown, actor?: string) => unknown
  readonly play: (actors: Readonly<Record<string, () => unknown>>, rules: Rules) => Promise<Played>
}

const isThenable = (x: unknown) =>
  x !== null && (typeof x === "object" || typeof x === "function") && typeof (x as { then?: unknown }).then === "function"

const isWithin = (call: Call | undefined, outer: Call): boolean =>
  call !== undefined && (call.within === outer || isWithin(call.within, outer))

/** Whether nothing more is to come of an actor before it is let go. A call waits on the calls made inside it, so one held there explains it. */
const atRest = (a: Actor) =>
  (a.held.length > 0 || a.ended !== undefined) && [...a.flying].every((c) => a.held.some((h) => isWithin(h.call, c)))
/** What an actor not at rest waits on: of its calls under way, those no other explains. */
const waitsOn = (a: Actor): ReadonlyArray<string | null> => {
  const inner = [...a.flying].filter((c) => ![...a.flying, ...a.held.map((h) => h.call)].some((x) => isWithin(x, c)))
  return inner.length > 0 ? inner.map((c) => c.label) : [null]
}
const isOver = (a: Actor) => a.ended !== undefined && a.held.length === 0 && a.flying.size === 0

export const openStage = (): OrderStage => {
  const stage = {}
  const cast = new Map<string, Actor>()
  let open = false
  let fault: Error | undefined
  /** Counts what happens, and wakes the wait for it. */
  let events = 0
  let wake = () => {}
  const moved = () => {
    events++
    wake()
  }
  let current: { readonly actor: string; readonly calls: Array<string> } | undefined
  let outside = 0
  const promised = new Set<string>()
  const atOnce = new Set<string>()

  const call: OrderStage["call"] = (label, make, actor) => {
    const here = running.getStore()
    const mine = here?.stage === stage ? here : undefined
    const a = open ? cast.get(actor ?? mine?.actor ?? "") : undefined
    if (a === undefined) {
      if (open) outside++
      return make()
    }
    const made: Call = { n: ++a.calls, label, within: mine?.actor === a.name ? mine.within : undefined }
    current?.calls.push(current.actor === a.name ? label : `${a.name}: ${label}`)
    const answer = running.run({ stage, actor: a.name, within: made }, make)
    if (!isPromise(answer)) {
      if (!isThenable(answer)) {
        atOnce.add(label)
        return answer
      }
      fault = new Error(
        `${label} answers a thenable that is no promise, as a query builder does, and the search cannot hold it: wrap a function that awaits it and answers its result`,
      )
      moved()
      throw fault
    }
    promised.add(label)
    a.flying.add(made)
    // A call under way is something shown. One that answered at once is not: an actor that polls with it would never be taken to wait.
    moved()
    // Never let go once the order is done with: an order given up leaves its actors where they are.
    const hold = () =>
      new Promise<void>((go) => {
        a.flying.delete(made)
        a.held.push({ call: made, go })
        a.held.sort((x, y) => (x.call?.n ?? 0) - (y.call?.n ?? 0))
        moved()
      })
    return answer.then(
      async (value) => {
        await hold()
        return value
      },
      async (error: unknown) => {
        await hold()
        throw error
      },
    )
  }

  const play: OrderStage["play"] = async (actors, { patience, until, choose }) => {
    for (const [name, run] of Object.entries(actors)) {
      const a: Actor = { name, calls: 0, held: [], flying: new Set(), ended: undefined }
      const end = (ended: Ended) => {
        a.ended = ended
        moved()
      }
      const start = async () => run()
      a.held.push({
        call: undefined,
        go: () =>
          void running.run({ stage, actor: name, within: undefined }, start).then(
            (value) => end({ ok: true, value }),
            (error: unknown) => end({ ok: false, error }),
          ),
      })
      cast.set(name, a)
    }
    const all = [...cast.values()]

    /** Waits until every actor is at rest, or one that is not has shown nothing for `patience`. */
    const settle = async () => {
      let since = now()
      let seen = events
      for (;;) {
        // A turn of the event loop: every promise that could go on has.
        await new Promise<void>((done) => setImmediate(done))
        const t = now()
        if (fault !== undefined || all.every(atRest) || t >= until) return
        if (events !== seen) {
          seen = events
          since = t
          continue
        }
        // With nobody to let go, waiting longer costs no order: only then is it said to be stuck.
        const left = Math.min(since + (all.some((a) => a.held.length > 0) ? patience : patience * 10), until) - t
        if (left <= 0) return
        await new Promise<void>((done) => {
          const timer = setTimeout(done, Math.min(left, LONGEST))
          wake = () => {
            clearTimeout(timer)
            done()
          }
        })
        wake = () => {}
      }
    }

    const trace: Array<Step> = []
    const waited = new Map<string, Set<string | null>>()
    let between = false
    let last: string | undefined
    const played = (end: Played["end"]): Played => {
      open = false
      return {
        end,
        trace,
        ended: new Map(all.flatMap((a) => (a.ended === undefined ? [] : [[a.name, a.ended] as const]))),
        unanswered: new Map(all.filter((a) => !isOver(a)).map((a) => [a.name, [...a.flying].map((c) => c.label)])),
        waited,
        outside,
        between,
        promised,
        atOnce,
      }
    }

    open = true
    for (;;) {
      await settle()
      if (fault !== undefined) {
        open = false
        throw fault
      }
      if (all.every(isOver)) return played("over")
      if (now() >= until) return played("late")
      const able = all.filter((a) => a.held.length > 0)
      if (able.length === 0) return played("stuck")
      const restless = all.filter((a) => !atRest(a))
      for (const a of restless) waited.set(a.name, new Set([...(waited.get(a.name) ?? []), ...waitsOn(a)]))
      const waiting = restless.map((a) => a.name)
      if (able.length > 1 && able.some((a) => a.held.some((h) => h.call !== undefined))) between = true

      const before = able.find((a) => a.name === last)
      const steps = (before === undefined ? able : [before, ...able.filter((a) => a !== before)]).flatMap((a) =>
        a.held.map((held, i) => ({ a, held, forced: i > 0 || (before !== undefined && a !== before) })),
      )
      const at = choose(
        steps.map(({ a, held, forced }) => ({ actor: a.name, from: held.call?.label ?? null, n: held.call?.n ?? 0, forced })),
      )
      const step = at === null ? undefined : steps[at]
      if (step === undefined) return played("stopped")
      const { a, held, forced } = step
      a.held = a.held.filter((h) => h !== held)
      current = { actor: a.name, calls: [] }
      const others = able.filter((x) => x !== a).map((x) => x.name)
      trace.push({ actor: a.name, from: held.call?.label ?? null, calls: current.calls, forced, others, waiting })
      last = a.name
      held.go()
    }
  }
  return { call, play }
}
