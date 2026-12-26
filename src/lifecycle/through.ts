// A service as the actors are handed it: each call of one of its functions
// goes through the stage, whoever makes it and however deep it sits. The real
// service is what runs, as its own `this`, so private fields and frozen
// objects work, and what a project builds over the wrapped one stays shared.
import { isPromise } from "node:util/types"
import type { OrderStage } from "./stage.ts"
import type { Stage } from "./verdict.ts"

type Fn = (...args: ReadonlyArray<unknown>) => unknown

/** A class, the language's or a project's: made with `new`, never called, so it is handed on as it is. Its `prototype` cannot be written. */
const isClass = (f: object) => Object.getOwnPropertyDescriptor(f, "prototype")?.writable === false

export const throughOf = (stage: OrderStage): Stage["through"] => {
  /** `value` wrapped, `self` the object it was read from. */
  const wrap = (label: string, value: unknown, self?: object): unknown => {
    if (typeof value === "function" && isClass(value)) return value
    const program = stage.library?.program(stage, label, value)
    if (program !== undefined) return program
    if (typeof value === "function") return proxied(label, value, self)
    if (typeof value === "object" && value !== null && stage.library?.whole(value) === true) return value
    return typeof value === "object" && value !== null && !Array.isArray(value) && !isPromise(value) ? proxied(label, value) : value
  }

  const proxied = (label: string, real: object, self?: object): object => {
    // Each part wrapped once, so it is the same on every read of it.
    const parts = new Map<string, { readonly real: unknown; readonly wrapped: unknown }>()
    const part = (key: string | symbol): unknown => {
      const value: unknown = Reflect.get(real, key, real)
      if (typeof key === "symbol") return typeof value === "function" ? (value.bind(real) as unknown) : value
      const kept = parts.get(key)
      if (kept !== undefined && kept.real === value) return kept.wrapped
      const wrapped = wrap(`${label}.${key}`, value, real)
      parts.set(key, { real: value, wrapped })
      return wrapped
    }
    // Over a stand-in with no fields that cannot change, never over `real`: a proxy of a frozen object must answer its very fields.
    return new Proxy(typeof real === "function" ? () => {} : {}, {
      apply: (_, caller: unknown, args) => stage.call(label, () => Reflect.apply(real as Fn, self ?? caller, args)),
      get: (_, key) => part(key),
      set: (_, key, value) => Reflect.set(real, key, value, real),
      has: (_, key) => Reflect.has(real, key),
      deleteProperty: (_, key) => Reflect.deleteProperty(real, key),
      defineProperty: (_, key, to) => Reflect.defineProperty(real, key, to),
      getPrototypeOf: () => Reflect.getPrototypeOf(real),
      ownKeys: () => Reflect.ownKeys(real),
      getOwnPropertyDescriptor: (_, key) => {
        const own = Reflect.getOwnPropertyDescriptor(real, key)
        return own && { value: part(key), enumerable: own.enumerable === true, configurable: true, writable: true }
      },
    })
  }
  return <S extends object>(name: string, service: S) => {
    const wrapped = wrap(name, service)
    // Handed on as it is, its calls would go unseen, and the search could still end `explored`.
    if (wrapped === service)
      throw new TypeError(
        `\`through\` cannot wrap ${name}, which is ${typeof service === "function" ? "a class: wrap an object made of it, or one that holds its functions" : "no object with functions of its own: wrap each service it holds"}`,
      )
    return wrapped as S
  }
}
