// The entry `@emyann/tsverify/lifecycle/effect`: small Effect programs, run in
// the orders their actors' steps can take, at several operation budgets. A
// broken and a fixed program for each of three order bugs a real project had:
// its teardown, its duty and its gate (docs/experiment-2026-12-26-lifecycle).
import assert from "node:assert/strict"
import { describe, it, mock } from "node:test"
import { type EffectLimits, type EffectSetup, exploreEffects, NotSwept } from "@emyann/tsverify/lifecycle/effect"
import { NotExplored, type Trace, type Verdict } from "@emyann/tsverify/lifecycle"
import { Context, Deferred, Effect, Exit, Fiber, Layer, Ref, Stream } from "effect"

const quietly = async <A>(run: () => Promise<A>): Promise<{ answer: A; printed: ReadonlyArray<string> }> => {
  const log = mock.method(console, "log", () => {})
  try {
    const answer = await run()
    return { answer, printed: log.mock.calls.map((c) => c.arguments.join(" ")) }
  } finally {
    log.mock.restore()
  }
}
const explored = async (setup: EffectSetup, limits?: EffectLimits) => {
  const { answer } = await quietly(() => exploreEffects(setup, limits))
  assert.ok(answer.budgets.length > 0)
  return answer
}
/** What a sweep that did not pass found, of the kind expected. */
const refused = async <K extends NotExplored["verdict"]["status"]>(kind: K, setup: EffectSetup, limits?: EffectLimits) => {
  const e = await quietly(() => exploreEffects(setup, limits)).then(
    () => assert.fail(`explored, where ${kind} was expected`),
    (error: unknown) => error,
  )
  if (!(e instanceof NotSwept)) throw e
  assert.ok(e instanceof NotExplored)
  assert.equal(e.verdict.status, kind, e.message)
  return { ops: e.ops, before: e.before, untried: e.left, message: e.message, ...(e.verdict as Extract<Verdict, { status: K }>) }
}
const told = (trace: Trace) =>
  trace.map((s) => `${s.actor} < ${s.at}${s.from === null ? "" : ` ${s.from}`} > ${s.calls.join(" ")}${s.forced ? " !" : ""}`)

/** Synchronous work of several operations for each of `n`, with no call of a service in it. */
const busy = (n: number) => Effect.forEach(Array.from({ length: n }), () => Effect.void, { discard: true })
/** Where production waits: a promise. */
const waits = Effect.promise(async () => {})

/** The teardown: a sweep judges a run ended, measures its worktree, then marks it pruned, while a retry of the run is written. */
const teardown =
  (mark: "blind" | "unmoved"): EffectSetup =>
  ({ through, budgeted }) => {
    const run = { stamp: 0, ended: true, pruned: false }
    const runs = through("runs", {
      read: Effect.sync(() => ({ ...run })),
      prune: Effect.sync(() => void (run.pruned = true)),
      pruneIf: (stamp: number) => Effect.sync(() => void (run.pruned ||= run.stamp === stamp)),
      retry: Effect.sync(() => void Object.assign(run, { stamp: run.stamp + 1, ended: false, pruned: false })),
    })
    const place = through("place", { measure: waits })
    const sweep = Effect.gen(function* () {
      const { ended, stamp } = yield* runs.read
      if (!ended) return
      yield* place.measure
      yield* mark === "blind" ? runs.prune : runs.pruneIf(stamp)
    })
    return {
      actors: { sweep: () => Effect.runPromise(budgeted(sweep)), retry: () => Effect.runPromise(budgeted(runs.retry)) },
      invariant: () => (run.pruned && !run.ended ? "the retry was accepted over a run marked pruned" : null),
    }
  }

/** The duty: an answer is checked against the asking that stands, then written, while a pass asks again. Nothing in it waits. */
const duty =
  (judged: "before" | "where written"): EffectSetup =>
  ({ through, budgeted }) => {
    let asking = 1
    let done = false
    const door = through("door", {
      asking: Effect.sync(() => asking),
      settle: Effect.sync(() => void (done = true)),
      settleIf: (at: number) => Effect.sync(() => asking === at && (done = true)),
      again: Effect.sync(() => {
        if (!done) asking++
      }),
    })
    const answer = Effect.gen(function* () {
      if ((yield* door.asking) !== 1) return
      yield* busy(300)
      yield* judged === "before" ? door.settle : door.settleIf(1)
    })
    return {
      actors: { answer: () => Effect.runPromise(budgeted(answer)), pass: () => Effect.runPromise(budgeted(door.again)) },
      invariant: () => (done && asking === 2 ? "asking 2 stands done and was never answered" : null),
    }
  }

/** The gate: a retry of `publish` is taken though `land`, which comes after it, is over. */
const gate =
  (late: "taken" | "refused"): EffectSetup =>
  ({ through, budgeted }) => {
    let landed = false
    let over = false
    const steps = through("steps", {
      landed: Effect.andThen(
        waits,
        Effect.sync(() => landed),
      ),
      land: Effect.sync(() => void (landed = true)),
      retry: Effect.sync(() => void (over = landed)),
    })
    const daemon = Effect.andThen(steps.landed, steps.land)
    const retry = Effect.gen(function* () {
      if ((yield* steps.landed) && late === "refused") return
      yield* steps.retry
    })
    return {
      actors: { daemon: () => Effect.runPromise(budgeted(daemon)), retry: () => Effect.runPromise(budgeted(retry)) },
      invariant: () => (over ? "publish was retried after land was over" : null),
    }
  }

const store = () => {
  let n = 0
  return {
    get: Effect.sync(() => n),
    set: (to: number) => Effect.sync(() => void (n = to)),
    add: Effect.sync(() => ++n),
    slow: Effect.promise(async () => n),
    later: async () => n,
  }
}
/** Two actors that each run `program` over one store, both of which have to end well. */
const both =
  (program: (s: ReturnType<typeof store>) => Effect.Effect<unknown, unknown>, invariant: () => string | null = () => null): EffectSetup =>
  ({ through, budgeted }) => {
    const run = () => Effect.runPromise(budgeted(program(through("s", store()))))
    return {
      actors: { a: run, b: run },
      invariant: (ended) => {
        for (const name of ["a", "b"]) if (!ended(name).ok) return `${name} failed: ${String(ended(name).error)}`
        return invariant()
      },
    }
  }

describe("a sweep of the orders of Effect programs", () => {
  it("finds a mark written over a retry at a wait, and none once it is written over an unmoved run alone", async () => {
    const v = await refused("broken", teardown("blind"), { budgets: [2048] })
    assert.equal(v.switches, 1)
    assert.equal(v.ops, 2048)
    assert.deepEqual(told(v.trace), [
      "sweep < start > runs.read place.measure",
      "retry < start > runs.retry !",
      "sweep < answer place.measure > runs.prune",
    ])
    await explored(teardown("unmoved"))
  })

  it("finds a stale check at Effect's automatic yield alone, and none once it is judged where it is written", async () => {
    // Nothing gives way at Effect's own budget, so the bug is out of reach there: the sweep of smaller ones is what finds it.
    const none = await refused("empty", duty("before"), { budgets: [2048] })
    assert.match(none.why, /door\.asking/)
    const v = await refused("broken", duty("before"))
    assert.equal(v.switches, 1)
    // The last place `answer` gave way at, in its work between the check and the write.
    assert.deepEqual(told(v.trace), [
      "answer < start > door.asking",
      "pass < start > door.again !",
      "answer < yield door.asking > door.settle",
    ])
    assert.ok(v.message.includes("goes on from a yield after door.asking, calls door.settle"), v.message)
    await explored(duty("where written"))
  })

  it("finds a late retry in an order of whole programs, and at one forced switch in its fix too", async () => {
    assert.equal((await refused("broken", gate("taken"))).switches, 0)
    await explored(gate("refused"), { switches: 0 })
    assert.equal((await refused("broken", gate("refused"))).switches, 1)
  })

  it("keeps the calls of one synchronous stretch in one step", async () => {
    const v = await refused(
      "broken",
      both(
        (s) =>
          Effect.gen(function* () {
            yield* s.get
            yield* s.set(1)
            yield* s.slow
            yield* s.get
            yield* s.add
          }),
        () => "seen",
      ),
      { budgets: [2048], switches: 0 },
    )
    assert.deepEqual(told(v.trace).slice(0, 2), ["a < start > s.get s.set s.slow", "a < answer s.slow > s.get s.add"])
  })

  it("holds a call that waited at its answer, before the synchronous code after it", async () => {
    let n = 0
    const v = await refused(
      "broken",
      ({ through, budgeted }) => {
        n = 0
        const s = through("s", { read: Effect.promise(async () => n) })
        const add = () => Effect.runPromise(budgeted(Effect.map(s.read, (was) => void (n = was + 1))))
        return { actors: { a: add, b: add }, invariant: () => (n === 2 ? null : "an addition was lost") }
      },
      { budgets: [2048] },
    )
    assert.equal(v.switches, 1)
  })

  const reads: Readonly<Record<string, (n: () => number) => unknown>> = {
    "answers an effect": (n) => Effect.sync(n),
    "answers an effect already over": (n) => Effect.succeed(n()),
    "answers a value": (n) => n(),
    throws: (n) => {
      throw new Error(String(n()))
    },
  }
  for (const [name, read] of Object.entries(reads))
    it(`keeps a method that ${name} in one step with the Effect call after it`, async () => {
      await explored(
        ({ through, budgeted }) => {
          let n = 0
          const s = through("s", { wait: waits, read: () => read(() => n), write: (to: number) => Effect.sync(() => void (n = to)) })
          const reading = Effect.suspend(() => {
            try {
              const was = s.read()
              return Effect.isEffect(was) ? (was as Effect.Effect<unknown>) : Effect.succeed(was)
            } catch (thrown) {
              return Effect.succeed((thrown as Error).message)
            }
          })
          // Once it goes on from its yield, nothing else can run between the read and the write.
          const add = Effect.gen(function* () {
            yield* s.wait
            yield* Effect.yieldNow
            yield* s.write(1 + Number(yield* reading))
          })
          const run = () => Effect.runPromise(budgeted(add))
          return { actors: { a: run, b: run }, invariant: () => (n === 2 ? null : "an addition was lost") }
        },
        { budgets: [2048] },
      )
    })

  /** Two additions, each a read and a write with `between` run from the one to the other, inside one wrapped call. */
  const adding =
    (between: (clock: typeof clocks, read: Effect.Effect<number>) => Effect.Effect<unknown>, from: "before" | "inside"): EffectSetup =>
    ({ through, budgeted }) => {
      let n = 0
      const s = through("s", { read: Effect.sync(() => n), write: (to: number) => Effect.sync(() => void (n = to)) })
      const outer = through("outer", { audit: between(through("clock", clocks), s.read) })
      const add = Effect.gen(function* () {
        const before = yield* s.read
        const inside = yield* outer.audit
        yield* s.write(1 + (from === "before" ? before : Number(inside)))
      })
      const run = () => Effect.runPromise(budgeted(add))
      return { actors: { a: run, b: run }, invariant: () => (n === 2 ? null : "an addition was lost") }
    }
  const clocks = {
    "a value": (): unknown => 1,
    "an effect already over": (): unknown => Effect.succeed(1),
    "an effect": (): unknown => Effect.sync(() => 1),
    "a promise": (): unknown => Promise.resolve(1),
    "a thrown error": (): unknown => {
      throw new Error("no clock")
    },
  }
  for (const kind of Object.keys(clocks) as Array<keyof typeof clocks>)
    it(`holds a call that waited though it then calls a method that answers ${kind}`, async () => {
      const asks = (clock: typeof clocks) =>
        Effect.suspend(() => {
          try {
            const now = clock[kind]()
            if (Effect.isEffect(now)) return now as Effect.Effect<unknown>
            return now instanceof Promise ? Effect.promise(() => now) : Effect.void
          } catch {
            return Effect.void
          }
        })
      await refused(
        "broken",
        adding((clock) => Effect.andThen(waits, asks(clock)), "before"),
        { budgets: [2048] },
      )
    })

  it("holds a call that waited once, where it last gave way, and not again at its answer", async () => {
    // The read is made after the last wait, so no other actor can step in between it and the write.
    const between = (clock: typeof clocks, read: Effect.Effect<number>) =>
      Effect.gen(function* () {
        yield* waits
        clock["a value"]()
        yield* Effect.yieldNow
        return yield* read
      })
    await explored(adding(between, "inside"), { budgets: [2048] })
  })

  it("sees the automatic yield wherever it falls between two calls", async () => {
    // A little more work between the two calls each time, so that the first yield falls on each operation in turn, the adapter's own
    // among them. `gaveWay` is the truth: whether any other code of the process could run between the check and the write.
    const verdicts = new Set<string>()
    for (let n = 0; n < 40; n++) {
      let gaveWay = false
      const setup: EffectSetup = ({ through, budgeted }) => {
        let asking = 1
        let done = false
        let ended = false
        const door = through("door", {
          asking: Effect.sync(() => {
            queueMicrotask(() => (ended = true))
            return asking
          }),
          settle: Effect.sync(() => {
            gaveWay ||= ended
            done = true
          }),
          again: Effect.sync(() => void (done || asking++)),
        })
        const work = Array.from({ length: n }).reduce<Effect.Effect<void>>((all) => Effect.andThen(all, Effect.void), Effect.void)
        const answer = Effect.flatMap(door.asking, (at) => (at === 1 ? Effect.andThen(work, door.settle) : Effect.void))
        return {
          actors: { answer: () => Effect.runPromise(budgeted(answer)), pass: () => Effect.runPromise(budgeted(door.again)) },
          invariant: () => (done && asking === 2 ? "asking 2 was never answered" : null),
        }
      }
      const verdict = await quietly(() => exploreEffects(setup, { budgets: [64] })).then(
        () => "explored",
        (e: unknown) => {
          if (!(e instanceof NotSwept)) throw e
          return e.verdict.status
        },
      )
      assert.equal(verdict === "broken", gaveWay, `${n} operations of work: ${verdict}`)
      verdicts.add(verdict)
    }
    assert.ok(verdicts.has("broken") && verdicts.size > 1)
  })

  it("passes where an actor could step in at one budget at least, and says at which it could not", async () => {
    const world = both((s) => Effect.andThen(Effect.andThen(s.get, busy(10)), s.add))
    const { answer, printed } = await quietly(() => exploreEffects(world, { budgets: [256, 4] }))
    assert.equal(answer.status, "explored")
    assert.deepEqual(
      answer.budgets.map(({ ops, empty }) => [ops, empty !== undefined]),
      [
        [256, true],
        [4, false],
      ],
    )
    assert.equal(printed.length, 1)
    assert.match(printed[0] ?? "", /could step in at 256/)
  })

  it("stops at the first budget that is not clean, and names it, those before it and those left", async () => {
    const v = await refused("broken", duty("before"), { budgets: [2048, 256, 16, 4] })
    assert.equal(v.ops, 256)
    assert.deepEqual(
      v.before.map((b) => b.ops),
      [2048],
    )
    assert.deepEqual(v.untried, [16, 4])
    const cut = await refused("cut-short", duty("where written"), { budgets: [64, 16], orders: 2 })
    assert.equal(cut.ops, 64)
    assert.deepEqual(cut.untried, [16])
    for (const said of [/budgets:.* 256\b/, /budgets:.* 2048\b/, /budgets:.* 16, 4\b/]) assert.match(v.message, said)
    assert.match(cut.message, /budgets:.* 16\b/)
  })

  it("prints one report with every budget and its orders, and never the word of a proof", async () => {
    const { answer, printed } = await quietly(() => exploreEffects(duty("where written")))
    assert.deepEqual(
      answer.budgets.map((b) => b.ops),
      [256, 64, 16, 4],
    )
    assert.equal(printed.length, 1)
    const report = printed[0] ?? ""
    assert.match(report, /^explored/)
    assert.doesNotMatch(report, /proved/)
    for (const { ops, tried } of answer.budgets) {
      assert.match(report, new RegExp(`budgets:.*\\b${ops}\\b`))
      const ran = tried.orders.reduce((a, b) => a + b, 0)
      assert.match(report, new RegExp(`at ${ops} operations: ${ran} orders`))
    }
  })

  it("refuses by their names an actor's call from a program `budgeted` was not given", async () => {
    for (const call of ["slow", "later"] as const)
      await assert.rejects(
        exploreEffects(({ through }) => {
          const s = through("s", store())
          const run = () => Effect.runPromise(call === "slow" ? s.slow : Effect.promise(s.later))
          return { actors: { forgetful: run }, invariant: () => null }
        }),
        (e: unknown) => {
          assert.ok(e instanceof Error && !(e instanceof NotExplored))
          assert.match(e.message, new RegExp(`forgetful.*s\\.${call}.*budgeted`))
          return true
        },
      )
  })

  it("refuses budgets that are none", async () => {
    for (const budgets of [[], [3], [4.5], [Infinity], [256, NaN]])
      await assert.rejects(exploreEffects(duty("where written"), { budgets }), RangeError)
  })

  const fibers: Readonly<Record<string, (s: ReturnType<typeof store>) => Effect.Effect<unknown, unknown>>> = {
    "two calls at once": (s) => Effect.all([s.slow, s.slow, s.add], { concurrency: "unbounded" }),
    "a fiber that works on while another is held": (s) =>
      Effect.all([s.slow, Effect.andThen(busy(40), s.add), Effect.andThen(busy(90), s.get)], { concurrency: "unbounded" }),
    "a forked fiber": (s) =>
      Effect.gen(function* () {
        const forked = yield* Effect.forkChild(Effect.andThen(s.slow, s.set(1)))
        yield* s.get
        yield* Fiber.join(forked)
      }),
    "an interrupted call": (s) => Effect.andThen(Effect.race(s.slow, Effect.repeat(Effect.yieldNow, { times: 1 })), s.add),
    "a promise's own code": (s) =>
      Effect.andThen(
        s.slow,
        Effect.promise(async () => {
          await Promise.resolve()
          return s.later()
        }),
      ),
  }
  for (const [name, program] of Object.entries(fibers))
    it(`drives ${name} to its end, every call its actor's`, async () => {
      const { budgets } = await explored(both(program), { budgets: [2048, 16, 4] })
      for (const { tried } of budgets) {
        assert.equal(tried.outside, 0)
        assert.deepEqual(tried.waited, {})
      }
    })

  it("holds the calls made inside another, and takes no one to wait for it", async () => {
    const { budgets } = await explored(
      ({ through, budgeted }) => {
        const s = through("s", store())
        const outer = through("outer", { effect: Effect.andThen(s.slow, s.add), promise: Effect.promise(() => s.later()) })
        const run = () => Effect.runPromise(budgeted(Effect.andThen(outer.effect, outer.promise)))
        return { actors: { a: run, b: run }, invariant: (ended) => (ended("a").ok && ended("b").ok ? null : "one failed") }
      },
      { budgets: [2048, 4] },
    )
    for (const { tried } of budgets) assert.deepEqual(tried.waited, {})
  })

  it("names an actor taken to wait on a wrapped call", async () => {
    const { budgets } = await explored(
      ({ through, budgeted }) => {
        const opened = Deferred.makeUnsafe<void>()
        const door = through("door", {
          passed: Effect.as(Deferred.await(opened), true),
          look: waits,
          open: Effect.asVoid(Deferred.succeed(opened, undefined)),
        })
        return {
          actors: {
            guest: () => Effect.runPromise(budgeted(door.passed)),
            host: () => Effect.runPromise(budgeted(Effect.andThen(door.look, door.open))),
          },
          invariant: (ended) => (ended("guest").value === true ? null : "the guest is outside"),
        }
      },
      { budgets: [2048], patience: 20 },
    )
    assert.deepEqual(budgets[0]?.tried.waited["guest"]?.on, ["door.passed"])
  })

  it("wraps effects, methods and promises, a layer's service too, and hands on what is no effect as it is", async () => {
    class Ledger extends Context.Service<Ledger, ReturnType<typeof store>>()("Ledger") {}
    const failure = { _tag: "Refused" }
    await explored(
      ({ through, budgeted }) => {
        const [ref, stream, exit] = [Ref.makeUnsafe(1), Stream.make(1, 2), Exit.succeed(3)]
        const real = { ref, stream, exit, Ledger, fail: Effect.suspend(() => Effect.fail(failure)), streamed: () => stream }
        const s = through("s", real)
        assert.equal(s.ref, ref)
        assert.equal(s.stream, stream)
        assert.equal(s.exit, exit)
        assert.equal(s.Ledger, Ledger)
        assert.equal(s.streamed(), stream)
        assert.notEqual(s.fail, real.fail)
        assert.equal(s.fail, s.fail)
        const program = Effect.gen(function* () {
          const ledger = yield* Ledger
          yield* ledger.set(7)
          return [
            yield* ledger.slow,
            yield* Effect.promise(() => ledger.later()),
            yield* Effect.flip(s.fail),
            yield* Stream.runCollect(s.stream),
          ]
        })
        const run = () =>
          Effect.runPromise(
            budgeted(
              Effect.updateService(program, Ledger, (l) => through("ledger", l)).pipe(Effect.provide(Layer.succeed(Ledger, store()))),
            ),
          )
        return {
          actors: { a: run, b: run },
          invariant: (ended) => {
            assert.deepEqual(ended("a"), { ok: true, value: [7, 7, failure, [1, 2]] })
            return null
          },
        }
      },
      { budgets: [2048, 16] },
    )
  })
})
