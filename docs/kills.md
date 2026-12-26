# Kills between two writes

> **Experimental.** A world of kills written blind, by an agent that did not know the bug, is not yet shown to find one: the
> one trial of worlds written blind, which blind-trial.md tells, had no kill bug. A clean search is no proof. And the functions
> and types on this page may change in any release: joining the kills to [the orders of actors' steps](lifecycle.md) may
> change this shape.

Some bugs need no second actor, only a process that dies between two writes. `exploreKills`, from
`@emyann/tsverify/lifecycle`, runs your real code on real files, killed before each write it makes. After each kill it runs
your recovery, then asks whether an invariant still holds. It is called from your own tests, under Node's runner or
Vitest, and needs nothing more to install.

It is no part of what `npx tsverify` runs, and its word for a clean search is `explored`, never `proved`: it says what was
tried, and nothing of the rest.

## A bug in a kill

A site is replaced by building the new one beside it, removing the old one and renaming the new one into its place. What
runs at the next start puts right a replacement that was cut short:

<!-- file: src/site.ts -->
```ts
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"

export const publish = (root: string, page: string) => {
  mkdirSync(`${root}/next`)
  writeFileSync(`${root}/next/index.html`, page)
  rmSync(`${root}/site`, { recursive: true })
  renameSync(`${root}/next`, `${root}/site`)
}

export const repair = (root: string) => {
  if (!existsSync(`${root}/site`)) renameSync(`${root}/next`, `${root}/site`)
  rmSync(`${root}/next`, { recursive: true, force: true })
}
```

The test builds a **world**: the program a kill cuts, the recovery, and the invariant.

<!-- file: test/site.test.ts -->
```ts
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { test } from "node:test"
import { exploreKills } from "@emyann/tsverify/lifecycle"
import { publish, repair } from "../src/site.ts"

test("a site is never lost, wherever its replacement is killed", async () => {
  await exploreKills(() => {
    // Built afresh for each kill, in a folder of its own.
    const root = mkdtempSync(`${tmpdir()}/site-`)
    mkdirSync(`${root}/site`)
    writeFileSync(`${root}/site/index.html`, "old")
    return {
      program: () => publish(root, "new"),
      recovery: () => repair(root),
      // Asked once the recovery is over: the violation in words, or null.
      invariant: () => (existsSync(`${root}/site/index.html`) ? null : "the site has no page"),
      close: () => rmSync(root, { recursive: true }),
    }
  })
})
```

<!-- shows, exits 1 -->
```text
$ node test/site.test.ts
NotExplored: broken, the program killed before its write 5, rmdir site: the site has no page
  The writes made before the kill:
  1. mkdir next
  2. open next/index.html
  3. writeFile next/index.html
  4. unlink site/index.html
  tried: 6 kills of 7 (6 ms)
  limits: 10000 kills, 60000 ms
```

A recursive removal is one call and many writes. Killed after the page is gone and before its folder is, the program leaves
an empty `site`. The recovery takes that for the old site, and drops the new one.

The fix is to put the old site aside by a rename, which is one write, and to remove it last:

<!-- file: src/site.ts -->
```ts
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs"

export const publish = (root: string, page: string) => {
  mkdirSync(`${root}/next`)
  writeFileSync(`${root}/next/index.html`, page)
  renameSync(`${root}/site`, `${root}/old`)
  renameSync(`${root}/next`, `${root}/site`)
  rmSync(`${root}/old`, { recursive: true })
}

export const repair = (root: string) => {
  if (!existsSync(`${root}/site`)) renameSync(`${root}/next`, `${root}/site`)
  rmSync(`${root}/next`, { recursive: true, force: true })
  rmSync(`${root}/old`, { recursive: true, force: true })
}
```

<!-- shows -->
```text
$ node test/site.test.ts
explored: no kill tried breaks the invariant, which is no proof that none does
  The writes seen. One the program makes that is not here was not cut:
  1. mkdir next
  2. open next/index.html
  3. writeFile next/index.html
  4. rename site -> old
  5. rename next -> site
  6. unlink old/index.html
  7. rmdir old
  tried: 8 kills of 8 (7 ms)
  limits: 10000 kills, 60000 ms
```

**Read the list of writes against your program.** A write that is not in it was not cut, and nothing else in the report
can say so.

## What a write is

The program first runs whole, which is the kill after its last write. It then runs once for each write, in a fresh world. A
kill is an error thrown from the write and from every write after it, so a program that catches it still writes nothing
more.

Most functions of `node:fs` that write are one write each. These are several, with a kill between any two:

| Call | Its writes |
| --- | --- |
| `writeFileSync`, `appendFileSync` | `open`, where that empties or creates the file, then the bytes |
| `copyFileSync` | `open`, then the bytes |
| `mkdirSync`, recursive | one for each folder that is missing |
| `rmSync` and `rmdirSync`, recursive | one for each entry, deepest first |
| `cpSync` | one for each entry |

`openSync` is a write only where it empties or creates the file. So a file overwritten in place is found: between its
opening and its bytes, it is empty.

`execSync`, `execFileSync` and `spawnSync` are one write each, even where the command only reads. The report names them: a
kill comes before or after a command, never inside it.

## What the search does not see

**Refused by name**, since they answer before their write is made. The search rejects, whatever the program does with the
error:

- the functions of `node:fs/promises`, and those of `node:fs` that take a callback, where they write;
- `createWriteStream`;
- `spawn`, `exec`, `execFile` and `fork`;
- a program that answers a promise. The search kills synchronous code alone.

**Not seen at all**, so a program that writes only by one of these ends `empty`. One that also makes a write the search sees
can end `explored`, and the report cannot say what is missing:

- a database, `node:sqlite` among them, a worker, a native addon, `new fs.WriteStream`;
- what a command writes;
- what the program leaves for a timer or a promise to do later;
- a function taken out of `fs` before the search, as `const { writeFileSync } = require("node:fs")` does at the top of a
  file. An `import { writeFileSync } from "node:fs"` is seen.

**Cut less finely than a real kill could:**

- one entry of a recursive copy, or one large write, is a single write;
- a recursive removal goes in one order of its entries, which may not be the order Node takes. It raises the errors of
  `unlinkSync` and `rmdirSync`, and does not retry;
- a write that was made is taken to have reached the disk;
- the recovery itself is not killed.

**A kill here is not a process that died:**

- Memory, open files and the process id outlive it. So the recovery has to build what it needs afresh, and a lock file that
  holds this process's id looks alive.
- The program's `catch` and `finally` blocks still run, though they can write nothing.
- A program that retries a write for ever never ends.

While the program runs, and only then, the functions of `node:fs` and `node:child_process` are replaced in the whole
process. The program is synchronous, so no other test runs in that time, and they are put back however it ends. The setup,
the recovery, the invariant and `close` may be async, and run on Node's own functions.

## What it answers

`exploreKills` resolves only when the search is `explored`, and prints its report with `console.log`. On every other
verdict it rejects with a `NotExplored`, so a test fails without reading anything: its message is the report, and its
`verdict` holds the same as data, with `search` set to `"kills"`.

| Verdict | What it means | What to do |
| --- | --- | --- |
| `explored` | Every kill before a write the search saw was tried, and none broke the invariant. No proof. | Read the list of writes against the program. |
| `broken` | A kill broke the invariant, or the recovery after it threw. The search stops at the first. | It names the write the kill came before, and those made. If nothing was cut, the program or the world is wrong without any kill. |
| `cut-short` | `kills` or `ms` ran out first. It says how many kills were left. | Raise the limit, or make the world smaller. |
| `empty` | The search saw no write, so nothing was checked. | See [what it does not see](#what-the-search-does-not-see). |
| `unrepeatable` | The program run again made other calls than before. | Build the same world each time, and keep clocks and random numbers fixed. A temporary name may differ. |

Where the setup, the invariant, `close`, or the program run whole throws, that is a fault of the world and no verdict: the
call rejects with an `Error` that says which, its `cause` the error thrown.

## The limits

```ts
await exploreKills(setup, { kills: 10_000, ms: 60_000 }) // the defaults
```

Both are looked at between two kills, so neither can stop a program that never ends. The run of the whole program counts as
a kill. Your runner has a limit of its own for a test, 5 seconds in Vitest and Jest: raise it for a long search, or lower
`ms` below it.

## On a real bug

The search was run once on a bug that Nemia, an agent runtime, had and fixed. Before a held session starts again, the host
makes its config folder anew, and that folder holds the only copy of the conversation. The program and the recovery are both
that real function, on real files. The invariant is that the folder still holds the conversation whole. The world was
written by someone who knew the bug.

| Nemia's commit | Verdict | Writes | Kills tried | Search | Whole run | Peak memory |
| --- | --- | --- | --- | --- | --- | --- |
| `967f7a69f6`, before the fix | `broken` | 21 | 16 | 40 ms | 1.3 s | 215 MB |
| `e879bdedba`, after it | `explored` | 23 | 24 | 79 ms | 1.0 s | 178 MB |

Before the fix, the kill came before write 15, the `rmdir` of the old folder's `subagents`: the file beside the transcript
was already removed there, and the next start did not bring it back. This was measured on 26 December 2026, with Node
24.16.0 and Vitest 5.1.2, through the packed package. The whole run is Vitest's, and the memory that of its largest process.

This entry is tested under Node's own runner. Under Vitest, only that case and one small program that imports from `node:fs`
by name were run. Jest is not tried.
