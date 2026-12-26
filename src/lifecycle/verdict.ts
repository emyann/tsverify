// What a search answers, of orders or of kills: the shapes a world, a trace and
// a verdict have, and the words each verdict is told in. A clean search is
// `explored`, never `proved`: it says what was tried, and holds for nothing else.
import { inspect } from "node:util"

/** How an actor ended: `value` where its promise was kept, `error` where it was broken. */
export interface Ended {
  readonly ok: boolean
  readonly value?: unknown
  readonly error?: unknown
}

export interface Stage {
  /**
   * `service` as the actors are to be handed it: each call they make of its functions is seen, and each promise one answers is a place
   * to step in. What a function does inside, the service's calls to itself among it, is one step. A class or an array is refused.
   */
  readonly through: <S extends object>(name: string, service: S) => S
}

type Said = string | null | undefined

export interface World {
  /** What each actor runs, by its name. */
  readonly actors: Readonly<Record<string, () => unknown>>
  /** Asked once every actor is over, with how one of them ended: the violation in words, or null where the invariant holds. */
  readonly invariant: (ended: (actor: string) => Ended) => Said | Promise<Said>
  /** Called when the order is done with, whatever it found. */
  readonly close?: () => unknown
}

/** Builds a fresh world: it is called once for each order. */
export type Setup = (stage: Stage) => World | Promise<World>

/** What a search may do; each has a default. */
export interface Limits {
  /** The most forced switches an order may take: 1. */
  readonly switches?: number
  /** The most orders run: 10,000. */
  readonly orders?: number
  /** The most time the search takes, in milliseconds: 60,000. */
  readonly ms?: number
  /** How long an actor may show nothing, in milliseconds, before it is taken to wait for another: 200. */
  readonly patience?: number
}

/** The most steps one order takes. Only a loop that never ends takes more, and keeping each of its steps would fill the memory first. */
export const MOST_STEPS = 100_000

export interface Step {
  readonly actor: string
  /** Where it was held: at its start, at a call's answer, or at a yield, which only an Effect program is held at: before the first of `calls`. */
  readonly at: "start" | "answer" | "yield"
  /** The call it went on from: the one that answered, or at a yield the last that had. Null at its start, or where none had. */
  readonly from: string | null
  /**
   * The calls made in this step, in order, those that answered at once among them. One that another actor made meanwhile, woken by
   * something no wrapped call shows, opens with that actor's name: `second: accounts.read`.
   */
  readonly calls: ReadonlyArray<string>
  /** Whether the search forced it: the actor before it could have gone on, or an earlier answer of its own was held. */
  readonly forced: boolean
  /** The other actors that could have gone instead. */
  readonly others: ReadonlyArray<string>
  /** The actors taken to wait when this step was chosen. */
  readonly waiting: ReadonlyArray<string>
}
export type Trace = ReadonlyArray<Step>

/** What a search did, on every verdict. */
export interface Tried {
  readonly limits: Required<Limits>
  readonly actors: ReadonlyArray<string>
  /** The orders run to their end, by the forced switches each took: `[2, 10]` is 2 with none and 10 with one. */
  readonly orders: ReadonlyArray<number>
  readonly steps: number
  readonly ms: number
  /** Orders in which an actor was taken to wait, by its name, and the calls it waited on: null for something no wrapped call shows. */
  readonly waited: Readonly<Record<string, { readonly orders: number; readonly on: ReadonlyArray<string | null> }>>
  /** Orders in which an actor ended in an error, by its name, and the first such error. */
  readonly failed: Readonly<Record<string, { readonly orders: number; readonly first: unknown }>>
  /** Calls of what `through` wraps that no actor made while an order ran: seen, and no step. */
  readonly outside: number
}

export type Verdict = { readonly search: "orders"; readonly tried: Tried } & (
  | { readonly status: "explored" }
  | { readonly status: "broken"; readonly violation: string; readonly switches: number; readonly trace: Trace }
  | {
      readonly status: "cut-short"
      /** The limit that ran out, `steps` being `MOST_STEPS`, which no world sets. */
      readonly by: "orders" | "ms" | "steps"
      readonly switches: number
      /** The branches known and not run, each at least one order. */
      readonly left: number
      /** The order under way when the search stopped; empty where it stopped between two. */
      readonly trace: Trace
    }
  | { readonly status: "empty"; readonly why: string }
  | {
      readonly status: "stuck"
      readonly actors: ReadonlyArray<string>
      /** The wrapped calls each of them made that never answered; none where it waits on something else. */
      readonly on: Readonly<Record<string, ReadonlyArray<string>>>
      readonly trace: Trace
    }
  | { readonly status: "unrepeatable"; readonly expected: string; readonly got: string; readonly trace: Trace }
)
export type Explored = Extract<Verdict, { status: "explored" }>

export interface KillWorld {
  /** The program a kill cuts: synchronous, its writes made through `node:fs`. */
  readonly program: () => unknown
  /** What runs after the restart, whole. One that throws breaks the invariant. */
  readonly recovery: () => unknown
  /** Asked once the recovery is over: the violation in words, or null where the invariant holds. */
  readonly invariant: () => Said | Promise<Said>
  /** Called when the kill is done with, whatever it found. */
  readonly close?: () => unknown
}

/** Builds a fresh world: it is called once for each kill. */
export type KillSetup = () => KillWorld | Promise<KillWorld>

/** What a search of kills may do; each has a default. */
export interface KillLimits {
  /** The most kills tried: 10,000. */
  readonly kills?: number
  /** The most time the search takes, in milliseconds: 60,000. */
  readonly ms?: number
}

/** What a search of kills did, on every verdict. */
export interface KillsTried {
  readonly limits: Required<KillLimits>
  /** The kills tried: the first after the last write, then one before each write. */
  readonly kills: number
  /** The writes of the program run whole, in order: each a place for a kill, and one more after the last. */
  readonly writes: ReadonlyArray<string>
  /** Those of them that are a command run to its end, whose own writes are cut nowhere. */
  readonly commands: ReadonlyArray<string>
  readonly ms: number
}

export type KillVerdict = { readonly search: "kills"; readonly tried: KillsTried } & (
  | { readonly status: "explored" }
  | {
      readonly status: "broken"
      readonly violation: string
      /** The write the kill came before, or null for the kill after the last. */
      readonly before: string | null
      /** One step, its `calls` the writes made before the kill. */
      readonly trace: Trace
    }
  | {
      readonly status: "cut-short"
      /** The limit that ran out. */
      readonly by: "kills" | "ms"
      /** The kills not tried. */
      readonly left: number
    }
  | { readonly status: "empty"; readonly why: string }
  | { readonly status: "unrepeatable"; readonly expected: string; readonly got: string; readonly trace: Trace }
)
export type KillsExplored = Extract<KillVerdict, { status: "explored" }>

/**
 * What `exploreOrders` and `exploreKills` reject with on every verdict but `explored`: its message is the report, `verdict` the data,
 * whose `search` says which of the two it is of.
 */
export class NotExplored extends Error {
  readonly verdict: Exclude<Verdict, Explored> | Exclude<KillVerdict, KillsExplored>
  constructor(verdict: Exclude<Verdict, Explored> | Exclude<KillVerdict, KillsExplored>, message = report(verdict)) {
    super(message)
    this.name = "NotExplored"
    this.verdict = verdict
  }
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const forcedSwitches = (n: number) => (n === 0 ? "no forced switch" : count(n, "forced switch", "forced switches"))
const errorText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : inspect(e))

/** Where an actor goes on from, in words. */
export const placeText = ({ at, from }: Pick<Step, "at" | "from">) => {
  if (at === "start") return "starts"
  if (at === "answer") return `goes on from ${from}`
  return `goes on from a yield${from === null ? "" : ` after ${from}`}`
}

const stepText = (s: Step) => {
  const notes = [
    ...(s.forced ? ["forced"] : []),
    ...(s.others.length > 0 ? [`${s.others.join(", ")} could go`] : []),
    ...(s.waiting.length > 0 ? [`${s.waiting.join(", ")} taken to wait`] : []),
  ]
  return [
    `${s.actor} ${placeText(s)}`,
    s.calls.length > 0 ? `, calls ${s.calls.join(", ")}` : "",
    notes.length > 0 ? `  (${notes.join("; ")})` : "",
  ].join("")
}

/** A trace, a numbered line for each step: its last `most` where it is longer. */
const traceText = (trace: Trace, most = Infinity): Array<string> => {
  const skipped = Math.max(0, trace.length - most)
  return [
    ...(skipped > 0 ? [`  ... ${count(skipped, "step")} before these`] : []),
    ...(skipped > 0 ? trace.slice(skipped) : trace).map((s, i) => `  ${skipped + i + 1}. ${stepText(s)}`),
  ]
}

export const ranText = (t: Tried): string => {
  const ran = t.orders.reduce((a, b) => a + b, 0)
  const by = t.orders.map((n, s) => `${n} with ${forcedSwitches(s)}`).join(", ")
  return `${count(ran, "order")}${ran > 0 ? `, ${by}` : ""}; ${count(t.steps, "step")} (${t.ms} ms)`
}
export const limitsText = ({ switches, orders, ms, patience }: Tried["limits"]): string =>
  `${forcedSwitches(switches)}, ${count(orders, "order")}, ${ms} ms, ${MOST_STEPS} steps an order, patience ${patience} ms`

/** What a person has to know of a search to read its verdict: the actors taken to wait, those that failed, the calls of no actor. */
export const notesText = (t: Tried): Array<string> => {
  const { patience } = t.limits
  const waited = Object.entries(t.waited)
  return [
    ...(waited.length > 0
      ? [
          `  taken to wait: ${waited.map(([actor, w]) => `${actor} in ${count(w.orders, "order")}, on ${w.on.map((c) => c ?? "something `through` does not wrap").join(", ")}`).join("; ")}`,
          `    Nothing was seen of them for ${patience} ms. A slow call looks the same as a wait, and then orders around it`,
          "    go untried: `patience` has to be longer than the slowest call.",
        ]
      : []),
    ...Object.entries(t.failed).map(
      ([actor, f]) => `  ended in an error: ${actor} in ${count(f.orders, "order")}, at first ${errorText(f.first)}`,
    ),
    ...(t.outside > 0 ? [`  made by no actor: ${count(t.outside, "call")}, which are no steps`] : []),
  ]
}

export const headText = (v: Verdict): Array<string> => {
  switch (v.status) {
    case "explored":
      return ["explored: no order tried breaks the invariant, which is no proof that none does"]
    case "broken":
      return [`broken, with ${forcedSwitches(v.switches)}: ${v.violation}`, ...traceText(v.trace)]
    case "cut-short":
      return [
        `cut short by \`${v.by}\`, among the orders with ${forcedSwitches(v.switches)}: at least ${count(v.left, "order")} left untried`,
        ...(v.trace.length > 0 ? ["  The order under way:", ...traceText(v.trace, 20)] : []),
      ]
    case "empty":
      return [`empty: no actor could step in between another's steps, since ${v.why}`]
    case "stuck":
      return [
        "stuck: no actor can go on, by a deadlock or a wait on something outside the world",
        ...v.actors.map((a) => {
          const on = v.on[a] ?? []
          return `  ${a} waits on ${on.length > 0 ? on.join(", ") : "something `through` does not wrap"}`
        }),
        ...traceText(v.trace),
      ]
    case "unrepeatable":
      return [
        "unrepeatable: an order run again did not offer the steps it offered before",
        `  expected: ${v.expected}`,
        `  came: ${v.got}`,
        "  The setup has to build the same world each time, and `patience` to be longer than the slowest call.",
        ...traceText(v.trace),
      ]
  }
}

const triedText = (t: Tried) => [`  tried: ${ranText(t)}`, `  limits: ${limitsText(t.limits)}`, ...notesText(t)]

/** The most writes a report lists. */
const MOST_WRITES = 20

/** The writes made before a kill, a numbered line for each: the last of them where there are many. */
const madeText = (trace: Trace): Array<string> => {
  const made = trace.flatMap((s) => s.calls)
  const skipped = Math.max(0, made.length - MOST_WRITES)
  return [
    ...(skipped > 0 ? [`  ... ${count(skipped, "write")} before these`] : []),
    ...made.slice(skipped).map((w, i) => `  ${skipped + i + 1}. ${w}`),
  ]
}

const killHeadText = (v: KillVerdict): Array<string> => {
  switch (v.status) {
    case "explored": {
      const { writes } = v.tried
      const more = writes.length - MOST_WRITES
      return [
        "explored: no kill tried breaks the invariant, which is no proof that none does",
        "  The writes seen. One the program makes that is not here was not cut:",
        ...writes.slice(0, MOST_WRITES).map((w, i) => `  ${i + 1}. ${w}`),
        ...(more > 0 ? [`  ... and ${more} more`] : []),
      ]
    }
    case "broken": {
      const made = madeText(v.trace)
      const at =
        v.before === null
          ? "after its last write, nothing cut"
          : `before its write ${v.trace.flatMap((s) => s.calls).length + 1}, ${v.before}`
      return [
        `broken, the program killed ${at}: ${v.violation}`,
        ...(made.length > 0 ? ["  The writes made before the kill:", ...made] : []),
      ]
    }
    case "cut-short":
      return [`cut short by \`${v.by}\`: ${count(v.left, "kill")} left untried`]
    case "empty":
      return [`empty: no kill was checked, since ${v.why}`]
    case "unrepeatable":
      return [
        "unrepeatable: the program run again did not make the writes it made before",
        `  expected: ${v.expected}`,
        `  came: ${v.got}`,
        "  The setup has to build the same world each time, and the program to do the same in it.",
        ...madeText(v.trace),
      ]
  }
}

const killTriedText = (t: KillsTried): Array<string> => [
  `  tried: ${count(t.kills, "kill")} of ${t.writes.length + 1} (${t.ms} ms)`,
  `  limits: ${count(t.limits.kills, "kill")}, ${t.limits.ms} ms`,
  ...(t.commands.length > 0 ? [`  commands, whose own writes are not cut: ${[...new Set(t.commands)].join(", ")}`] : []),
]

/** A verdict as a person reads it, with `extra` lines of the caller's before what was tried. */
export const report = (v: Verdict | KillVerdict, extra: ReadonlyArray<string> = []): string =>
  (v.search === "kills"
    ? [...killHeadText(v), ...extra, ...killTriedText(v.tried)]
    : [...headText(v), ...extra, ...triedText(v.tried)]
  ).join("\n")
