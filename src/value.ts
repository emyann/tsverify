// The symbolic values the verifier reasons about, and the one error it raises
// when a construct is outside the supported subset.
//
// A value mirrors JavaScript's, not TypeScript's: a `number` is NaN, an
// infinity or a finite value, a `bigint` an unbounded integer, `null` and
// `undefined` are values of their own, and a record or an array is built
// lazily, so a field the code never reads is never modeled (and never refused).
import ts from "typescript"
import type { Arith, Bool, Context, Seq } from "z3-solver"
import type { Table } from "./maps.ts"

export type Ctx = Context

/**
 * A JavaScript string as Z3 holds it. Z3 runs with the `bmp` encoding (`openZ3`), so a character is 16 bits, and a
 * string is the sequence of UTF-16 code units JavaScript's is: one character per code unit, a lone surrogate included,
 * and `.length` is Z3's length. Each code unit outside printable ASCII, and the backslash, is written in Z3's own escape,
 * `\u{…}`; a string handed to Z3 otherwise is read as its UTF-8 bytes.
 */
export const jsString = (z3: Ctx, s: string): Seq => {
  let text = ""
  for (let i = 0; i < s.length; i++) {
    const unit = s.charCodeAt(i)
    text += unit >= 0x20 && unit <= 0x7e && unit !== 0x5c ? s.charAt(i) : `\\u{${unit.toString(16)}}`
  }
  return z3.String.val(text)
}

/** A string Z3 gives back (`asString()`), as JavaScript's: each `\u{…}` escape the code unit it names. */
export const fromZ3String = (text: string): string =>
  text.replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, unit: string) => String.fromCharCode(Number.parseInt(unit, 16)))

export type FunctionNode = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration

/** A binding: evaluated the first time it is read, then kept. */
export type Thunk = () => Val
export type Env = ReadonlyMap<string, Thunk>

/** Names as a message lists them: `` `a`, `b` and `c` ``. */
export const listed = (names: ReadonlyArray<string>): string => {
  const quoted = names.map((n) => `\`${n}\``)
  return quoted.length < 2 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`
}

/** What `typeof` says of a value, the eight names JavaScript has. */
export const TYPE_NAMES = ["undefined", "object", "boolean", "number", "bigint", "string", "symbol", "function"] as const

/** The kinds of a primitive, by the tag a value of more than one kind holds (`mixed`). */
export const KIND = { bool: 0, str: 1, num: 2, bigint: 3 } as const

/** A list's keys, each once: their kind, and whether a key is one of them. */
export interface Keyed {
  readonly kind: "str" | "int" | "bool"
  readonly member: (k: Val) => Bool
}

export type Val =
  /**
   * A value of more than one primitive kind (`boolean | "unsigned"`): which it is (`tag`, of `KIND`), and its value in each
   * kind it may be. A read the type checker has narrowed to one kind reads that part (`narrowedKind` in `lower.ts`).
   */
  | { readonly kind: "mixed"; readonly tag: Arith; readonly parts: ReadonlyArray<{ readonly tag: number; readonly value: Val }> }
  /** An exact integer: a `bigint`, or a `number` known to be a whole count (an array's length). The two never mix. */
  | { readonly kind: "int"; readonly origin: "bigint" | "count"; readonly term: Arith }
  /**
   * A `number`: its class (`NUM.finite`, `NUM.nan`, `NUM.posInf`, `NUM.negInf`)
   * and, when finite, its value as a real, and whether it is `-0`. Every double is
   * such a value, so a law proved over them holds of every double; arithmetic is
   * read where it is exact (`exactly`).
   */
  | {
      readonly kind: "num"
      readonly cls: Arith
      readonly real: Arith
      /**
       * Where set, true exactly where `real` is a whole number, said in terms the solver reasons with: whether an input is
       * whole is a flag of its own, and a sum of two whole numbers is whole. Z3 does not prove that from `IsInt` of reals
       * (`isWhole`, in `ops.ts`).
       */
      readonly whole?: Bool
      /** Where set: the integer the value is, wherever it is whole. An index is read as it, never as `ToInt` of the real. */
      readonly int?: Arith
      /**
       * Where set, true exactly where the value is `-0`, which only `Object.is` tells from `0` of what the model reads;
       * where not, it is never `-0`. Whatever makes a number that may be `-0` says so: an input, a literal, a unary
       * minus, arithmetic, rounding (`isNegZero`, in `ops.ts`).
       */
      readonly negZero?: Bool
    }
  | { readonly kind: "bool"; readonly term: Bool }
  | { readonly kind: "str"; readonly term: Seq }
  | { readonly kind: "nullish"; readonly which: "null" | "undefined" }
  /** `null`, `undefined` or `value`; `value` means something only where neither flag holds. Never nested. */
  | {
      readonly kind: "maybe"
      readonly isNull: Bool
      readonly isUndefined: Bool
      readonly value: Val | undefined
    }
  /**
   * An object: a field is built on first read; `undefined` for a field its type does not have. `id`, when set,
   * names the value for an opaque call: two records with one id are the same value. `has`, when set, says whether
   * the object holds a key (an object the code built, whose keys are known); a spread of it is read through it.
   */
  | {
      readonly kind: "record"
      readonly field: (name: string) => Val | undefined
      readonly id?: string
      readonly has?: (name: string) => Bool | undefined
      /** Two paths' records merged, `cond ? a : b`: what each holds, for a read the type checker has narrowed. */
      readonly split?: { readonly cond: Bool; readonly a: Val; readonly b: Val }
      /**
       * Of a value the code is given, by its type: whether it declares a key and requires it (`true`), declares none of
       * that name (`false`), or makes it optional (`undefined`). What `in` reads where the code did not build it.
       */
      readonly declares?: (name: string) => boolean | undefined
      /**
       * Of a dictionary (a record keyed by any string, `Record<string, T>`): whether `key` is a key of its own, and the
       * value its entry holds there. A key it does not hold reads as `undefined`, or as `Object.prototype`'s member.
       */
      readonly entries?: (key: Val, at: unknown) => { readonly found: Bool; readonly value: Val }
      /**
       * Its own keys, in the order JavaScript lists them (`Object.keys`), and their values: of an object the code built
       * with no spread, and of a dictionary it is given. Of anything else they are not known.
       */
      readonly own?: () => { readonly keys: Val; readonly values: Val }
      /** Of a map the code built (a plain object it uses as a dictionary, a `Map`, a `Set`): its table (`maps.ts`). */
      readonly table?: Table
    }
  /**
   * An array: its length, and its element at an index (built on demand; may refuse). `size` is its length when
   * known exactly; `maxSize` bounds it, so a quantifier over it can be written out element by element. On the search
   * side an array with no `maxSize` is taken to be at most the bound long, as an input is (`symbolicOf`), and a reader
   * writes out `maxSize ?? bound` elements: so an array the code makes that may be longer must carry its `maxSize`.
   */
  | {
      readonly kind: "array"
      readonly length: Arith
      readonly elem: (i: Arith) => Val
      readonly id?: string
      readonly size?: number
      readonly maxSize?: number
      /**
       * Of a slice from the start (`xs.slice(0, e)`): the array it is a prefix of, and its end there. Its element `i` is
       * the term of that array's element `i`, so a fold of it is read as the same fold of that array, below `end`.
       */
      readonly prefixOf?: { readonly of: Extract<Val, { kind: "array" }>; readonly end: Arith }
      /**
       * Of an array the code joins of others (`[...xs, ...ys]`, and a `.map` of one): the arrays it is, one after
       * another, each from its place (`offset`). Element `offset + j` is element `j` of the part, so a `.some` or an
       * `.every` of it is read as one of each part (`arrayMethod`), each element the part's own term.
       */
      readonly parts?: ReadonlyArray<{ readonly offset: Arith; readonly part: Extract<Val, { kind: "array" }> }>
      /** Of an array a loop builds, as one pass sees it: what the pass pushed onto it, each under its branch (`exec.ts`). */
      readonly pushes?: {
        readonly base: Extract<Val, { kind: "array" }>
        readonly items: ReadonlyArray<{ readonly cond: Bool; readonly value: Val }>
      }
      /**
       * Of a list of keys, each once (a map's, listed; a `Set`'s elements; either sorted): their kind, and whether a key is
       * one of them. A loop over it that writes a map at its element is read key by key (`exec.ts`).
       */
      readonly keyed?: Keyed
    }
  /** A function value: its node and the bindings it closes over. */
  | { readonly kind: "fn"; readonly node: FunctionNode; readonly env: Env }
  /** A function the verifier models itself: a library's, or an operation's. */
  | {
      readonly kind: "builtin"
      readonly name: string
      readonly call: (args: ReadonlyArray<Val>, at: ts.Node) => Val
      /** Its identity, where it has one: a function the code is given, or one written with nothing of its scope in it. */
      readonly id?: string
      /** Why a call of it may change something, or `undefined` where it changes nothing. Left out, it changes nothing. */
      readonly effects?: () => string | undefined
    }
  /**
   * A computation not yet run: an Effect, a pending call of an async function or an operation. Running it from a
   * trace gives its outcome and the trace with its calls added; each run is a run of its own.
   */
  | { readonly kind: "comp"; readonly run: (trace: Val) => Ran }
  /**
   * A value of type `unknown`: passed along, stored, returned, never read but for what `typeof` says of it (`typeOf`,
   * one of JavaScript's eight names, made when first asked), where the code was given it. What else would read it (a
   * field, a comparison, its truth, `??`) is refused, since it may be anything, `undefined` included.
   */
  | {
      readonly kind: "opaque"
      readonly typeOf?: () => Extract<Val, { kind: "str" }>["term"]
      /** Whether it is an instance of a class the program declares, as `instanceof` asks: made when first asked. */
      readonly instanceOf?: (cls: ts.ClassLikeDeclaration, at: ts.Node) => Bool
      /**
       * The value read where the type checker has narrowed it to a type the verifier reads (`err` after `err instanceof
       * Missing`, or after a type predicate): any value of that type, the same each time, of the class `instanceof`
       * found. `undefined` where the type is none it reads.
       */
      readonly as?: (type: ts.Type, at: ts.Node) => Val | undefined
    }

/** A computation's end: its outcome (`{ _tag: "Success", value } | { _tag: "Failure", error }`) and the trace after it. */
export interface Ran {
  readonly outcome: Val
  readonly trace: Val
}

/** The classes of a `number`. */
export const NUM = { finite: 0, nan: 1, posInf: 2, negInf: 3 } as const

/**
 * A finite double's exact value as a fraction: every double is m * 2^k, so doubling it ends, after 1,074 steps at most.
 * Anything else is refused: doubling NaN, an infinity or a value that is not a number never ends.
 */
export const exactRational = (x: number): { numerator: bigint; denominator: bigint } => {
  if (typeof x !== "number" || !Number.isFinite(x)) throw new RangeError(`no exact fraction for ${typeof x === "number" ? x : typeof x}`)
  if (Number.isInteger(x)) return { numerator: BigInt(x), denominator: 1n }
  let v = x
  let d = 1n
  while (!Number.isInteger(v)) {
    v *= 2
    d *= 2n
  }
  return { numerator: BigInt(v), denominator: d }
}

/** A construct the verifier will not model. Never read as "true": the obligation is not discharged. */
export class Unsupported extends Error {
  readonly where: string | undefined
  constructor(reason: string, node?: ts.Node) {
    const where = node === undefined ? undefined : locate(node)
    super(where === undefined ? reason : `${where}: ${reason}`)
    this.name = "Unsupported"
    this.where = where
  }
}

export const locate = (node: ts.Node): string => {
  const sf = node.getSourceFile()
  const { line, character } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
  return `${sf.fileName}:${line + 1}:${character + 1}`
}

/** A thunk that runs once. */
export const lazy = (f: () => Val): Thunk => {
  let done: { v: Val } | undefined
  return () => (done ??= { v: f() }).v
}

/** A record whose fields are built on first read and kept. */
export const lazyRecord = (
  build: (name: string) => Val | undefined,
  id?: string,
  has?: (name: string) => Bool | undefined,
  split?: { readonly cond: Bool; readonly a: Val; readonly b: Val },
  declares?: (name: string) => boolean | undefined,
  entries?: (key: Val, at: unknown) => { readonly found: Bool; readonly value: Val },
): Val => {
  const memo = new Map<string, Val | undefined>()
  return {
    kind: "record",
    field: (name) => {
      if (!memo.has(name)) memo.set(name, build(name))
      return memo.get(name)
    },
    ...(id === undefined ? {} : { id }),
    ...(has === undefined ? {} : { has }),
    ...(split === undefined ? {} : { split }),
    ...(declares === undefined ? {} : { declares }),
    ...(entries === undefined ? {} : { entries }),
  }
}

export const UNDEFINED: Val = { kind: "nullish", which: "undefined" }

/**
 * A term's identity, as text: Z3 gives structurally equal terms of one context one id, but reuses the id of a term it
 * has freed, so the term is kept alive for as long as the process may compare its key.
 */
const kept: Array<{ id(): number }> = []
export const termId = (t: { id(): number }): string => {
  kept.push(t)
  return `t${t.id()}`
}

/**
 * An array's elements, each built once per index: an array made from another (a write, a merge of two paths, a push)
 * reads the other's elements, and without the memo each read would rebuild every array below it.
 */
export const memoElems = (elem: (i: Arith) => Val): ((i: Arith) => Val) => {
  const built = new Map<string, Val>()
  return (i) => {
    const key = termId(i)
    let v = built.get(key)
    if (v === undefined) {
      v = elem(i)
      built.set(key, v)
    }
    return v
  }
}

/** A value's identity for an opaque call: equal identities are equal values; `undefined` when it has none. */
export const identity = (v: Val): string | undefined => {
  switch (v.kind) {
    case "int":
    case "bool":
    case "str":
      return `${v.kind}#${termId(v.term)}`
    case "num":
      return `num(${termId(v.cls)},${termId(v.real)})`
    case "nullish":
      return v.which
    case "maybe": {
      const inner = v.value === undefined ? "none" : identity(v.value)
      return inner === undefined ? undefined : `maybe(${termId(v.isNull)},${termId(v.isUndefined)},${inner})`
    }
    case "record":
    case "array":
    case "builtin":
      return v.id
    case "fn":
    case "comp":
    case "opaque":
      return undefined
  }
}
