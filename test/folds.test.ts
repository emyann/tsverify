// Folds (fixtures/folds.ts): a filter's count, a first index and a fold inside another, every law proved; the laws hold
// when the functions run, on empty arrays, one element, repeats and mixed signs; a bug planted in each is caught; and a
// count by one predicate is never proved equal to a count by another.
import assert from "node:assert/strict"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import * as fixture from "../fixtures/folds.ts"
import { loadProject } from "../src/project.ts"
import type { Ctx } from "../src/value.ts"
import { openZ3, verify } from "../src/verify.ts"
import { checkFixture } from "./fixture-plants.ts"

const numbers = [[], [0n], [3n], [-2n], [1n, 0n, -1n, 1n], [5n, 5n, -5n, 0n, 2n]].map((xs) => [xs])
const strings = [[], ["a"], ["a", "b", "a"], ["a", "a"], ["b", "a", "c", "a", "b"]].map((xs) => [xs])
const settings = [
  { name: "x", group: "g", changed: false },
  { name: "y", group: null, changed: true },
  { name: "z", group: "g", changed: false },
  { name: "w", group: "h", changed: true },
]

checkFixture(
  "folds.ts",
  fixture,
  {
    countedByFlatMap: numbers,
    countedByFilter: numbers,
    countedByLoop: numbers,
    firsts: strings,
    firstAt: [
      [[], "a"],
      [["a"], "a"],
      [["b", "a", "a"], "a"],
      [["b", "c"], "a"],
    ],
    firstsByIndex: strings,
    headings: [
      [[], "all"],
      [[], "changed"],
      [settings, "all"],
      [settings, "changed"],
      [settings.slice(0, 1), "changed"],
    ],
  },
  [
    { id: "F1", what: "zero counted", change: ["x > 0n ? [x]", "x >= 0n ? [x]"], contract: "countedByFlatMap" },
    { id: "F2", what: "zero kept", change: ["xs.filter((y) => y > 0n)", "xs.filter((y) => y >= 0n)"], contract: "countedByFilter" },
    { id: "F3", what: "zero counted in the loop", change: ["if (x > 0n) n += 1", "if (x >= 0n) n += 1"], contract: "countedByLoop" },
    { id: "F4", what: "the element itself counted as before it", change: ["j >= i || y !== x", "j > i || y !== x"], contract: "firsts" },
    { id: "F5", what: "the first other one found", change: ["(x) => x === s", "(x) => x !== s"], contract: "firstAt" },
    { id: "F6", what: "the later ones kept", change: ["=== i ?", "!== i ?"], contract: "firstsByIndex" },
    { id: "F7", what: "an empty heading kept", change: ["names.length > 0 ?", "names.length >= 0 ?"], contract: "headings" },
  ],
)

describe("folds.ts: a count is shared only by the same predicate", () => {
  let z3: Ctx
  let close: () => Promise<void>
  before(async () => {
    ;({ z3, close } = await openZ3())
  })
  after(() => close())
  it("a count by `x > 0n` said equal to one by `x >= 0n` is refuted, never proved", async () => {
    const root = path.resolve(import.meta.dirname, "..")
    const file = path.join(root, "fixtures", "folds.ts")
    const v = await verify(z3, loadProject([file], path.join(root, "tsconfig.json")), file, "countedByAnother")
    assert.equal(v.unsupported, undefined)
    assert.deepEqual(
      v.laws.map((l) => [l.name, l.status]),
      [["counted", "counterexample"]],
    )
  })
})
