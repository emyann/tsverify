// What both searches do with a world's parts, and with their limits.

/** A limit as it was given: a whole number from `least`, or Infinity. */
export const limitOf = (name: string, limit: number, least: number): number => {
  if (!(Number.isInteger(limit) || limit === Infinity) || limit < least)
    throw new RangeError(`\`${name}\` is a whole number from ${least}, or Infinity: ${limit}`)
  return limit
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Runs a part of the world, and names it where it throws. */
export const asked = async <A>(part: string, when: string, run: () => A | Promise<A>): Promise<A> => {
  try {
    return await run()
  } catch (cause) {
    throw new Error(`${part} threw, ${when}: ${messageOf(cause)}`, { cause })
  }
}

/** What `judged` finds of a world, which is then closed. */
export const thenClosed = async <V>(judged: () => Promise<V | undefined>, close: () => Promise<unknown>): Promise<V | undefined> => {
  let verdict: V | undefined
  try {
    verdict = await judged()
  } catch (error) {
    // What was found first is what is told: a world already at fault may well not close.
    await close().catch(() => {})
    throw error
  }
  if (verdict === undefined) await close()
  else await close().catch(() => {})
  return verdict
}
