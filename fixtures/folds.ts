// Folds the proof side reads exactly: the count of a filter, shared by a `.flatMap` of at most one element each and by
// the count of a prefix; a first index, by `.findIndex` and by a guarded `.every`; and a fold read inside another.
// `test/folds.test.ts` asks each, runs each, and plants a bug in each.
import { contract, invariant } from "../src/contract.ts"

/** How many are positive, counted by a `.flatMap` of none or one each. */
export function countByFlatMap(xs: ReadonlyArray<bigint>): number {
  return xs.flatMap((x) => (x > 0n ? [x] : [])).length
}
export const countedByFlatMap = contract(countByFlatMap, {
  ensures: { counted: ({ input: [xs], output }) => output === xs.filter((x) => x > 0n).length },
})

/** How many are positive, counted by a `.filter`. */
export function countByFilter(xs: ReadonlyArray<bigint>): number {
  return xs.filter((y) => y > 0n).length
}
export const countedByFilter = contract(countByFilter, {
  ensures: { counted: ({ input: [xs], output }) => output === xs.filter((x) => x > 0n).length },
})

/** How many are positive, counted by a loop: its count, at each step, that of the elements gone through. */
export function countByLoop(xs: ReadonlyArray<bigint>): number {
  let n = 0
  for (const x of xs) {
    invariant((i) => n === xs.slice(0, i).flatMap((y) => (y > 0n ? [y] : [])).length)
    if (x > 0n) n += 1
  }
  return n
}
export const countedByLoop = contract(countByLoop, {
  ensures: { counted: ({ input: [xs], output }) => output === xs.filter((x) => x > 0n).length },
})

/** Each string where it first stands: none before it is the same. */
export function firstsOf(xs: ReadonlyArray<string>): Array<string> {
  return xs.flatMap((x, i) => (xs.every((y, j) => j >= i || y !== x) ? [x] : []))
}
export const firsts = contract(firstsOf, {
  ensures: { everyOneListed: ({ input: [xs], output }) => xs.every((x) => output.includes(x)) },
})

/** Where `s` first stands, or -1. */
export function findFirst(xs: ReadonlyArray<string>, s: string): number {
  return xs.findIndex((x) => x === s)
}
export const firstAt = contract(findFirst, {
  ensures: {
    missing: ({ input: [xs, s], output }) => (output === -1) === !xs.includes(s),
    first: ({ input: [xs, s], output }) => output === -1 || (xs.at(output) === s && xs.every((y, j) => j >= output || y !== s)),
  },
})

/** Each string where it first stands, found by `.findIndex`. */
export function firstsByIndexOf(xs: ReadonlyArray<string>): Array<string> {
  return xs.flatMap((x, i) => (xs.findIndex((y) => y === x) === i ? [x] : []))
}
export const firstsByIndex = contract(firstsByIndexOf, {
  ensures: { everyOneListed: ({ input: [xs], output }) => xs.every((x) => output.includes(x)) },
})

/** A setting, the group it is listed under (null for none), and whether it was changed. */
export interface Setting {
  readonly name: string
  readonly group: string | null
  readonly changed: boolean
}

/** A heading: its group, and the names of its settings shown. */
export interface Heading {
  readonly group: string | null
  readonly names: ReadonlyArray<string>
}

/**
 * A heading for each group, in the order the settings first name it, then one for the settings of no group: the names
 * of its settings shown (all of them, or the changed ones where some changed), and no heading with none.
 */
export function headingsOf(settings: ReadonlyArray<Setting>, show: "changed" | "all"): Array<Heading> {
  const everyOne = show === "all" || !settings.some((s) => s.changed)
  const heading = (group: string | null): Array<Heading> => {
    const names = settings.flatMap((s) => (s.group === group && (everyOne || s.changed) ? [s.name] : []))
    return names.length > 0 ? [{ group, names }] : []
  }
  const groups = settings.flatMap((s, i) => (s.group !== null && settings.every((t, j) => j >= i || t.group !== s.group) ? [s.group] : []))
  return [...groups.flatMap((group) => heading(group)), ...heading(null)]
}
export const headings = contract(headingsOf, {
  ensures: { noEmptyHeading: ({ output }) => output.every((h) => h.names.length > 0) },
})

/** Not a law that holds: a count by one predicate said equal to a count by another. Never proved. */
export const countedByAnother = contract(countByFlatMap, {
  ensures: { counted: ({ input: [xs], output }) => output === xs.filter((x) => x >= 0n).length },
})

/**
 * Whether each element before `k` is less than itself plus one: an addition exact where an element is 1 or 2, which only
 * those before `k` are, and which JavaScript runs only there.
 */
export function risingBelow(xs: ReadonlyArray<number>, k: number): boolean {
  return xs.every((y, j) => j >= k || y + 1 > y)
}
export const addedBelow = contract(risingBelow, {
  requires: ({ input: [xs, k] }) => xs.every((y, j) => j >= k || y === 1 || y === 2),
  ensures: { always: ({ output }) => output },
})

/** The strings that stand once: a filter's count read inside another filter's callback. */
export function onceOf(xs: ReadonlyArray<string>): Array<string> {
  return xs.filter((x) => xs.filter((y) => y === x).length === 1)
}
export const once = contract(onceOf, {
  ensures: { eachOnce: ({ input: [xs], output }) => output.every((x) => xs.filter((z) => z === x).length === 1) },
})

/** Not a law that holds: a bound read of the element, `j >= y.length`, read as a first index of the whole. Never proved. */
export function shortAt(xs: ReadonlyArray<string>): boolean {
  return xs.every((y, j) => j >= y.length || j < 0)
}
export const boundOfTheElement = contract(shortAt, {
  ensures: { firstOnly: ({ input: [xs], output }) => output === (xs.at(0) === undefined || xs.at(0) === "") },
})

/** Not a law that holds: a slice from 1 counted as the whole array. Never proved. */
export function countFromOne(xs: ReadonlyArray<bigint>): number {
  return xs.slice(1).filter((x) => x > 0n).length
}
export const countedFromOne = contract(countFromOne, {
  ensures: { counted: ({ input: [xs], output }) => output === xs.filter((x) => x > 0n).length },
})
