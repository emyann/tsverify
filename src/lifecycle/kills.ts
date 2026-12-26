// The search: the program run once whole, which is the kill after its last
// write, then once for each write, killed before it. Each run has a fresh world,
// whose recovery then runs whole, and whose invariant is asked.
import path from "node:path"
import { isPromise } from "node:util/types"
import { asked, limitOf, messageOf, thenClosed } from "./part.ts"
import { now } from "./stage.ts"
import {
  type KillLimits,
  type KillSetup,
  type KillsExplored,
  type KillsTried,
  type KillVerdict,
  NotExplored,
  report,
  type Trace,
} from "./verdict.ts"
import { type Run, runKilledAt, type Seen } from "./writes.ts"

const limitsOf = (given: KillLimits): Required<KillLimits> => ({
  kills: limitOf("kills", given.kills ?? 10_000, 1),
  ms: limitOf("ms", given.ms ?? 60_000, 1),
})

/** How many folders every path of these writes is under. A temporary folder has another name in each run, but the same depth. */
const sharedDepth = (seen: ReadonlyArray<Seen>): number => {
  const [first = [], ...others] = seen.flatMap((s) => s.paths.map((p) => path.dirname(p).split(path.sep)))
  const differs = first.findIndex((name, i) => others.some((o) => o[i] !== name))
  const shared = differs === -1 ? first.length : differs
  // The root alone is no folder worth leaving out.
  return shared > 1 ? shared : 0
}
/** A write as it is told: its call, then its paths from the folder they share. */
const labelOf = (s: Seen, depth: number) => {
  const short = (p: string) => p.split(path.sep).slice(depth).join("/") || p
  return [s.call, s.command ?? s.paths.map(short).join(" -> ")].filter((part) => part !== "").join(" ")
}

const isThenable = (answer: unknown) =>
  ((typeof answer === "object" && answer !== null) || typeof answer === "function") &&
  typeof (answer as { readonly then?: unknown }).then === "function"

/** What makes a run no run to judge, whichever write it was killed before. */
const checkRun = (run: Run) => {
  // Handled here, since nobody will: the program's promise broken would otherwise end the process.
  if (isPromise(run.answer)) run.answer.catch(() => {})
  if (run.refused.length > 0)
    throw new Error(
      `the program calls ${[...new Set(run.refused)].join(", ")}, which answers before its write is made: exploreKills cuts only writes made at once, by the \`Sync\` functions of node:fs`,
    )
  if (isThenable(run.answer))
    throw new Error("the program answered a promise: exploreKills cuts synchronous code alone, and what runs after an `await` is not seen")
}

const search = async (setup: KillSetup, given: KillLimits): Promise<KillVerdict> => {
  const limits = limitsOf(given)
  const began = now()
  let whole: ReadonlyArray<Seen> = []
  let depth = 0
  let kills = 0
  const labels = (seen: ReadonlyArray<Seen>) => seen.map((s) => labelOf(s, depth))
  const tried = (): KillsTried => ({
    limits,
    kills,
    writes: labels(whole),
    commands: labels(whole.filter((s) => s.command !== undefined)),
    ms: Math.round(now() - began),
  })
  const traceOf = (seen: ReadonlyArray<Seen>): Trace => [
    { actor: "program", at: "start", from: null, calls: labels(seen), forced: false, others: [], waiting: [] },
  ]

  /** Where a run killed before the write `at` went another way than the whole one: by its calls alone, since a temporary name differs. */
  const difference = (run: Run, at: number) => {
    const made = run.killed === undefined ? run.seen : [...run.seen, run.killed]
    for (const [i, expected] of whole.slice(0, at + 1).entries()) {
      const got = made[i]
      if (got?.call === expected.call) continue
      const ended = run.threw === undefined ? "the program ended" : `the program threw: ${messageOf(run.threw.error)}`
      return {
        expected: labelOf(expected, depth),
        got: got === undefined ? ended : labelOf(got, depth),
        trace: traceOf(run.seen.slice(0, i)),
      }
    }
    return undefined
  }

  /** One kill, before the write `at`, or after the last where it is null. */
  const kill = async (at: number | null): Promise<KillVerdict | undefined> => {
    const write = at === null ? undefined : whole[at]
    const when =
      at === null || write === undefined
        ? "with the program run whole"
        : `with the program killed before its write ${at + 1}, ${labelOf(write, depth)}`
    const world = await asked("the setup", when, setup)
    const judged = async (): Promise<KillVerdict | undefined> => {
      const run = runKilledAt(at ?? Infinity, () => world.program())
      checkRun(run)
      if (at === null) {
        const { threw } = run
        if (threw !== undefined)
          await asked("the program", when, () => {
            throw threw.error
          })
        whole = run.seen
        depth = sharedDepth(whole)
      } else {
        const differs = difference(run, at)
        if (differs !== undefined) return { search: "kills", status: "unrepeatable", ...differs, tried: tried() }
      }
      kills++
      const violation = await recovered(
        () => world.recovery(),
        () => asked("the invariant", when, () => world.invariant()),
      )
      if (violation === null || violation === undefined) return undefined
      const before = run.killed === undefined ? null : labelOf(run.killed, depth)
      return { search: "kills", status: "broken", violation, before, trace: traceOf(run.seen), tried: tried() }
    }
    return thenClosed(judged, () => asked("`close`", when, () => world.close?.()))
  }

  const uncut = await kill(null)
  if (uncut !== undefined) return uncut
  for (let at = 0; at < whole.length; at++) {
    const by = kills >= limits.kills ? "kills" : now() - began >= limits.ms ? "ms" : undefined
    if (by !== undefined) return { search: "kills", status: "cut-short", by, left: whole.length - at, tried: tried() }
    const verdict = await kill(at)
    if (verdict !== undefined) return verdict
  }
  if (whole.some((s) => s.command === undefined)) return { search: "kills", status: "explored", tried: tried() }
  return { search: "kills", status: "empty", why: whyEmpty(tried().commands), tried: tried() }
}

/** What the invariant says once the recovery is over: one that fails has recovered nothing. */
const recovered = async <A>(recovery: () => unknown, invariant: () => Promise<A>): Promise<A | string> => {
  try {
    await recovery()
  } catch (error) {
    return `the recovery failed: ${messageOf(error)}`
  }
  return invariant()
}

const whyEmpty = (commands: ReadonlyArray<string>) =>
  commands.length > 0
    ? `the program wrote nothing itself, and only ran commands, whose own writes are not seen: ${[...new Set(commands)].join(", ")}`
    : "the program made no write through `node:fs`: it writes nothing, or by a way the search does not see"

/**
 * Runs the program of the world `setup` builds, killed before each of its writes, then its recovery, a fresh world for each kill.
 * Resolves, its report printed, where every kill within the limits kept the invariant and a write was seen. Rejects with `NotExplored`
 * on any other verdict, and with a plain `Error` where the world itself threw, or its program writes in a way that cannot be cut.
 */
export const exploreKills = async (setup: KillSetup, limits: KillLimits = {}): Promise<KillsExplored> => {
  const verdict = await search(setup, limits)
  if (verdict.status !== "explored") throw new NotExplored(verdict)
  console.log(report(verdict))
  return verdict
}
