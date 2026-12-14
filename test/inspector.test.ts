// Nemia's template inspector (fixtures/inspector.ts): every one of its 13 laws proved at the default work, as 0.9.2 proved them.
// 0.10.0 left eight bounded, by two commits of its first-index work: 5d93085 read a `.flatMap` of none or one each as a filter,
// inside a callback too, and 67274b3 read a guarded `.every` as a first index, in a spec too, and keyed a search inside a
// quantifier by the values it reads. src/lower/arrays.ts says, beside each, how it is read now: `arrayMethod`'s `flatMap`
// and `every` cases, `firstIndex`, `placed`, and the reading of an array joined of parts. `everyStepOnce` proves by the
// last. A bug planted in each function is refuted, so the proofs are not vacuous.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import { diagnostics, loadProject } from "../src/project.ts"
import type { Ctx } from "../src/value.ts"
import { openZ3, type Verification, verify } from "../src/verify.ts"

const root = path.resolve(import.meta.dirname, "..")
const file = path.join(root, "fixtures/inspector.ts")
const tsconfig = path.join(root, "tsconfig.json")
const project = loadProject([file], tsconfig)

let z3: Ctx
let close: () => Promise<void>
before(async () => {
  ;({ z3, close } = await openZ3())
})
after(() => close())

const statuses = (v: Verification) => v.laws.map((l) => [l.name, l.status])

const LAWS = {
  settingsShown: [
    "totalIsEveryDeclared",
    "eachUnderItsGroup",
    "eachHeadingOnce",
    "groupsInFirstNamedOrder",
    "ungroupedLast",
    "namesInTemplateOrder",
    "flatWithoutGroups",
  ],
  hiresOf: ["everyStepOnce", "noOtherStep", "theFactoryDoesIt", "theTemplatesHireKept", "yoursExactlyWhereItDiffers", "templateOrderFirst"],
} as const

/** The fixture with `find` replaced by `replace`, `find` occurring once. */
const planted = (find: string, replace: string) => {
  const original = readFileSync(file, "utf8")
  assert.equal(original.split(find).length - 1, 1, "the text to change must occur once")
  return loadProject([file], tsconfig, new Map([[file, original.replace(find, replace)]]))
}

describe("Nemia's template inspector", () => {
  it("type-checks", () => {
    assert.deepEqual(diagnostics(project, file), [])
  })

  for (const [name, laws] of Object.entries(LAWS))
    it(`${name}: every law proved at the default work`, async () => {
      const v = await verify(z3, project, file, name, { cover: false })
      assert.equal(v.unsupported, undefined)
      assert.deepEqual(
        statuses(v),
        laws.map((l) => [l, "proved"]),
      )
    })

  it("hiresOf, the template's agent done before the factory's: theFactoryDoesIt refuted", async () => {
    const v = await verify(z3, planted("own ?? h.agent", "theirs ?? h.agent"), file, "hiresOf", {
      cover: false,
      only: ["theFactoryDoesIt"],
    })
    assert.deepEqual(statuses(v), [["theFactoryDoesIt", "counterexample"]])
  })

  it("settingsShown, each group headed where the template last names it: groupsInFirstNamedOrder refuted", async () => {
    const v = await verify(z3, planted("j >= i || t.group !== s.group", "j <= i || t.group !== s.group"), file, "settingsShown", {
      cover: false,
      only: ["groupsInFirstNamedOrder"],
    })
    assert.deepEqual(statuses(v), [["groupsInFirstNamedOrder", "counterexample"]])
  })
})
