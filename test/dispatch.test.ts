// A dispatcher of proved functions (fixtures/dispatch.ts), the shape of Nemia's `wiringRefusal`: each of the four parts proves
// by its own spec, and the dispatcher's two laws over every verb are settled at a tenth of the default work, none of their
// questions left unanswered. Before, the parts' laws were assumed at every input of the dispatcher, whatever verb it held,
// and one question of `aBadNameIsInvalid` ran out of work.
//
// What remains, known: the two laws still end `counterexample`, and the counterexample is not real. A law of the dispatcher
// asks `workflowNameRefusal(changeNamed(change))` and a part's law `workflowNameRefusal(change.workflow)`: two calls of a pure
// declared function at the same value, written as two different terms, are given two unrelated results (a result is shared
// only by arguments of the same term, `assumedCall` in src/lower/calls.ts). The counterexample shows it: it names
// `workflowNameRefusal` giving two results. Run, the code keeps both laws at it. Making the two calls agree is a follow-up's.
import assert from "node:assert/strict"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import * as fixture from "../fixtures/dispatch.ts"
import { holds } from "../src/contract.ts"
import { diagnostics, loadProject } from "../src/project.ts"
import type { Ctx } from "../src/value.ts"
import { openZ3, verify } from "../src/verify.ts"

const root = path.resolve(import.meta.dirname, "..")
const file = path.join(root, "fixtures/dispatch.ts")
const project = loadProject([file], path.join(root, "tsconfig.json"))

let z3: Ctx
let close: () => Promise<void>
before(async () => {
  ;({ z3, close } = await openZ3())
})
after(() => close())

const LAWS = ["takesWhatItCan", "aBadNameIsInvalid"] as const

describe("a dispatcher of proved functions", () => {
  it("type-checks", () => {
    assert.deepEqual(diagnostics(project, file), [])
  })

  for (const [name, count] of [
    ["workflowChangeRefusal", 12],
    ["triggerRefusal", 6],
    ["hireChangeRefusal", 2],
    ["fireRefusal", 2],
  ] as const)
    it(`its part ${name} proves every law of its own`, async () => {
      const v = await verify(z3, project, file, name)
      assert.equal(v.laws.length, count)
      assert.deepEqual(
        v.laws.filter((l) => l.status !== "proved").map((l) => [l.name, l.status]),
        [],
      )
    })

  it("its laws over every verb are settled at a tenth of the work, every question answered", async () => {
    const v = await verify(z3, project, file, "wiringRefusal", { work: 1_500_000, cover: false, only: LAWS })
    assert.deepEqual(
      v.laws.map((l) => l.name),
      [...LAWS],
    )
    for (const l of v.laws) {
      assert.deepEqual(l.unanswered ?? [], [], `${l.name}: a question left unanswered`)
      assert.ok(
        (l.asked ?? []).every((a) => a.end === "answered"),
        `${l.name}: ${JSON.stringify(l.asked)}`,
      )
    }
  })

  it("its laws end in a counterexample the code does not meet: two calls of a declared function at one value disagree", async () => {
    const v = await verify(z3, project, file, "wiringRefusal", { work: 1_500_000, cover: false, only: LAWS })
    for (const l of v.laws) {
      assert.equal(l.status, "counterexample", l.name)
      assert.ok((l.abstract ?? []).includes("workflowNameRefusal"), `${l.name} leans on workflowNameRefusal`)
      const [factory, change] = l.args as [fixture.Factory, fixture.WiringChange]
      const law = holds(fixture.wiringRefusalSpec.ensures[l.name as (typeof LAWS)[number]]!)
      assert.equal(law({ input: [factory, change], output: fixture.wiringRefusal(factory, change) } as never), true, `${l.name}, run`)
    }
  })
})
