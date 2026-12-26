// The entry `@emyann/tsverify/lifecycle`: small worlds in memory, run in the
// orders their actors' steps can take. A world that waits on a lock sets a
// small `patience`, since each wait costs one.
import assert from "node:assert/strict"
import { describe, it, mock } from "node:test"
import { exploreOrders, type Limits, NotExplored, type Setup, type Trace, type Verdict } from "@emyann/tsverify/lifecycle"

/** What a check that did not pass found, of the kind expected. */
const refused = async <K extends NotExplored["verdict"]["status"]>(kind: K, setup: Setup, limits?: Limits) => {
  const e = await exploreOrders(setup, limits).then(
    () => assert.fail(`explored, where ${kind} was expected`),
    (error: unknown) => error,
  )
  if (!(e instanceof NotExplored)) throw e
  assert.equal(e.name, "NotExplored")
  assert.equal(e.verdict.status, kind, e.message)
  return { ...(e.verdict as Extract<Verdict, { status: K }>), message: e.message }
}
/** What a world's own fault rejects with. */
const fault = async (setup: Setup): Promise<Error> => {
  const e = await exploreOrders(setup).then(
    () => assert.fail("explored"),
    (error: unknown) => error,
  )
  assert.ok(e instanceof Error && !(e instanceof NotExplored), String(e))
  return e
}
const told = (trace: Trace) => trace.map((s) => `${s.actor} < ${s.from ?? "start"} > ${s.calls.join(" ")}${s.forced ? " !" : ""}`)

/** One account, written with or without a look at what it held when it was read. */
const account = (balance: number) => ({
  read: async () => balance,
  write: async (next: number) => {
    balance = next
  },
  swap: async (was: number, next: number) => {
    if (balance !== was) return false
    balance = next
    return true
  },
  now: () => balance,
})
type Account = ReturnType<typeof account>
const withdraw = async (a: Account, amount: number) => {
  const balance = await a.read()
  if (balance < amount) return false
  await a.write(balance - amount)
  return true
}
const withdrawFixed = async (a: Account, amount: number) => {
  for (;;) {
    const balance = await a.read()
    if (balance < amount) return false
    if (await a.swap(balance, balance - amount)) return true
  }
}
const twoOf80 =
  (by: typeof withdraw): Setup =>
  ({ through }) => {
    const a = through("account", account(100))
    return {
      actors: { first: () => by(a, 80), second: () => by(a, 80) },
      invariant: (ended) => (ended("first").value === true && ended("second").value === true ? "160 was paid out of 100" : null),
    }
  }

const mutex = () => {
  let tail: Promise<unknown> = Promise.resolve()
  return {
    acquire: () => {
      const before = tail
      let release = () => {}
      tail = new Promise<void>((done) => (release = done))
      return before.then(() => () => release())
    },
    hold: <A>(run: () => Promise<A>): Promise<A> => {
      const mine = tail.then(run)
      tail = mine.catch(() => {})
      return mine
    },
  }
}

/** Two actors that each make the same number of calls, and the orders their steps were seen in. */
const interleaved = (calls: number) => {
  const orders: Array<string> = []
  const setup: Setup = ({ through }) => {
    let log = ""
    const s = through("s", { op: async () => {} })
    const actor = (name: string) => async () => {
      log += name
      for (let i = 0; i < calls; i++) {
        await s.op()
        log += name
      }
    }
    return { actors: { a: actor("a"), b: actor("b") }, invariant: () => void orders.push(log) }
  }
  return { setup, orders }
}

const quietly = async <A>(run: () => Promise<A>): Promise<{ answer: A; printed: string }> => {
  const log = mock.method(console, "log", () => {})
  try {
    const answer = await run()
    return { answer, printed: log.mock.calls.map((c) => c.arguments.join(" ")).join("\n") }
  } finally {
    log.mock.restore()
  }
}

describe("a search of the orders of actors' steps", () => {
  it("finds a lost check between two withdrawals at one forced switch, with the steps that lead to it", async () => {
    const v = await refused("broken", twoOf80(withdraw))
    assert.equal(v.violation, "160 was paid out of 100")
    assert.equal(v.switches, 1)
    assert.deepEqual(told(v.trace), [
      "first < start > account.read",
      "second < start > account.read !",
      "second < account.read > account.write",
      "second < account.write > ",
      "first < account.read > account.write",
      "first < account.write > ",
    ])
    assert.deepEqual(v.trace[1]?.others, ["first"])
    assert.ok(v.message.includes(v.violation))
    const { answer } = await quietly(() => exploreOrders(twoOf80(withdraw), { switches: 0 }))
    assert.deepEqual(answer.tried.orders, [2])
  })

  it("explores the withdrawals once fixed, and prints the word, its limits and its number of orders", async () => {
    const { answer, printed } = await quietly(() =>
      exploreOrders(twoOf80(withdrawFixed), { switches: 2, orders: 4321, ms: 54321, patience: 321 }),
    )
    assert.equal(answer.status, "explored")
    assert.deepEqual(answer.tried.limits, { switches: 2, orders: 4321, ms: 54321, patience: 321 })
    assert.equal(answer.tried.orders.length, 3)
    const ran = answer.tried.orders.reduce((a, b) => a + b, 0)
    for (const said of ["explored", "2 forced switches", "4321", "54321", "321", `${ran} orders`])
      assert.ok(printed.includes(said), printed)
    assert.ok(!printed.includes("proved"), printed)
  })

  it("runs each order once, and none past the limit", async () => {
    for (const [calls, all] of [
      [1, 6],
      [2, 20],
      [3, 70],
    ] as const) {
      const { setup, orders } = interleaved(calls)
      await quietly(() => exploreOrders(setup, { switches: Infinity }))
      assert.equal(orders.length, all)
      assert.equal(new Set(orders).size, all)
    }
    const { setup, orders } = interleaved(3)
    const { answer } = await quietly(() => exploreOrders(setup))
    assert.equal(
      orders.length,
      answer.tried.orders.reduce((a, b) => a + b, 0),
    )
  })

  it("keeps synchronous code and the call after it in one step", async () => {
    const world =
      (lowered: "before" | "after"): Setup =>
      ({ through }) => {
        let balance = 100
        const mail = through("mail", { send: async () => {} })
        const pay = async () => {
          if (balance < 80) return
          if (lowered === "before") balance -= 80
          await mail.send()
          if (lowered === "after") balance -= 80
        }
        return { actors: { first: pay, second: pay }, invariant: () => (balance < 0 ? `overdrawn: ${balance}` : null) }
      }
    assert.equal((await refused("broken", world("after"))).violation, "overdrawn: -60")
    await quietly(() => exploreOrders(world("before")))
  })

  it("fails a search cut short by its orders or by its time, and says what was left", async () => {
    const byOrders = await refused("cut-short", twoOf80(withdrawFixed), { orders: 3 })
    assert.equal(byOrders.by, "orders")
    assert.equal(byOrders.switches, 1)
    assert.ok(byOrders.left > 0)
    const endless: Setup = ({ through }) => {
      const flag = through("flag", { up: async () => false })
      const poll = async () => {
        while (!(await flag.up()));
      }
      return { actors: { poll, other: () => flag.up() }, invariant: () => null }
    }
    const byTime = await refused("cut-short", endless, { ms: 50 })
    assert.equal(byTime.by, "ms")
    assert.equal(byTime.left, 1)
    assert.ok(byTime.trace.length > 0)
    // A loop that never ends is told as one long before it fills the memory.
    assert.equal((await refused("cut-short", endless)).by, "steps")
  })

  it("fails a check where no actor could step in between another's steps, and says why", async () => {
    const alone = await refused("empty", ({ through }) => {
      const a = through("account", account(100))
      return { actors: { only: () => withdraw(a, 80) }, invariant: () => null }
    })
    assert.match(alone.why, /one actor/)
    const unseen = await refused("empty", () => {
      const a = account(100)
      return { actors: { first: () => withdraw(a, 80), second: () => withdraw(a, 80) }, invariant: () => null }
    })
    assert.match(unseen.why, /through/)
    const atOnce = await refused("empty", ({ through }) => {
      const m = through("counts", new Map([["a", 1]]))
      const add = async () => void m.set("a", (m.get("a") ?? 0) + 1)
      return { actors: { first: add, second: add }, invariant: () => null }
    })
    assert.match(atOnce.why, /counts\.get, counts\.set/)
  })

  it("lets another go while one waits on a lock, and names each actor taken to wait", async () => {
    const world =
      (locked: (lock: ReturnType<typeof mutex>, run: () => Promise<boolean>) => Promise<boolean>): Setup =>
      ({ through }) => {
        const a = through("account", account(100))
        const lock = through("lock", mutex())
        const pay = () => locked(lock, () => withdraw(a, 80))
        return {
          actors: { first: pay, second: pay },
          invariant: (ended) => (ended("first").value === ended("second").value ? "not one of the two was paid" : null),
        }
      }
    const acquired = await quietly(() =>
      exploreOrders(
        world(async (lock, run) => {
          const release = await lock.acquire()
          try {
            return await run()
          } finally {
            release()
          }
        }),
        { patience: 20 },
      ),
    )
    assert.deepEqual(Object.keys(acquired.answer.tried.waited).sort(), ["first", "second"])
    assert.deepEqual(acquired.answer.tried.waited["first"]?.on, ["lock.acquire"])
    assert.match(acquired.printed, /taken to wait: .*first in \d+ orders?/)
    assert.match(acquired.printed, /taken to wait: .*second in \d+ orders?/)

    // The calls made inside a wrapped call that has not answered: its actor is not the one that waits.
    const held = await quietly(() =>
      exploreOrders(
        world((lock, run) => lock.hold(run)),
        { switches: 0, patience: 20 },
      ),
    )
    assert.deepEqual(held.answer.tried.waited, {})
  })

  it("names an actor whose call was only slow, and that call, since the search still ends explored", async () => {
    const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
    const { answer, printed } = await quietly(() =>
      exploreOrders(
        ({ through }) => {
          const s = through("s", { quick: async () => {}, slow: () => pause(60) })
          // Never due together with the slow call, whichever starts first, or the world would not repeat; and each well inside the ten
          // times `patience` after which an actor alone is stuck.
          const unseen = async () => {
            await pause(120)
            await s.quick()
          }
          return { actors: { late: () => s.slow(), unseen, prompt: () => s.quick() }, invariant: () => null }
        },
        { switches: 0, patience: 20 },
      ),
    )
    assert.deepEqual(answer.tried.waited["late"]?.on, ["s.slow"])
    assert.deepEqual(answer.tried.waited["unseen"]?.on, [null])
    assert.deepEqual(Object.keys(answer.tried.waited).sort(), ["late", "unseen"])
    assert.match(printed, /late in \d+ orders?, on s\.slow/)
  })

  it("counts a call made as something shown, so two waits in a row are not taken for one", async () => {
    const pause = () => new Promise<void>((done) => setTimeout(done, 150))
    const { answer } = await quietly(() =>
      exploreOrders(
        ({ through }) => {
          const s = through("s", { pause, quick: async () => {} })
          const twice = async () => {
            await pause()
            await s.pause()
          }
          return { actors: { twice, other: () => s.quick() }, invariant: () => null }
        },
        { switches: 0, patience: 280 },
      ),
    )
    assert.deepEqual(answer.tried.waited, {})
  })

  it("refuses by its name a service it would hand on unseen: a class or an array", async () => {
    for (const service of [
      class {
        static async read() {}
      },
      [{ read: async () => {} }],
    ]) {
      const e = await fault(({ through }) => {
        through("bank", service)
        return { actors: {}, invariant: () => null }
      })
      assert.ok(e.cause instanceof TypeError)
      assert.match(e.message, /bank/)
    }
  })

  it("says who is stuck and on which call, where two locks are taken in opposite orders", async () => {
    const v = await refused(
      "stuck",
      ({ through }) => {
        const [a, b] = [through("a", mutex()), through("b", mutex())]
        const both = (one: typeof a, two: typeof a) => async () => {
          const first = await one.acquire()
          const second = await two.acquire()
          second()
          first()
        }
        return { actors: { ab: both(a, b), ba: both(b, a) }, invariant: () => null }
      },
      { patience: 10 },
    )
    assert.deepEqual(v.actors, ["ab", "ba"])
    assert.deepEqual(v.on, { ab: ["b.acquire"], ba: ["a.acquire"] })
  })

  it("starts two calls made at once in one step, and hands their answers on in the order of the calls", async () => {
    const seen = new Set<string>()
    const world: Setup = ({ through }) => {
      const s = through("s", { one: async () => {}, two: async () => {} })
      let log = ""
      const pair = async () => {
        await Promise.all([s.one().then(() => (log += "1")), s.two().then(() => (log += "2"))])
      }
      return { actors: { pair, other: () => s.one() }, invariant: () => (seen.add(log), log === "21" ? "out of turn" : null) }
    }
    await quietly(() => exploreOrders(world, { switches: 0 }))
    assert.deepEqual([...seen], ["12"])
    const v = await refused("broken", world)
    assert.equal(v.switches, 1)
    assert.deepEqual(v.trace.find((s) => s.actor === "pair")?.calls, ["s.one", "s.two"])
  })

  it("fails a world that is not the same on each run, with the step expected and the step that came", async () => {
    let built = 0
    const v = await refused("unrepeatable", ({ through }) => {
      const s = through("s", { usual: async () => {}, other: async () => {} })
      const odd = ++built === 3
      const run = () => (odd ? s.other() : s.usual())
      return { actors: { first: run, second: run }, invariant: () => null }
    })
    assert.match(v.expected, /s\.usual/)
    assert.match(v.got, /s\.other/)
  })

  it("rejects with the world's own fault, its error as the cause, and closes every order", async () => {
    const cause = new Error("no")
    const fail = () => {
      throw cause
    }
    let closed = 0
    const sound: Setup = ({ through }) => {
      const s = through("s", { op: async () => {} })
      return { actors: { a: () => s.op(), b: () => s.op() }, invariant: () => null, close: async () => void closed++ }
    }
    assert.equal((await fault(fail)).cause, cause)
    assert.equal((await fault(async (stage) => ({ ...(await sound(stage)), invariant: fail }))).cause, cause)
    assert.equal(closed, 1)
    assert.equal((await fault(async (stage) => ({ ...(await sound(stage)), close: fail }))).cause, cause)
    const unknown = await fault(async (stage) => ({ ...(await sound(stage)), invariant: (ended) => void ended("nobody") }))
    assert.ok(unknown.cause instanceof RangeError)

    closed = 0
    const { answer } = await quietly(() => exploreOrders(sound))
    assert.equal(
      closed,
      answer.tried.orders.reduce((a, b) => a + b, 0),
    )
    closed = 0
    await refused("cut-short", async (stage) => ({ ...(await sound(stage)), actors: { a: () => new Promise(() => {}) } }), { ms: 5 })
    assert.equal(closed, 1)
  })

  it("refuses by its name a call that answers a thenable, even where the actor catches it", async () => {
    const e = await fault(({ through }) => {
      // oxlint-disable-next-line unicorn/no-thenable -- a query builder's shape
      const query = { where: () => query, then: (done: (n: number) => void) => done(1) }
      const db = through("db", { select: () => query })
      const read = async () => {
        try {
          return await db.select().where()
        } catch {
          return 0
        }
      }
      return { actors: { a: read, b: read }, invariant: () => null }
    })
    assert.match(e.message, /db\.select/)
  })

  it("refuses limits that are no limit", async () => {
    const world = interleaved(1).setup
    for (const limits of [{ switches: -1 }, { switches: 0.5 }, { orders: 0 }, { ms: 0 }, { patience: 0 }, { ms: NaN }])
      await assert.rejects(exploreOrders(world, limits), RangeError)
  })

  it("wraps a class with private fields, a frozen service, its parts, a copy of it and a bare function", async () => {
    class Counter {
      #n = 0
      get n() {
        return this.#n
      }
      async add() {
        return ++this.#n
      }
    }
    const { answer } = await quietly(() =>
      exploreOrders(({ through }) => {
        const real = new Counter()
        const counter = through("counter", real)
        const db = through("db", Object.freeze({ users: Object.freeze({ get: async () => "ada" }), tags: [1, 2], Counter }))
        const copy = { ...db }
        const ping = through(
          "ping",
          Object.assign(async () => "pong", { again: async () => "pong again" }),
        )
        assert.ok(counter instanceof Counter)
        assert.ok(Object.is(counter["add"], counter["add"]))
        return {
          actors: {
            a: async () => [await counter.add(), counter.n >= 1, await copy.users.get(), db.tags.length, new db.Counter().n],
            b: async () => [await ping(), await ping.again()],
          },
          invariant: (ended) => {
            assert.deepEqual(ended("a"), { ok: true, value: [1, true, "ada", 2, 0] })
            assert.deepEqual(ended("b"), { ok: true, value: ["pong", "pong again"] })
            return null
          },
        }
      }),
    )
    // Two actors of three steps each, every one of the four calls a place to step in: with no switch forced, one after the other.
    assert.equal(answer.tried.orders[0], 2)
    assert.equal(answer.tried.steps, answer.tried.orders.reduce((a, b) => a + b, 0) * 6)
  })

  it("reports an actor that threw in a search that is otherwise clean", async () => {
    const { answer, printed } = await quietly(() =>
      exploreOrders(({ through }) => {
        const s = through("s", { op: async () => {} })
        return {
          actors: {
            fine: () => s.op(),
            thrower: () => {
              throw new Error("refused at the door")
            },
          },
          invariant: (ended) => (ended("thrower").ok ? "it did not throw" : null),
        }
      }),
    )
    assert.equal(
      answer.tried.failed["thrower"]?.orders,
      answer.tried.orders.reduce((a, b) => a + b, 0),
    )
    assert.match(printed, /thrower in \d+ orders?, at first Error: refused at the door/)
  })

  it("runs on under a runner's fake timers", async () => {
    mock.timers.enable()
    try {
      const { setup, orders } = interleaved(1)
      await quietly(() => exploreOrders(setup, { switches: Infinity }))
      assert.equal(orders.length, 6)
    } finally {
      mock.timers.reset()
    }
  })
})
