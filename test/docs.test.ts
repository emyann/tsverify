// Every example of the documentation, run: the README's, each page's of docs/,
// and each page's of the skill (skills/tsverify). Each page's files are written, in
// the order the page gives them, into a project of the page's own; each command
// the page shows is run there at that point, and what it prints and its exit
// code are compared with the page's. A page marks its blocks with comments the
// reader does not see:
//   <!-- file: src/charge.ts -->    the next block is that file's whole text (a later one replaces it)
//   <!-- run -->                    the next block is `$ npx tsverify ...` and what it prints, exit 0
//   <!-- run, exits 1 -->           the same, exit 1
//   <!-- shows -->                  the next block is `$ node <file>` and lines it prints one after the other, exit 0
//   <!-- shows, exits 1 -->         the same, exit 1
// A test runner prints lines of its own around a report, and indents it, so a
// `shows` block is looked for among what is printed, indentation set aside.
// Timings are not compared. Once every block is applied, the project must
// type-check. The project sits under `.docs/` in this package (a dot folder no
// command scans) and holds no package.json, so it imports `@emyann/tsverify` through
// this package's own condition, and `effect` and `lodash-es` from its
// node_modules, as an installed project would.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"

const root = path.resolve(import.meta.dirname, "..")
const PAGES = [
  "README.md",
  ...["docs", "skills/tsverify"].flatMap((folder) =>
    readdirSync(path.join(root, folder))
      .filter((f) => f.endsWith(".md"))
      .map((f) => `${folder}/${f}`),
  ),
]

/** A page's tsconfig, when it gives none: the one the README tells a project to have. */
const TSCONFIG: { readonly compilerOptions: Readonly<Record<string, unknown>> } = {
  compilerOptions: {
    target: "es2023",
    module: "nodenext",
    moduleResolution: "nodenext",
    strict: true,
    noEmit: true,
    allowImportingTsExtensions: true,
    skipLibCheck: true,
    types: [],
  },
}

type Step =
  | { readonly kind: "file"; readonly path: string; readonly text: string }
  | {
      readonly kind: "run" | "shows"
      readonly args: ReadonlyArray<string>
      readonly out: string
      readonly exits: number
      readonly line: number
    }

/** What each kind of command block opens with. */
const COMMAND = { run: "npx tsverify", shows: "node" }

const MARKED = /<!-- (?:file: (\S+)|(run|shows)(?:, exits (\d))?) -->\n```[^\n]*\n([\s\S]*?)\n```/g
const stepsOf = (page: string): Array<Step> =>
  [...readFileSync(path.join(root, page), "utf8").matchAll(MARKED)].map((m) => {
    const [, file, kind, exits, body] = m as unknown as [string, string | undefined, "run" | "shows", string | undefined, string]
    if (file !== undefined) return { kind: "file", path: file, text: `${body}\n` }
    const line = readFileSync(path.join(root, page), "utf8").slice(0, m.index).split("\n").length + 1
    const [command, ...out] = body.split("\n")
    const args = new RegExp(`^\\$ ${COMMAND[kind]}(?: (.*))?$`).exec(command ?? "")
    assert.ok(args !== null, `${page}:${line}: a ${kind} block starts with \`$ ${COMMAND[kind]} ...\`, not ${JSON.stringify(command)}`)
    return { kind, args: args[1]?.split(" ") ?? [], out: out.join("\n"), exits: Number(exits ?? 0), line }
  })

/** What a run prints, its timings (a law's, a contract's, the run's) and the spaces ending a line set aside. */
const normal = (s: string) =>
  s
    .replace(/(\(|, )\d+ ms\)/g, "$1N ms)")
    .replace(/ · \d+\.\d s$/gm, " · N s")
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .trim()

/** The same with its indentation set aside, each end marked, so a block is found among whole lines alone. */
const flat = (s: string) => `\n${normal(s).replace(/^ +/gm, "")}\n`

// Without this run's `NODE_OPTIONS`, and without `FORCE_COLOR`: a page shows the report as plain text. And without what tells a
// test file that a runner started it, which would have it print events for that runner.
const { NODE_OPTIONS: _, FORCE_COLOR: __, NODE_TEST_CONTEXT: ___, ...env } = process.env
const ran = (args: ReadonlyArray<string>, cwd: string): Promise<{ code: number | null; out: string; err: string }> =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, env })
    let out = ""
    let err = ""
    child.stdout.on("data", (d) => (out += d))
    child.stderr.on("data", (d) => (err += d))
    child.on("error", reject)
    child.on("close", (code) => resolve({ code, out, err }))
  })

const write = (dir: string, file: string, text: string) => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
  // The page's own tsconfig, with this package's condition: the stand-in for having installed it.
  const body = file === "tsconfig.json" ? JSON.stringify(withCondition(JSON.parse(text) as typeof TSCONFIG), null, 2) : text
  writeFileSync(path.join(dir, file), body)
}
/** The tsconfig of a page that gives none: with Node's types where a file of it imports a module of Node's, as a test does. */
const tsconfigOf = (steps: ReadonlyArray<Step>) =>
  steps.some((s) => s.kind === "file" && /from "node:/.test(s.text))
    ? { compilerOptions: { ...TSCONFIG.compilerOptions, types: ["node"] } }
    : TSCONFIG
const withCondition = (c: typeof TSCONFIG) => ({ ...c, compilerOptions: { ...c.compilerOptions, customConditions: ["tsverify-source"] } })

describe("the documentation's examples", { concurrency: true }, () => {
  for (const page of PAGES) {
    const steps = stepsOf(page)
    if (steps.length === 0) continue
    it(`${page}: ${steps.filter((s) => s.kind !== "file").length} runs over ${new Set(steps.flatMap((s) => (s.kind === "file" ? [s.path] : []))).size} files`, async () => {
      mkdirSync(path.join(root, ".docs"), { recursive: true })
      const dir = mkdtempSync(path.join(root, ".docs", `${path.basename(page, ".md")}-`))
      try {
        write(dir, "tsconfig.json", JSON.stringify(tsconfigOf(steps)))
        for (const step of steps) {
          if (step.kind === "file") {
            write(dir, step.path, step.text)
            continue
          }
          const program = step.kind === "run" ? [path.join(root, "src/cli.ts")] : []
          const r = await ran(["--conditions=tsverify-source", ...program, ...step.args], dir)
          const command = [COMMAND[step.kind], ...step.args].join(" ")
          if (step.kind === "run")
            assert.equal(normal(r.out), normal(step.out), `${page}:${step.line}: \`${command}\` printed otherwise\n${r.err}`)
          else
            assert.ok(
              flat(r.out).includes(flat(step.out)),
              `${page}:${step.line}: \`${command}\` does not show these lines, but\n${r.out}${r.err}`,
            )
          assert.equal(r.code, step.exits, `${page}:${step.line}: \`${command}\` exited ${r.code}\n${r.err}`)
        }
        const tsc = await ran([path.join(root, "node_modules/typescript/bin/tsc"), "-p", "."], dir)
        assert.equal(tsc.code, 0, `${page}: its files do not type-check\n${tsc.out}${tsc.err}`)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  }
})
