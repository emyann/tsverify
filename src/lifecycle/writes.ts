// How the writes of a program are seen, split and cut. The functions that write,
// of `node:fs`, `fs.promises` and `node:child_process`, are replaced while the
// program runs. That is one synchronous stretch: nothing else of the process
// runs in it, so other tests never meet them. A kill is a throw from the write
// it comes before and from every write after it, so a program that catches it
// still writes nothing more.
//
// The real call is made whole wherever it can be. A call that is several writes
// has a kill between two of them: only where it lands there is the part made by
// then put on disk, by hand. The one call made another way is a recursive
// removal, which is walked.
import childProcess from "node:child_process"
import fs from "node:fs"
import { syncBuiltinESMExports } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { isPromise } from "node:util/types"

// A function of Node's, whichever: each wrapper below knows the arguments of its own.
type Fn = (...args: Array<any>) => any
type Table = Record<string, Fn | undefined>

/** A write as it was seen. */
export interface Seen {
  /** The call it is part of, without its `Sync`. */
  readonly call: string
  /** The absolute paths it names. */
  readonly paths: ReadonlyArray<string>
  /** What a command runs: its own writes are cut nowhere. */
  readonly command?: string
}

/** One run of a program. */
export interface Run {
  /** The writes made, in order. */
  readonly seen: ReadonlyArray<Seen>
  /** The write the kill came before; undefined where the program ended first. */
  readonly killed: Seen | undefined
  /** The calls refused, by name: each would have answered before its write was made. */
  readonly refused: ReadonlyArray<string>
  readonly answer: unknown
  readonly threw: { readonly error: unknown } | undefined
}

class Killed extends Error {
  constructor() {
    super("the program was killed here by exploreKills")
    this.name = "Killed"
  }
}

/** One write each, on the path given first. */
const ON_PATH = [
  "chmodSync",
  "chownSync",
  "lchmodSync",
  "lchownSync",
  "lutimesSync",
  "mkdtempSync",
  "truncateSync",
  "unlinkSync",
  "utimesSync",
]
/** One write each, from a path to another. */
const FROM_TO = ["linkSync", "renameSync"]
/** One write each, on a file opened before. */
const ON_FD = ["fchmodSync", "fchownSync", "ftruncateSync", "futimesSync", "writeSync", "writevSync"]
const COMMANDS = ["execFileSync", "execSync", "spawnSync"]
const COMMANDS_LATER = ["exec", "execFile", "fork", "spawn"]

const { COPYFILE_EXCL, O_CREAT, O_EXCL, O_RDWR, O_TRUNC, O_WRONLY } = fs.constants
/** What a call opens a file for, as bits: Node's text for it (`wx+`, `as`) or the number itself. */
const bitsOf = (flag: unknown): number => {
  if (typeof flag === "number") return flag
  if (typeof flag !== "string") return 0
  const access = flag.includes("+") ? O_RDWR : O_WRONLY
  const created = access | O_CREAT | (flag.includes("x") ? O_EXCL : 0)
  if (flag.includes("w")) return created | O_TRUNC
  if (flag.includes("a")) return created
  return flag.includes("+") ? O_RDWR : 0
}
const forWriting = (flag: unknown) => (bitsOf(flag) & (O_WRONLY | O_RDWR | O_CREAT | O_TRUNC)) !== 0

const nameOf = (call: string) => call.replace(/Sync$/, "")
const absolute = (p: unknown) => path.resolve(p instanceof URL ? fileURLToPath(p) : String(p))
/** Standard input, output and error: what goes there is printed, and no write on disk. */
const isPrinted = (fd: unknown) => typeof fd === "number" && fd <= 2

/**
 * The wrappers in place now, by the function each stands for. Code may keep one it was handed, as a module loaded by the program does:
 * it is then Node's own function between two runs, and in the next one that run's wrapper.
 */
let inPlace: ReadonlyMap<Fn, Fn> = new Map()

/** Runs `program` killed before its write number `at`, from 0: whole where it makes no more than that. */
export const runKilledAt = (at: number, program: () => unknown): Run => {
  const seen: Array<Seen> = []
  const refused: Array<string> = []
  /** The path each file was opened by. */
  const opened = new Map<number, string>()
  const wrappers = new Map<Fn, Fn>()
  const undo: Array<() => void> = []
  let killed: Seen | undefined
  let over = false
  /** Whether a function of Node's is under way: several call their neighbours through `fs` itself, and those are part of it. */
  let inside = false

  const real = <A>(run: () => A): A => {
    const before = inside
    inside = true
    try {
      return run()
    } finally {
      inside = before
    }
  }

  /** The project's own code, called back by a function of Node's: what it writes is the program's. */
  const outside = <A>(run: () => A): A => {
    const before = inside
    inside = false
    try {
      return run()
    } finally {
      inside = before
    }
  }

  /** A write about to be made. `part` puts on disk what its call has done by now. */
  const write = (next: Seen, part?: () => unknown) => {
    if (killed === undefined && seen.length !== at) {
      seen.push(next)
      return
    }
    if (killed === undefined) {
      killed = next
      try {
        if (part !== undefined) real(part)
      } catch {
        // The call would have failed there too, and so left this much.
      }
    }
    throw new Killed()
  }
  const refuse = (call: string) => {
    if (killed !== undefined) throw new Killed()
    refused.push(call)
    throw new Error(`${call} answers before its write is made, so exploreKills cannot cut it`)
  }

  const statOf = (p: string, how: "lstatSync" | "statSync"): fs.Stats | undefined => {
    try {
      return real(() => fs[how](p, { throwIfNoEntry: false }))
    } catch {
      return undefined
    }
  }
  const isThere = (p: string) => statOf(p, "lstatSync") !== undefined
  /** What opening a file does by itself: whether it empties it or creates it, and whether it is refused for being there. */
  const opening = (p: string, flag: unknown) => {
    const bits = bitsOf(flag)
    const creates = (bits & O_CREAT) !== 0
    return {
      writes: (bits & O_TRUNC) !== 0 || (creates && statOf(p, "statSync") === undefined),
      refused: creates && (bits & O_EXCL) !== 0 && isThere(p),
    }
  }
  const touch = (p: unknown, flag: string | number, mode?: number) => fs.closeSync(fs.openSync(p as string, flag, mode))
  const on = (call: string, ...paths: ReadonlyArray<unknown>): Seen => ({ call, paths: paths.map(absolute) })
  const onFd = (call: string, fd: number): Seen => {
    const p = opened.get(fd)
    return { call, paths: p === undefined ? [] : [p] }
  }

  /** A removal of all there is under a path, deepest first, never through a link: each entry is one write. */
  const removeAll = (p: string) => {
    if (statOf(p, "lstatSync")?.isDirectory() !== true) {
      write(on("unlink", p))
      real(() => fs.unlinkSync(p))
      return
    }
    for (const entry of real(() => fs.readdirSync(p))) removeAll(path.join(p, entry))
    write(on("rmdir", p))
    real(() => fs.rmdirSync(p))
  }
  /** `writeFileSync` and `appendFileSync`: the file opened, which may empty or create it, then its bytes. */
  const writesFile =
    (call: string, usual: string) =>
    (node: Fn): Fn =>
    (target, data, options) => {
      if (typeof target === "number") {
        if (!isPrinted(target)) write(onFd(call, target))
        return node(target, data, options)
      }
      const flag = options?.flag || usual
      const opens = opening(absolute(target), flag)
      if (opens.refused) return node(target, data, options)
      if (opens.writes) write(on("open", target))
      write(on(call, target), opens.writes ? () => touch(target, flag, options?.mode) : undefined)
      return node(target, data, options)
    }

  const split: Record<string, (node: Fn) => Fn> = {
    openSync: (node) => (p, flag, mode) => {
      const opens = opening(absolute(p), flag)
      if (opens.writes && !opens.refused) write(on("open", p))
      const fd = node(p, flag, mode)
      opened.set(fd, absolute(p))
      return fd
    },
    writeFileSync: writesFile("writeFile", "w"),
    appendFileSync: writesFile("appendFile", "a"),
    mkdirSync: (node) => (p, options) => {
      if (options?.recursive !== true) {
        write(on("mkdir", p))
        return node(p, options)
      }
      const missing: Array<string> = []
      for (let dir = absolute(p); !isThere(dir) && dir !== path.dirname(dir); dir = path.dirname(dir)) missing.unshift(dir)
      for (const [i, dir] of missing.entries()) write(on("mkdir", dir), i > 0 ? () => node(missing[i - 1], options) : undefined)
      return node(p, options)
    },
    mkdtempDisposableSync: (node) => (prefix, options) => {
      write(on("mkdtempDisposable", prefix))
      const made = node(prefix, options)
      const at = absolute(made.path)
      // Its own removal goes round `fs`, and would be seen by nobody.
      const remove = () => fs.rmSync(at, { recursive: true, force: true })
      return { ...made, remove, [Symbol.dispose]: remove }
    },
    symlinkSync: (node) => (target, p, type) => {
      write(on("symlink", p))
      return node(target, p, type)
    },
    rmSync: (node) => (p, options) => {
      const at = absolute(p)
      if (!isThere(at)) return node(p, options)
      if (options?.recursive === true) return removeAll(at)
      write(on("rm", p))
      return node(p, options)
    },
    rmdirSync: (node) => (p, options) => {
      const at = absolute(p)
      if (options?.recursive === true && statOf(at, "lstatSync")?.isDirectory() === true) return removeAll(at)
      write(on("rmdir", p))
      return node(p, options)
    },
    copyFileSync:
      (node) =>
      (from, to, mode = 0) => {
        const [source, target] = [statOf(absolute(from), "statSync"), statOf(absolute(to), "statSync")]
        const itself = source !== undefined && source.dev === target?.dev && source.ino === target.ino
        const excluded = (mode & COPYFILE_EXCL) !== 0 && isThere(absolute(to))
        if (source !== undefined && !source.isDirectory() && !itself && !excluded) {
          write(on("open", to))
          write(on("copyFile", from, to), () => touch(to, "w", source.mode))
        }
        return node(from, to, mode)
      },
    // Node asks its `filter` before it copies each entry, and lets a throw of it through with the entries before copied.
    cpSync: (node) => (from, to, options) => {
      const filter = (source: string, target: string) => {
        const copied: unknown = options?.filter === undefined || outside(() => options.filter(source, target))
        // A promise is no answer: Node refuses it.
        if (Boolean(copied) && !isPromise(copied)) write(on("cp", source, target))
        return copied
      }
      return node(from, to, { ...options, filter })
    },
  }
  const replace = (of: object, name: string, by: (node: Fn) => Fn) => {
    const table = of as Table
    const node = table[name]
    // Not every platform has them all: `lchmodSync` is macOS's.
    if (typeof node !== "function") return
    const mine = by((...args) => real(() => node.apply(of, args)))
    const wrapper: Fn = function (this: unknown, ...args) {
      if (over) return (inPlace.get(node) ?? node).apply(this, args)
      return inside ? node.apply(this, args) : mine(...args)
    }
    undo.push(() => (table[name] = node))
    table[name] = wrapper
    wrappers.set(node, wrapper)
  }

  const replaceAll = () => {
    for (const n of ON_PATH)
      replace(fs, n, (node) => (...args) => {
        write(on(nameOf(n), args[0]))
        return node(...args)
      })
    for (const n of FROM_TO)
      replace(fs, n, (node) => (...args) => {
        write(on(nameOf(n), args[0], args[1]))
        return node(...args)
      })
    for (const n of ON_FD)
      replace(fs, n, (node) => (...args) => {
        if (!isPrinted(args[0])) write(onFd(nameOf(n), args[0]))
        return node(...args)
      })
    for (const [n, by] of Object.entries(split)) replace(fs, n, by)
    for (const [of, prefix] of [
      [fs, "fs"],
      [fs.promises, "fs.promises"],
    ] as const) {
      for (const n of [...ON_PATH, ...FROM_TO, ...ON_FD, ...Object.keys(split)].map(nameOf).filter((name) => name !== "open"))
        replace(
          of,
          n,
          (node) =>
            (...args) =>
              isPrinted(args[0]) ? node(...args) : refuse(`${prefix}.${n}`),
        )
      replace(
        of,
        "open",
        (node) =>
          (...args) =>
            forWriting(args[1]) ? refuse(`${prefix}.open`) : node(...args),
      )
    }
    replace(fs, "createWriteStream", () => () => refuse("fs.createWriteStream"))
    for (const n of COMMANDS)
      replace(childProcess, n, (node) => (...args) => {
        write({ call: nameOf(n), paths: [], command: String(args[0]) })
        return node(...args)
      })
    for (const n of COMMANDS_LATER) replace(childProcess, n, () => () => refuse(`child_process.${n}`))
    inPlace = wrappers
    // What a module imported by name follows the object from here.
    syncBuiltinESMExports()
  }

  let answer: unknown
  let threw: Run["threw"]
  try {
    replaceAll()
    try {
      answer = program()
    } catch (error) {
      threw = { error }
    }
  } finally {
    over = true
    inPlace = new Map()
    for (const back of undo) back()
    syncBuiltinESMExports()
  }
  return { seen, killed, refused, answer, threw }
}
