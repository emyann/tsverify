// `exploreKills`, of `@emyann/tsverify/lifecycle`: small programs on real
// temporary folders, killed before each of their writes. They import from
// `node:fs` by name, as most code does, so they show the search sees that too.
import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import fs, {
  appendFileSync,
  chmodSync,
  closeSync,
  copyFileSync,
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFile,
  writeFileSync,
  writeSync,
} from "node:fs"
import { writeFile as writeFileLater } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, it, mock } from "node:test"
import { exploreKills, type KillLimits, type KillSetup, type KillVerdict, NotExplored } from "@emyann/tsverify/lifecycle"

// Taken before any search, off the object the search patches.
const { writeFileSync: taken } = fs

/** What a check that did not pass found, of the kind expected. */
const refused = async <K extends Exclude<KillVerdict["status"], "explored">>(kind: K, setup: KillSetup, limits?: KillLimits) => {
  const e = await exploreKills(setup, limits).then(
    () => assert.fail(`explored, where ${kind} was expected`),
    (error: unknown) => error,
  )
  if (!(e instanceof NotExplored)) throw e
  assert.equal(e.verdict.search, "kills")
  assert.equal(e.verdict.status, kind, e.message)
  return { ...(e.verdict as Extract<KillVerdict, { status: K }>), message: e.message }
}
/** What a world's own fault rejects with. */
const fault = async (setup: KillSetup): Promise<Error> => {
  const e = await exploreKills(setup).then(
    () => assert.fail("explored"),
    (error: unknown) => error,
  )
  assert.ok(e instanceof Error && !(e instanceof NotExplored), String(e))
  return e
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
const explored = async (setup: KillSetup, limits?: KillLimits) => (await quietly(() => exploreKills(setup, limits))).answer.tried

/** A world in a temporary folder of its own, `plant`ed first and removed at its close. */
const inFolder =
  (parts: {
    readonly plant?: (d: string) => void
    readonly program: (d: string) => unknown
    readonly recovery?: (d: string) => unknown
    readonly invariant?: (d: string) => string | null
  }): KillSetup =>
  () => {
    const d = mkdtempSync(path.join(tmpdir(), "tsverify-kills-"))
    parts.plant?.(d)
    return {
      program: () => parts.program(d),
      recovery: () => parts.recovery?.(d),
      invariant: () => parts.invariant?.(d) ?? null,
      close: () => rmSync(d, { recursive: true, force: true }),
    }
  }

const plant = (d: string, files: Readonly<Record<string, string>>) => {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(d, file)), { recursive: true })
    writeFileSync(path.join(d, file), text)
  }
}
/** Every entry under a folder, by its path in it: a file's text, or null for a folder. */
const tree = (d: string): Record<string, string | null> =>
  existsSync(d)
    ? Object.fromEntries(
        readdirSync(d, { recursive: true, withFileTypes: true })
          .map((e) => path.join(e.parentPath, e.name))
          .toSorted()
          .map((p) => [path.relative(d, p), fs.statSync(p).isDirectory() ? null : readFileSync(p, "utf8")]),
      )
    : {}
/** What the program leaves on disk at each kill, by the write the kill came before. */
const leftAt = async (parts: { readonly plant?: (d: string) => void; readonly program: (d: string) => unknown }) => {
  const left: Array<Record<string, string | null>> = []
  const { writes } = await explored(inFolder({ ...parts, invariant: (d) => (left.push(tree(d)), null) }))
  const [last, ...before] = left
  return { last, before: before.map((l, i) => [writes[i], l] as const) }
}

/**
 * A folder built anew beside the old one, the old one removed and the new renamed over it. The recovery takes the old one, where it
 * still stands, for whole, and drops the new.
 */
const replacing = (swap: (d: string) => void) =>
  inFolder({
    plant: (d) => plant(d, { "data/a.txt": "a", "data/sub/b.txt": "b" }),
    program: (d) => {
      cpSync(`${d}/data`, `${d}/next`, { recursive: true })
      swap(d)
    },
    recovery: (d) => {
      if (!existsSync(`${d}/data`)) renameSync(`${d}/next`, `${d}/data`)
      rmSync(`${d}/next`, { recursive: true, force: true })
    },
    invariant: (d) => {
      const lost = ["a.txt", "sub/b.txt"].filter((f) => !existsSync(`${d}/data/${f}`))
      return lost.length === 0 ? null : `${lost.join(", ")} lost`
    },
  })
const broken = replacing((d) => {
  rmSync(`${d}/data`, { recursive: true })
  renameSync(`${d}/next`, `${d}/data`)
})
const fixed = replacing((d) => {
  renameSync(`${d}/data`, `${d}/old`)
  renameSync(`${d}/next`, `${d}/data`)
  rmSync(`${d}/old`, { recursive: true })
})

describe("a search of the kills of a program", () => {
  it("finds a folder lost to a kill inside a recursive removal, and names the write it came before", async () => {
    const v = await refused("broken", broken)
    const copied = ["cp data -> next", "cp data/a.txt -> next/a.txt", "cp data/sub -> next/sub", "cp data/sub/b.txt -> next/sub/b.txt"]
    // In the order the file system lists the folder, so `a.txt` or `sub` goes first.
    assert.deepEqual(v.tried.writes.slice(0, 4).toSorted(), copied.toSorted())
    const removal = v.tried.writes.slice(4)
    assert.deepEqual(removal.toSorted(), [
      "rename next -> data",
      "rmdir data",
      "rmdir data/sub",
      "unlink data/a.txt",
      "unlink data/sub/b.txt",
    ])
    assert.equal(v.before, v.tried.writes[5])
    assert.match(v.violation, / lost$/)
    assert.equal(v.trace.length, 1)
    assert.equal(v.trace[0]?.actor, "program")
    assert.deepEqual(v.trace[0]?.calls, v.tried.writes.slice(0, 5))
    assert.equal(v.tried.kills, 7)
    for (const said of [v.violation, v.before, "7 kills of 10"]) assert.ok(v.message.includes(String(said)), v.message)
  })

  it("explores it once fixed, and prints the word, the number of kills and the limits", async () => {
    const { answer, printed } = await quietly(() => exploreKills(fixed, { kills: 4321, ms: 54321 }))
    assert.equal(answer.search, "kills")
    assert.equal(answer.status, "explored")
    assert.equal(answer.tried.writes.length, 10)
    assert.equal(answer.tried.kills, 11)
    for (const said of ["explored", "11 kills", "4321", "54321", "rename data -> old"]) assert.ok(printed.includes(said), printed)
    assert.ok(!printed.includes("proved"), printed)
  })

  it("finds a file overwritten in place, between its opening and its bytes", async () => {
    const saving = (save: (d: string) => void) =>
      inFolder({
        plant: (d) => plant(d, { "n.json": "old" }),
        program: save,
        invariant: (d) => {
          const text = readFileSync(`${d}/n.json`, "utf8")
          return text === "old" || text === "new" ? null : `it holds ${JSON.stringify(text)}`
        },
      })
    const v = await refused(
      "broken",
      saving((d) => writeFileSync(`${d}/n.json`, "new")),
    )
    assert.equal(v.before, "writeFile n.json")
    assert.equal(v.violation, 'it holds ""')
    const { writes } = await explored(
      saving((d) => {
        writeFileSync(`${d}/n.tmp`, "new")
        renameSync(`${d}/n.tmp`, `${d}/n.json`)
      }),
    )
    assert.deepEqual(writes, ["open n.tmp", "writeFile n.tmp", "rename n.tmp -> n.json"])
  })

  it("counts each write once, and each of the writes one call makes", async () => {
    const cases: ReadonlyArray<readonly [(d: string) => unknown, ReadonlyArray<string>]> = [
      [(d) => mkdirSync(`${d}/new/b`, { recursive: true }), ["mkdir new", "mkdir new/b"]],
      [(d) => mkdirSync(`${d}/dir`, { recursive: true }), []],
      [(d) => writeFileSync(`${d}/new`, Buffer.from("x")), ["open new", "writeFile new"]],
      [(d) => appendFileSync(`${d}/new`, "x"), ["open new", "appendFile new"]],
      [(d) => appendFileSync(`${d}/file`, "x"), ["appendFile file"]],
      [(d) => copyFileSync(`${d}/file`, `${d}/new`), ["open new", "copyFile file -> new"]],
      // Neither is touched by Node: the one is itself, the other is not to be written over.
      [(d) => copyFileSync(`${d}/file`, `${d}/file`), []],
      [(d) => assert.throws(() => copyFileSync(`${d}/file`, `${d}/dir/in`, fs.constants.COPYFILE_EXCL)), []],
      [(d) => assert.throws(() => writeFileSync(`${d}/file`, "x", { flag: "wx" })), []],
      [(d) => cpSync(`${d}/dir`, `${d}/new`, { recursive: true }), ["cp dir -> new", "cp dir/in -> new/in"]],
      [(d) => cpSync(`${d}/dir`, `${d}/new`, { recursive: true, filter: (s) => !s.endsWith("in") }), ["cp dir -> new"]],
      [(d) => rmSync(`${d}/dir`, { recursive: true }), ["unlink dir/in", "rmdir dir"]],
      [(d) => rmSync(`${d}/none`, { recursive: true, force: true }), []],
      [(d) => rmSync(`${d}/file`), ["rm file"]],
      // The link goes, and nothing of what it leads to.
      [(d) => (symlinkSync("dir", `${d}/link`), rmSync(`${d}/link`, { recursive: true })), ["symlink link", "unlink link"]],
      [
        (d) => {
          const fd = openSync(`${d}/new`, "wx")
          writeSync(fd, "x")
          writeFileSync(fd, "y")
          closeSync(fd)
          closeSync(openSync(`${d}/new`, "r"))
          writeFileSync(2, "")
        },
        ["open new", "write new", "writeFile new"],
      ],
      [
        (d) => {
          const made = mkdtempDisposableSync(`${d}/t-`)
          writeFileSync(`${made.path}/x`, "")
          made.remove()
        },
        ["mkdtempDisposable", "open", "writeFile", "unlink", "rmdir"],
      ],
    ]
    for (const [program, writes] of cases) {
      // A first write in the world's own folder, so each case's paths are told from there.
      const made = await explored(
        inFolder({ plant: (d) => plant(d, { file: "f", "dir/in": "i" }), program: (d) => (chmodSync(`${d}/file`, 0o600), program(d)) }),
      )
      const [first, ...rest] = made.writes
      assert.equal(first, "chmod file")
      // A temporary name is another in each run: its calls alone.
      assert.deepEqual(writes[0] === "mkdtempDisposable" ? rest.map((w) => w.split(" ")[0]) : rest, writes, String(program))
      assert.equal(made.kills, made.writes.length + 1)
    }
  })

  it("leaves on disk the part of a call made before the kill, and none after", async () => {
    const folders = await leftAt({ program: (d) => mkdirSync(`${d}/a/b/c`, { recursive: true }) })
    assert.deepEqual(folders.before, [
      ["mkdir a", {}],
      ["mkdir a/b", { a: null }],
      ["mkdir a/b/c", { a: null, "a/b": null }],
    ])
    const copy = await leftAt({
      plant: (d) => plant(d, { from: "new", to: "old" }),
      program: (d) => copyFileSync(`${d}/from`, `${d}/to`),
    })
    assert.deepEqual(copy.before, [
      ["open to", { from: "new", to: "old" }],
      ["copyFile from -> to", { from: "new", to: "" }],
    ])
    assert.deepEqual(copy.last, { from: "new", to: "new" })
    const entries = await leftAt({
      plant: (d) => plant(d, { "s/1/2": "x" }),
      program: (d) => cpSync(`${d}/s`, `${d}/t`, { recursive: true }),
    })
    const planted = { s: null, "s/1": null, "s/1/2": "x" }
    // `s` and `t` stand in the world's folder, which the labels leave out.
    assert.deepEqual(entries.before, [
      ["cp s -> t", planted],
      ["cp s/1 -> t/1", { ...planted, t: null }],
      ["cp s/1/2 -> t/1/2", { ...planted, t: null, "t/1": null }],
    ])
  })

  it("lets a program that catches every error write nothing after the kill", async () => {
    const { before } = await leftAt({
      program: (d) => {
        for (const n of [1, 2, 3])
          try {
            // The folder of the second does not exist: what a call would have failed at is no way past the kill.
            writeFileSync(n === 2 ? `${d}/none/2` : `${d}/${n}`, "x")
          } catch {
            // It goes on.
          }
      },
    })
    assert.deepEqual(
      before.map(([, left]) => left),
      [{}, { 1: "" }, { 1: "x" }, { 1: "x" }, { 1: "x" }, { 1: "x", 3: "" }],
    )
  })

  it("fails where it saw no write, and says why", async () => {
    await refused("empty", inFolder({ program: (d) => existsSync(d) }))
    const ran = await refused("empty", inFolder({ program: () => execFileSync("true") }))
    assert.match(ran.why, /execFile true/)
    await refused("empty", inFolder({ program: (d) => taken(`${d}/x`, "") }))
  })

  it("names a command as run whole, its own writes not cut", async () => {
    const { printed, answer } = await quietly(() =>
      exploreKills(inFolder({ program: (d) => (writeFileSync(`${d}/x`, ""), execFileSync("true")) })),
    )
    assert.deepEqual(answer.tried.commands, ["execFile true"])
    assert.equal(answer.tried.writes.length, 3)
    assert.match(printed, /not cut: execFile true/)
  })

  it("refuses by name a call that answers before its write is made, though the program catches the error", async () => {
    const calls: ReadonlyArray<readonly [string, (d: string) => unknown]> = [
      ["fs.promises.writeFile", (d) => fs.promises.writeFile(`${d}/late`, "")],
      ["fs.promises.writeFile", (d) => writeFileLater(`${d}/late`, "")],
      ["fs.promises.open", (d) => fs.promises.open(`${d}/late`, "w")],
      ["fs.writeFile", (d) => writeFile(`${d}/late`, "", () => {})],
      ["fs.createWriteStream", (d) => createWriteStream(`${d}/late`)],
      ["child_process.spawn", (d) => spawn("touch", [`${d}/late`])],
    ]
    for (const [name, call] of calls) {
      let folder = ""
      const e = await fault(() => {
        folder = mkdtempSync(path.join(tmpdir(), "tsverify-kills-"))
        return {
          program: () => {
            writeFileSync(`${folder}/x`, "")
            try {
              call(folder)
            } catch {
              // As a program that carries on without its log.
            }
          },
          recovery: () => {},
          invariant: () => null,
        }
      })
      assert.ok(e.message.includes(name), e.message)
      assert.deepEqual(readdirSync(folder), ["x"], name)
      rmSync(folder, { recursive: true })
    }
    // Its promise is broken too: left alone, it would end this process.
    const late = await fault(
      inFolder({
        program: async (d) => {
          writeFileSync(`${d}/x`, "")
          throw new Error("late")
        },
      }),
    )
    assert.match(late.message, /synchronous/)
  })

  it("puts Node's functions back, whatever the program did", async () => {
    const before = { writeFileSync: fs.writeFileSync, late: fs.promises.writeFile, spawn }
    const same = () => {
      assert.equal(fs.writeFileSync, before.writeFileSync)
      assert.equal(writeFileSync, before.writeFileSync)
      assert.equal(writeFileLater, before.late)
      assert.equal(spawn, before.spawn)
    }
    await refused("broken", broken)
    same()
    await fault(
      inFolder({
        program: () => {
          throw new Error("its own")
        },
      }),
    )
    same()
    await fault(inFolder({ program: (d) => fs.promises.writeFile(`${d}/x`, "") }))
    same()
  })

  it("sees what a program keeps of Node's functions in its next runs, and leaves it as Node's between them", async () => {
    let kept: typeof fs.writeFileSync | undefined
    const { writes } = await explored(
      inFolder({
        plant: (d) => kept?.(`${d}/planted`, "x"),
        program: (d) => (kept ??= fs.writeFileSync)(`${d}/x`, "x"),
        recovery: (d) => kept?.(`${d}/y`, "y"),
        invariant: (d) => (readFileSync(`${d}/y`, "utf8") === "y" ? null : "y was not written"),
      }),
    )
    assert.deepEqual(writes, ["open x", "writeFile x"])
  })

  it("keeps two searches started at once apart", async () => {
    const writing = (n: number) =>
      inFolder({
        program: (d) => {
          for (let i = 0; i < n; i++) mkdirSync(`${d}/${i}`)
        },
        recovery: () => new Promise((done) => void setImmediate(done)),
      })
    const { answer } = await quietly(() => Promise.all([exploreKills(writing(3)), exploreKills(writing(5))]))
    assert.deepEqual(
      answer.map((v) => [v.tried.writes.length, v.tried.kills]),
      [
        [3, 4],
        [5, 6],
      ],
    )
  })

  it("fails where a limit cut it short, and says how many kills were left", async () => {
    const three: KillSetup = inFolder({
      program: (d) => {
        for (const n of [1, 2, 3]) mkdirSync(`${d}/${n}`)
      },
    })
    const v = await refused("cut-short", three, { kills: 2 })
    assert.deepEqual([v.by, v.tried.kills, v.left], ["kills", 2, 2])
    const slow: KillSetup = async () => {
      await new Promise((done) => setTimeout(done, 20))
      return three()
    }
    const late = await refused("cut-short", slow, { ms: 10 })
    assert.deepEqual([late.by, late.tried.kills, late.left], ["ms", 1, 3])
    for (const limits of [{ kills: 0 }, { kills: 1.5 }, { ms: Number.NaN }, { ms: -1 }])
      await assert.rejects(exploreKills(three, limits), RangeError)
  })

  it("takes a recovery that throws for a violation, and a world broken with nothing cut for one too", async () => {
    const v = await refused(
      "broken",
      inFolder({
        program: (d) => (mkdirSync(`${d}/1`), mkdirSync(`${d}/2`)),
        recovery: async (d) => {
          if (!existsSync(`${d}/2`)) throw new Error("no 2")
        },
      }),
    )
    assert.deepEqual([v.before, v.violation], ["mkdir 1", "the recovery failed: no 2"])
    const whole = await refused("broken", inFolder({ program: (d) => mkdirSync(`${d}/1`), invariant: () => "never right" }))
    assert.deepEqual([whole.before, whole.trace[0]?.calls, whole.tried.kills], [null, ["mkdir 1"], 1])
  })

  it("fails where the program run again writes otherwise, but not where only a name differs", async () => {
    const byRun = (program: (d: string, run: number) => void) => {
      let run = 0
      return inFolder({ program: (d) => program(d, ++run) })
    }
    const other = await refused(
      "unrepeatable",
      byRun((d, run) => {
        if (run === 1) mkdirSync(`${d}/1`)
        else plant(d, { "1": "" })
        mkdirSync(`${d}/2`)
      }),
    )
    assert.match(other.expected, /mkdir 1/)
    assert.match(other.got, /open 1/)
    await refused(
      "unrepeatable",
      byRun((d, run) => {
        mkdirSync(`${d}/1`)
        if (run === 1) mkdirSync(`${d}/2`)
      }),
    )
    await explored(byRun((d, run) => mkdirSync(`${d}/${run}`)))
  })

  it("rejects with the error of a world that throws, and closes each world once", async () => {
    const cause = new Error("the world's own")
    const throws = () => {
      throw cause
    }
    const world = { program: () => {}, recovery: () => {}, invariant: () => null }
    for (const setup of [
      throws,
      () => ({ ...world, program: throws }),
      () => ({ ...world, invariant: throws }),
      () => ({ ...world, close: throws }),
    ])
      assert.equal((await fault(setup)).cause, cause)
    let closed = 0
    const { kills } = await explored(() => {
      const w = inFolder({
        program: (d) => (mkdirSync(`${d}/1`), rmdirSync(`${d}/1`), writeFileSync(`${d}/2`, ""), unlinkSync(`${d}/2`)),
      })()
      return { ...(w as Awaited<typeof w>), close: () => void closed++ }
    })
    assert.equal(closed, kills)
  })
})
