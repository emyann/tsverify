# Trial: Forget and the board's cookie

> Once Settings' Forget has cleared a person's cookie, no answer of the api sets that cookie again.

**The sentence does not hold.** The world came back `broken`. A read that left the browser before Forget, and is answered after it, sets the cookie again, for 30 more days. The browser is then signed in with the token it was told to forget.

## Why

`callerGate` (`apps/api/src/caller/caller.ts:150`) judges the request's cookie, waits for the whole handler (`await next()`), and then renews the cookie **the request carried**. A `GET` by the person's cookie always renews (`cookieRenewed`). Nothing on the server records that Forget came in between: `DELETE /api/session` only sends a clearing `Set-Cookie`, and the token itself stays valid.

`contracts/cookie-renewal.contract.ts` does not cover this: its laws each speak of one request, and this takes two.

## The last report of the search, word for word

```text
NotExplored: broken, with 1 forced switch: the cookie Forget cleared was set again: GET /api/daemon?include=quota leaves with the cookie; DELETE /api/session leaves with the cookie; the api answered DELETE /api/session 200; its answer clears the cookie; the api answered GET /api/daemon?include=quota 200; its answer sets the cookie
  1. read starts, calls network.carries  (forget could go)
  2. forget starts, calls network.carries  (forced; read could go)
  3. forget goes on from network.carries, calls network.brings  (read could go)
  4. forget goes on from network.brings  (read could go)
  5. read goes on from network.carries, calls claude.usage
  6. read goes on from claude.usage, calls network.brings
  7. read goes on from network.brings
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 20 steps (127 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

## The command

From `apps/api`:

```sh
npx vitest run test/forgotten-cookie.test.ts
```

It exits 1. **The test is left failing on purpose**, so `npm test` is red in `apps/api` until the code is fixed. The source is unchanged.

## What the skill asks to report

- **Can the order happen in production?** By my reading of the code, yes; I did not reproduce it in a real browser. The read is `GET /api/daemon?include=quota`, which the machine bar in the board's frame asks for every minute, and which can wait up to 2 s on Claude Code. Any other `GET` by the cookie renews the same way. Forget reloads its own tab, which should abort that tab's reads, so the likelier case is another open tab.
- **Actors:** `read`, that `GET`; and `forget`, `DELETE /api/session`. Both come from one browser.
- **Scenario:** the browser holds a live token of the person's, so both requests can pass the gate.
- **Tried:** 3 orders, 2 with no forced switch and 1 with one, which broke. One forced switch was allowed. The search stops at the first break, so later orders were not tried.
- **Waits:** the network each way and the ask to Claude Code are wrapped and answer with a promise. The trace has a step that `goes on from` each of `network.carries`, `claude.usage` and `network.brings`. The report has no `taken to wait` line.
- **Not wrapped:** the api's own `runPromise` calls and middleware `await`s. In this world they wait on nothing outside the process, but other requests can run at them, and orders around them are untried.
- **What is real:** the app with its middleware, gate and handlers, the token store, and the quota asker (`makeQuota`). **Stand-ins:** the browser (a one-cookie jar), the network, Claude Code's answer, the engine and the place.
- **Two variants, run once and not kept:**
  - With a network that never waits, it still broke: `read` was held at `claude.usage` while Forget was answered whole. So the api's own wait is enough, with no answers crossing on the network.
  - With the read signed in by a bearer, which never renews, it was `explored` (7 orders, up to 1 forced switch). So the renewal is what breaks the sentence.
- **Left out:** a sign-in (`POST /api/session`) or a first-visit link's claim still under way when Forget is pressed, both of which also set the cookie; watches and streams; several reads at once; a crash; a second api process.
- **The search is experimental**, by tsverify's own word.
