// The entry `@emyann/tsverify/lifecycle`: real code run in the orders its
// actors' steps can take. Experimental (docs/lifecycle.md). It runs the
// project's code, so nothing of the verifier imports it, nor it the verifier.
export { exploreOrders } from "./orders.ts"
export { NotExplored } from "./verdict.ts"
export type { Ended, Explored, Limits, Setup, Stage, Step, Trace, Tried, Verdict, World } from "./verdict.ts"
