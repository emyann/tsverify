// The entry `@emyann/tsverify/lifecycle`: real code run in the orders its
// actors' steps can take (docs/lifecycle.md), or killed before each of its
// writes (docs/kills.md). Experimental. It runs the project's code, so nothing
// of the verifier imports it, nor it the verifier.
export { exploreKills } from "./kills.ts"
export { exploreOrders } from "./orders.ts"
export { NotExplored } from "./verdict.ts"
export type { Ended, Explored, Limits, Setup, Stage, Step, Trace, Tried, Verdict, World } from "./verdict.ts"
export type { KillLimits, KillSetup, KillsExplored, KillsTried, KillVerdict, KillWorld } from "./verdict.ts"
