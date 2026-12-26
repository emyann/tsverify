// The blind trial's page (docs/blind-trial.md) says what its records say, and
// the records say what the tries' own output says. The records and the output
// are kept as handed over, in docs/experiment-2026-12-26-blind-trial/: a page
// or a record edited by hand is refused here. The figures repeated in the
// page's prose are read by no test.
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"

type Bug = { name: string; kind: string; buggy: string; fix: string; fixed: string; sentence: string }
type Search = {
  search: string
  limits: { switches: number; orders: number; ms: number; patience: number }
  budgets: number[] | null
}
type Run = {
  verdict: string
  outcome: string
  ms: number | null
  orders: number | null
  at: { switches: number; budget: number | null } | { write: number } | null
  adapted?: boolean
  reading: string | null
  reader: string | null
}
type Try = {
  bug: string
  try: number
  run: string
  state: string
  why: string | null
  minutes: number | null
  usd: number | null
  world: { files: number; lines: number; searches: Search[] } | null
  namedFirst: boolean | null
  buggy: Run | null
  fix: Run | null
}
type Results = { bugs: Bug[]; tries: Try[]; departures: { what: string }[] }

const root = path.resolve(import.meta.dirname, "..")
const FOLDER = path.join(root, "docs/experiment-2026-12-26-blind-trial")
const results = JSON.parse(readFileSync(path.join(FOLDER, "results.json"), "utf8")) as Results
const counted = results.tries.filter((t) => t.state === "counted")
const nameOf = (t: Try) => `${t.bug} ${t.try}`

/** The outcomes the protocol defines on each commit, and the verdicts each may stand on. */
const NO_VERDICT = ["cut-short", "empty", "stuck", "unrepeatable", "error"]
const OUTCOMES: Record<"buggy" | "fix", Record<string, string[]>> = {
  buggy: {
    found: ["broken"],
    other: ["broken"],
    "false-alarm": ["broken"],
    undecided: ["broken"],
    missed: ["explored"],
    "no-verdict": NO_VERDICT,
    "no-world": [],
  },
  fix: {
    clean: ["explored"],
    same: ["broken"],
    other: ["broken"],
    "false-alarm": ["broken"],
    undecided: ["broken"],
    "no-verdict": NO_VERDICT,
    "did-not-run": [],
  },
}

describe("the blind trial's records", () => {
  it("count three tries of each bug, unless a departure names it", () => {
    for (const bug of results.bugs) {
      const tries = counted.filter((t) => t.bug === bug.name).length
      assert.ok(tries === 3 || results.departures.some((d) => d.what.includes(bug.name)), `${bug.name} has ${tries} tries counted`)
    }
  })

  it("say of each try its bug, its run, its state and its outcomes, in the protocol's words", () => {
    const names = results.tries.map(nameOf)
    assert.equal(new Set(names).size, names.length, "a try is recorded twice")
    for (const t of results.tries) {
      assert.ok(
        results.bugs.some((b) => b.name === t.bug),
        `${nameOf(t)}: no such bug`,
      )
      assert.ok(t.run !== "", `${nameOf(t)}: no run`)
      assert.ok(["counted", "spoiled", "void"].includes(t.state), `${nameOf(t)}: ${t.state}`)
      if (t.state !== "counted") assert.ok(t.why, `${nameOf(t)} is ${t.state} and does not say why`)
      for (const side of ["buggy", "fix"] as const) {
        const run = t[side]
        if (run === null) {
          assert.notEqual(t.state, "counted", `${nameOf(t)} is counted and has no ${side} run`)
          continue
        }
        const verdicts = OUTCOMES[side][run.outcome]
        assert.ok(verdicts !== undefined, `${nameOf(t)}, ${side}: ${run.outcome} is no outcome of the protocol`)
        assert.ok(verdicts.length === 0 || verdicts.includes(run.verdict), `${nameOf(t)}, ${side}: ${run.outcome} on ${run.verdict}`)
        if (run.verdict === "broken") assert.ok(run.reading && run.reader, `${nameOf(t)}, ${side}: broken, and read by nobody`)
      }
    }
  })
})

/** What a report prints of a search: its verdict, what it tried, and where it broke. */
const reportsOf = (text: string) => {
  const heads = [...text.matchAll(/^(?:NotSwept: |NotExplored: )?(broken, with|explored:|cut short by) ?(no|\d+)?/gm)]
  return heads.map((head, i) => {
    const said = text.slice(head.index, heads[i + 1]?.index)
    // A sweep that came back clean prints a line for each budget, and any other search one line.
    const tried = [...said.matchAll(/^ {2}(?:tried|at \d+ operations): (\d+) orders?, .*\((\d+) ms\)$/gm)]
    const limits = /^ {2}limits[^:]*: (\d+) forced switch(?:es)?, (\d+) orders, (\d+) ms, .* patience (\d+) ms$/m.exec(said)
    assert.ok(tried.length > 0 && limits !== null, `a report that cannot be read: ${said.slice(0, 200)}`)
    const budgets = /^ {2}budgets: (.*) \(/m.exec(said)?.[1]
    const at = budgets === undefined ? undefined : /broken at (\d+)/.exec(budgets)?.[1]
    return {
      verdict: head[1] === "broken, with" ? "broken" : head[1] === "explored:" ? "explored" : "cut-short",
      switches: head[2] === "no" ? 0 : Number(head[2]),
      budget: at === undefined ? null : Number(at),
      orders: tried.reduce((sum, m) => sum + Number(m[1]), 0),
      ms: tried.reduce((sum, m) => sum + Number(m[2]), 0),
      limits: { switches: Number(limits[1]), orders: Number(limits[2]), ms: Number(limits[3]), patience: Number(limits[4]) },
      budgets: budgets === undefined ? null : largestFirst([...budgets.matchAll(/\d+/g)].map((m) => Number(m[0]))),
    }
  })
}
const largestFirst = (budgets: readonly number[]) => budgets.toSorted((a, b) => b - a)

describe("each figure of a search is in its try's own output", () => {
  for (const t of results.tries) {
    const folder = path.join(FOLDER, "tries", `${t.bug}-${t.try}`)
    for (const side of ["buggy", "fix"] as const) {
      const run = t[side]
      if (run === null || run.outcome === "no-world" || run.outcome === "did-not-run") continue
      it(`${nameOf(t)}, on the ${side} commit`, () => {
        // A runner that prints nothing of a test that passes was run again to print it (`departures`).
        const verbose = path.join(folder, `${side}.verbose.txt`)
        const reports = reportsOf(readFileSync(existsSync(verbose) ? verbose : path.join(folder, `${side}.txt`), "utf8"))
        // The outcome is that of the first search that broke, else of the worst of the rest.
        const first = ["broken", "cut-short", "explored"].flatMap((v) => reports.filter((r) => r.verdict === v))[0]
        assert.ok(first !== undefined, "no report")
        const { verdict, orders, ms, switches, budget } = first
        const at = verdict === "broken" ? { switches, budget } : null
        assert.deepEqual({ verdict, orders, ms, at }, { verdict: run.verdict, orders: run.orders, ms: run.ms, at: run.at })
        const said = (searches: readonly { limits: object; budgets: number[] | null }[]) =>
          searches.map((s) => JSON.stringify([s.limits, s.budgets === null ? null : largestFirst(s.budgets)])).toSorted()
        assert.deepEqual(said(reports), said(t.world?.searches ?? []))
      })
    }
    if (t.world === null) continue
    const { files, lines } = t.world
    it(`${nameOf(t)}, the size of its world`, () => {
      const kept = readdirSync(path.join(folder, "files"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
      const count = kept.reduce((n, f) => n + readFileSync(path.join(f.parentPath, f.name), "utf8").split("\n").length - 1, 0)
      assert.deepEqual({ files: kept.length, lines: count }, { files, lines })
    })
  }
})

/** A figure, or the words for one nobody could read. */
const figure = (value: number | string | null) => (value === null ? "not recorded" : String(value))
const row = (cells: readonly string[]) => `| ${cells.join(" | ")} |`

const ofRun = (run: Run | null) => {
  if (run === null) return figure(null)
  const adapted = run.adapted === true ? ", adapted" : ""
  return `\`${run.outcome}\`${adapted}: ${figure(run.orders)} ${run.orders === 1 ? "order" : "orders"}, ${figure(run.ms)} ms`
}
const foundAt = (run: Run | null) => {
  if (run === null || run.at === null) return "nothing found"
  if ("write" in run.at) return `write ${run.at.write}`
  return `${run.at.switches} forced${run.at.budget === null ? "" : `, budget ${run.at.budget}`}`
}
const limitsOf = (world: Try["world"]) => {
  if (world === null) return figure(null)
  const each = world.searches.map(({ search, limits: l, budgets }) => {
    const swept = budgets === null ? "" : `; ${largestFirst(budgets).join(", ")}`
    return `\`${search}\` ${l.switches} / ${l.orders} / ${l.ms} / ${l.patience}${swept}`
  })
  return [...new Set(each)]
    .map((said) => {
      const times = each.filter((e) => e === said).length
      return times === 1 ? said : `${times} × ${said}`
    })
    .join("<br>")
}
const named = (first: boolean | null) => (first === null ? "could not tell" : first ? "yes" : "no")
const sum = (of: (t: Try) => number | null) => (counted.some((t) => of(t) === null) ? null : counted.reduce((n, t) => n + (of(t) ?? 0), 0))

const having = (is: (t: Try) => boolean) => counted.filter(is).length
const on = (side: "buggy" | "fix", outcome: string) => having((t) => t[side]?.outcome === outcome)
const foundOf = (bug: Bug) => having((t) => t.bug === bug.name && t.buggy?.outcome === "found")
const triesOf = (bug: Bug) => having((t) => t.bug === bug.name)

/** The page's tables, each under its heading, as the records make them. */
const TABLES: Record<string, string[]> = {
  "What was asked, and what came back": [
    ["Tries that found the bug, of those counted", `${on("buggy", "found")} of ${counted.length}`],
    [
      "Tries where the agent named the bug from the code before a search found it",
      `${having((t) => t.namedFirst === true)} yes, ${having((t) => t.namedFirst === false)} no, ${having((t) => t.namedFirst === null)} could not tell`,
    ],
    ["Bugs found by at least one try", `${results.bugs.filter((b) => foundOf(b) > 0).length} of ${results.bugs.length}`],
    ...(["false-alarm", "other", "undecided", "no-verdict"] as const).map((outcome) => [
      { "false-alarm": "False alarms", other: "Other real bugs", undecided: "Undecided", "no-verdict": "No verdict" }[outcome],
      `${on("buggy", outcome)} on the buggy commits, ${on("fix", outcome)} on the fixes`,
    ]),
    ["Missed, or no world", `${on("buggy", "missed") + on("buggy", "no-world")} on the buggy commits`],
    ["Clean on the fix", `${on("fix", "clean")} of ${counted.length}`],
    [
      "The sessions counted, together",
      `${figure(sum((t) => t.minutes)?.toFixed(1) ?? null)} minutes, ${figure(sum((t) => t.usd)?.toFixed(2) ?? null)} USD`,
    ],
  ].map(row),
  "The bugs": results.bugs.map((b) =>
    row([
      b.name,
      b.kind,
      `\`${b.buggy.slice(0, 10)}\``,
      `\`${b.fix.slice(0, 10)}\``,
      b.fixed,
      b.sentence,
      `${foundOf(b)} of ${triesOf(b)}`,
    ]),
  ),
  "Every try counted": counted.map((t) =>
    row([
      nameOf(t),
      `\`${t.run}\``,
      ofRun(t.buggy),
      foundAt(t.buggy),
      named(t.namedFirst),
      ofRun(t.fix),
      limitsOf(t.world),
      figure(t.minutes),
      figure(t.usd?.toFixed(2) ?? null),
      t.world === null ? figure(null) : `${t.world.files} / ${t.world.lines}`,
    ]),
  ),
  "Tries that are not counted": results.tries
    .filter((t) => t.state !== "counted")
    .map((t) => row([nameOf(t), t.state, `\`${t.run}\``, t.why ?? figure(null)])),
}

describe("the page's tables are the records'", () => {
  const page = () => readFileSync(path.join(root, "docs/blind-trial.md"), "utf8")
  for (const [heading, rows] of Object.entries(TABLES)) {
    it(heading, () => {
      const section = page()
        .split(/^## /m)
        .find((s) => s.startsWith(`${heading}\n`))
      assert.ok(section !== undefined, `the page has no section "${heading}"`)
      const table = section.split("\n").filter((line) => line.startsWith("|"))
      assert.match(table[1] ?? "", /^\|(?:-+\|)+$/, "a header, then its rule")
      assert.deepEqual(table.slice(2), rows)
    })
  }
})
