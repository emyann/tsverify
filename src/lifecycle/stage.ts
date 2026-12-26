// One order, driven to its end. Every actor is held at its start, then at the
// answer of each wrapped call that is a promise; one is let go at a time, and
// the next choice waits until all have come to rest. So a step runs from one
// answer to the next wait, its synchronous code and the start of the next call
// in it: between them, in plain async code, no other actor can step in.
// A library whose answers are programs not yet run, Effect say, says through a
// `Library` when one is run, and holds the actor where it gave way unasked.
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
export interface Call {
  readonly n: number
  readonly label: string
  readonly within: Call | undefined
}
/** Who runs: kept by Node along everything the actor awaits. */
interface Who {
  readonly stage: OrderStage
  readonly actor: string
  readonly within: Call | undefined
}
const running = new AsyncLocalStorage<Who>()

/** What an actor may go on from: its start, a call's answer, or a place it had given way at before `call`. */
interface Held {
  readonly at: Step["at"]
  readonly call: Call | undefined
  readonly from: string | null
  readonly go: () => void
}
interface Actor {
  readonly name: string
  calls: number
  /** The last call that answered. */
  last: string | null
  /** The synchronous stretch it was last seen in. */
  seen: number
  /**
   * The calls under way when it was seen again past a place it gave way at and was not held at, since it was last let go: each has
   * waited, though `seen` no longer tells.
   */
  readonly waited: Set<Call>
  /** In the order of the calls. */
  held: Array<Held>
  /** The calls made that have not answered. */
  readonly flying: Set<Call>
  ended: Ended | undefined
}

/** One of the steps that can be taken next. */
export interface Choice {
  readonly actor: string
  readonly at: Step["at"]
  readonly from: string | null
  /** Which of the actor's calls it was held at, from 1; 0 is its start. */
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
  /** Whether, at some point, an actor was held past its start while another could go. */
  readonly between: boolean
  /** The calls an actor was held at, and those that answered at once. */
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

/** A library whose functions answer programs, which call nothing until they are run. */
export interface Library {
  /** `value` made so that each run of it is a call `label`; undefined where it is no such program. */
  readonly program: (stage: OrderStage, label: string, value: unknown) => unknown
  /** Whether a service's field is a value of the library's own, handed on as it is. */
  readonly whole: (value: object) => boolean
  /** Whose code runs now, and inside which call, where the library knows. Refuses a caller of `label` it cannot drive. */
  readonly caller: (stage: OrderStage, label: string) => { readonly actor: string; readonly within: Call | undefined } | undefined
}

export interface OrderStage {
  readonly library: Library | undefined
  /** The actor of the async context, while its order runs. */
  readonly here: () => string | undefined
  /** Whether the order is under way, so an actor of it can be held. */
  readonly runs: () => boolean
  /** Numbers a call a library's program comes to: `begin` says it is made, `end` that it is over. */
  readonly number: (actor: string, label: string, within: Call | undefined) => Call
  readonly begin: (actor: string, call: Call) => void
  /** Answers whether the actor gave way inside the call and was not held since, so is to be held at its answer. */
  readonly end: (actor: string, call: Call) => boolean
  /** Whether anything else of the process can have run since the actor was last seen. */
  readonly gaveWay: (actor: string) => boolean
  /** Holds the actor before `call`, or at its answer, until the search lets it go on, by `go`. Answers how to give the hold up. */
  readonly hold: (actor: string, at: "yield" | "answer", call: Call, go: () => void) => () => void
  /** Ends the search by a fault of the world, and answers it. */
  readonly refuse: (why: string) => Error
  /** Counts a call no actor made. */
  readonly outside: () => void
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

/**
 * The synchronous stretch under way, for the whole process: a microtask ends it, asked for the first time the stretch is read, so
 * before anything the actor read does next can let other code run.
 */
let stretch = 0
let watched = false
const stretchNow = () => {
  if (!watched) {
    watched = true
    queueMicrotask(() => {
      watched = false
      stretch++
    })
  }
  return stretch
}

export const openStage = (library?: Library): OrderStage => {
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

  const actorOf = (name: string): Actor => {
    const a = cast.get(name)
    if (a === undefined) throw new Error(`no actor is named ${name}`)
    return a
  }
  const said = (a: Actor, label: string) => current?.calls.push(current.actor === a.name ? label : `${a.name}: ${label}`)
  const refuse: OrderStage["refuse"] = (why) => {
    fault = new Error(why)
    moved()
    return fault
  }
  const mineNow = () => {
    const who = running.getStore()
    return who?.stage === stage ? who : undefined
  }

  /** Lets an actor go only by its own async context, which a library that resumes it from here would lose. */
  const hold = (a: Actor, at: "yield" | "answer", made: Call, go: () => void) => {
    const held: Held = {
      at,
      call: made,
      from: at === "answer" ? made.label : a.last,
      go: () => {
        a.seen = stretchNow()
        a.waited.clear()
        running.run({ stage, actor: a.name, within: made.within }, go)
      },
    }
    promised.add(made.label)
    a.held.push(held)
    a.held.sort((x, y) => (x.call?.n ?? 0) - (y.call?.n ?? 0))
    moved()
    return held
  }
  const begin: OrderStage["begin"] = (actor, made) => {
    const a = actorOf(actor)
    a.seen = stretchNow()
    a.flying.add(made)
    said(a, made.label)
    moved()
  }
  const end: OrderStage["end"] = (actor, made) => {
    const a = actorOf(actor)
    a.flying.delete(made)
    a.last = made.label
    const waited = a.waited.delete(made) || a.seen !== stretchNow()
    if (!waited) atOnce.add(made.label)
    moved()
    return waited
  }
  /** Sees the actor at a call made already, so a yield before it is past: what follows in this stretch is of its step. */
  const seenMaking = (a: Actor) => {
    if (a.seen !== stretchNow()) for (const c of a.flying) a.waited.add(c)
    a.seen = stretchNow()
  }

  const call: OrderStage["call"] = (label, make, actor) => {
    const known = open ? library?.caller(stage, label) : undefined
    const mine = known ?? mineNow()
    const a = open ? cast.get(actor ?? mine?.actor ?? "") : undefined
    if (a === undefined) {
      const answer = make()
      const program = library?.program(stage, label, answer)
      if (program !== undefined) return program
      if (open) outside++
      return answer
    }
    const made: Call = { n: ++a.calls, label, within: mine?.actor === a.name ? mine.within : undefined }
    const at = current?.calls.length ?? 0
    said(a, label)
    let answer: unknown
    try {
      answer = running.run({ stage, actor: a.name, within: made }, make)
    } catch (error) {
      seenMaking(a)
      throw error
    }
    const program = library?.program(stage, label, answer)
    if (program !== undefined) {
      // Nothing is called yet: each run of the program will be.
      current?.calls.splice(at, 1)
      if (a.calls === made.n) a.calls--
      return program
    }
    seenMaking(a)
    if (!isPromise(answer)) {
      if (!isThenable(answer)) {
        atOnce.add(label)
        return answer
      }
      throw refuse(
        `${label} answers a thenable that is no promise, as a query builder does, and the search cannot hold it: wrap a function that awaits it and answers its result`,
      )
    }
    promised.add(label)
    a.flying.add(made)
    // A call under way is something shown. One that answered at once is not: an actor that polls with it would never be taken to wait.
    moved()
    // Never let go once the order is done with: an order given up leaves its actors where they are.
    const answered = () =>
      new Promise<void>((go) => {
        a.flying.delete(made)
        a.last = label
        hold(a, "answer", made, go)
      })
    return answer.then(
      async (value) => {
        await answered()
        return value
      },
      async (error: unknown) => {
        await answered()
        throw error
      },
    )
  }

  const play: OrderStage["play"] = async (actors, { patience, until, choose }) => {
    for (const [name, run] of Object.entries(actors)) {
      const a: Actor = { name, calls: 0, last: null, seen: -1, waited: new Set(), held: [], flying: new Set(), ended: undefined }
      const over = (ended: Ended) => {
        a.ended = ended
        moved()
      }
      const start = async () => run()
      a.held.push({
        at: "start",
        call: undefined,
        from: null,
        go: () => {
          a.seen = stretchNow()
          void running.run({ stage, actor: name, within: undefined }, start).then(
            (value) => over({ ok: true, value }),
            (error: unknown) => over({ ok: false, error }),
          )
        },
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
      if (able.length > 1 && able.some((a) => a.held.some((h) => h.at !== "start"))) between = true

      const before = able.find((a) => a.name === last)
      const steps = (before === undefined ? able : [before, ...able.filter((a) => a !== before)]).flatMap((a) =>
        a.held.map((held, i) => ({ a, held, forced: i > 0 || (before !== undefined && a !== before) })),
      )
      const at = choose(steps.map(({ a, held, forced }) => ({ actor: a.name, at: held.at, from: held.from, n: held.call?.n ?? 0, forced })))
      const step = at === null ? undefined : steps[at]
      if (step === undefined) return played("stopped")
      const { a, held, forced } = step
      a.held = a.held.filter((h) => h !== held)
      current = { actor: a.name, calls: [] }
      const others = able.filter((x) => x !== a).map((x) => x.name)
      trace.push({ actor: a.name, at: held.at, from: held.from, calls: current.calls, forced, others, waiting })
      last = a.name
      held.go()
    }
  }
  const stage: OrderStage = {
    library,
    here: () => (open ? mineNow()?.actor : undefined),
    runs: () => open,
    number: (actor, label, within) => ({ n: ++actorOf(actor).calls, label, within }),
    begin,
    end,
    gaveWay: (actor) => actorOf(actor).seen !== stretchNow(),
    hold: (actor, at, made, go) => {
      const a = actorOf(actor)
      const held = hold(a, at, made, go)
      return () => {
        a.held = a.held.filter((h) => h !== held)
        moved()
      }
    },
    refuse,
    outside: () => {
      if (open) outside++
    },
    call,
    play,
  }
  return stage
}
