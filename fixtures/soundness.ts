// Wrong verdicts the verifier once gave, kept so it never gives them
// again; `test/soundness.test.ts` asks each.
import { computation, contract } from "../src/contract.ts"

/** An operation that returns a plain promise, which may reject with anything. */
interface Counter {
  readonly next: () => Promise<bigint>
}
export const readNext = async (counter: Counter): Promise<bigint> => await counter.next()
/** Once proved: a plain `Promise` was read as one that never rejects. */
export const alwaysSucceeds = computation<{ counter: Counter }>()(readNext, {
  ensures: { succeeds: ({ output }) => output._tag === "Success" },
})

/** The number itself. */
export const same = (x: number): number => x
/**
 * True of every double: none lies between 1 and the next double up. Once refuted with `1`, a model of the proof side,
 * where a number is any real, taken for an input.
 */
export const noneBetween = contract(same, {
  ensures: { notBetweenTwoDoubles: ({ output }) => !(1 < output && output < 1.0000000000000002) },
})

/** A copy of `a` with 1n set at index 3. */
export function grow(a: ReadonlyArray<bigint>): Array<bigint> {
  const b = [...a]
  b[3] = 1n
  return b
}
/** Once proved: a write past the end was read as keeping the length, where JavaScript grows the array. */
export const growKeepsLength = contract(grow, { ensures: { sameLength: ({ input: [a], output }) => output.length === a.length } })

/** The second element's `v`, when there is one. */
export function second(a: ReadonlyArray<{ readonly v: bigint }>): bigint | undefined {
  const x = a[1]
  return x === undefined ? undefined : x.v
}
/** Once proved: an element borrowed at a literal index was read as there, past the end too. */
export const secondAlwaysThere = contract(second, { ensures: { always: ({ output }) => output !== undefined } })

/** `xs` with `x` appended, when `add`. */
export const appended = (xs: ReadonlyArray<string>, x: string, add: boolean): ReadonlyArray<string> => (add ? [...xs, x] : xs)
/**
 * Once inconsistent: a list grown past the search bound, merged with one it was not, was searched at the bound's length
 * only, so the element appended to a list already that long was never seen.
 */
export const appendedHoldsIt = contract(appended, {
  ensures: { holdsIt: ({ input: [, x, add], output }) => !add || output.includes(x) },
})

/** `xs` with `x` put first, when `add`. */
export const prepended = (xs: ReadonlyArray<string>, x: string, add: boolean): ReadonlyArray<string> => (add ? [x, ...xs] : xs)
/**
 * Once a false counterexample: the same merge, the last element of a list already as long as the search bound pushed
 * past it, and missed.
 */
export const prependedKeepsTheLast = contract(prepended, {
  ensures: { keepsTheLast: ({ input: [xs, , add], output }) => !add || xs.length === 0 || output.includes(xs.at(-1) ?? "") },
})

/** `xs` and then `ys`, joined by spreads: read part by part on the proof side. */
export const joinBoth = (xs: ReadonlyArray<bigint>, ys: ReadonlyArray<bigint>): ReadonlyArray<bigint> => [...xs, ...ys]
/** Not a law that holds: only `xs` is positive, and `ys` may hold `0n`. Never proved. */
export const joinedAllPositive = contract(joinBoth, {
  requires: ({ input: [xs] }) => xs.every((x) => x > 0n),
  ensures: { allPositive: ({ output }) => output.every((y) => y > 0n) },
})
/** A law that holds, read the same way: both parts are positive. */
export const joinedBothPositive = contract(joinBoth, {
  requires: ({ input: [xs, ys] }) => xs.every((x) => x > 0n) && ys.every((y) => y > 0n),
  ensures: { allPositive: ({ output }) => output.every((y) => y > 0n) && output.map((y) => y + 1n).every((y) => y > 1n) },
})

/** `x` put before `xs`: a part of one item, then a spread. */
export const putFirst = (x: bigint, xs: ReadonlyArray<bigint>): ReadonlyArray<bigint> => [x, ...xs]
/** Not a law that holds: every element is `x`, false once `xs` holds another. Never proved. */
export const putFirstAllSame = contract(putFirst, {
  ensures: { allSame: ({ input: [x], output }) => output.every((y) => y === x) },
})
/** Not a law that holds: a mapped element one past `x` is there, false of `[0n, 5n]`. Never proved. */
export const putFirstOnePast = contract(putFirst, {
  ensures: {
    onePast: ({ input: [x, xs], output }) => xs.length === 0 || output.map((y) => y + 0n).some((y) => y === x + 1n),
  },
})
