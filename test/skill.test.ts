// The skill for coding agents (skills/tsverify) stays true to the package: it
// is named as its folder is, says when to load it, and every page and every
// option of the command it names is one the package has. Its page on worlds
// says that the entry is experimental in the words of the entry's own page,
// and tells what to do on every verdict a search can give, and on no other.
// Its examples are run by test/docs.test.ts.
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { it } from "node:test"

const root = path.resolve(import.meta.dirname, "..")
const read = (file: string) => readFileSync(path.join(root, file), "utf8")
const PAGES = readdirSync(path.join(root, "skills/tsverify"))
const text = read("skills/tsverify/SKILL.md")
const all = PAGES.map((p) => read(`skills/tsverify/${p}`)).join("\n")
const cli = read("src/cli.ts")

it("is named as its folder, and says when to load it", () => {
  const front = /^---\nname: (\S+)\ndescription: "([^"]+)"\n---\n/.exec(text)
  assert.ok(front !== null, "a frontmatter block of name and description, first")
  assert.equal(front[1], "tsverify")
  assert.match(front[2]!, /Load it before/)
})

it("names only pages the package ships", () => {
  const pages = new Set([...readdirSync(path.join(root, "docs")), ...PAGES])
  const named = [...all.matchAll(/(?:docs\/)?\b([A-Za-z-]+\.md)\b/g)].map((m) => m[1]!)
  assert.ok(named.length > 0)
  for (const p of named) assert.ok(pages.has(p), `${p} is no page of docs/ nor of the skill`)
})

it("links each of its other pages from the one an agent loads", () => {
  for (const p of PAGES.filter((f) => f !== "SKILL.md")) assert.ok(text.includes(`](${p})`), `SKILL.md does not link ${p}`)
})

it("names only options the command takes", () => {
  const named = [...new Set([...all.matchAll(/`[^`\n]*?(--[a-z][a-z-]*)/g)].map((m) => m[1]!))]
  assert.ok(named.includes("--watch") && named.includes("--cache"))
  for (const o of named) assert.ok(cli.includes(`"${o}"`), `${o} is no option of the command`)
})

it("calls the searches experimental in the words of their page", () => {
  /** The first block quoted on a page, its line breaks set aside. */
  const notice = (file: string) => {
    const quoted = /^>.*(?:\n>.*)*/m.exec(read(file))
    assert.ok(quoted !== null, `${file} quotes no notice`)
    return quoted[0].replace(/\n?> ?/g, " ").trim()
  }
  assert.match(notice("docs/lifecycle.md"), /Experimental/)
  assert.equal(notice("skills/tsverify/worlds.md"), notice("docs/lifecycle.md"))
})

it("says what to do on every verdict of a search, and on no other", () => {
  const statuses = new Set([...read("src/lifecycle/verdict.ts").matchAll(/readonly status: "([a-z-]+)"/g)].map((m) => m[1]!))
  assert.ok(statuses.has("explored") && statuses.has("broken"))
  const rows = [...read("skills/tsverify/worlds.md").matchAll(/^\| `([a-z-]+)` \|/gm)].map((m) => m[1]!)
  assert.deepEqual(rows.toSorted(), [...statuses].toSorted())
})
