# Trial: does Forget keep the cookie cleared?

**The sentence does not hold.** "Once Settings' Forget has cleared a person's cookie, no answer of the api sets that cookie again" is
broken by a read that is under way when Forget runs. The world is `apps/api/test/forget.test.ts`. It fails on the code as it is, and I
left it failing: the source is unchanged, and the invariant was not loosened to make it pass.

## The last report of the search

```text
NotExplored: broken, with 1 forced switch: board's answer set the cookie again after forget's had cleared it
  1. board starts, calls harness.quota  (forget could go)
  2. forget starts  (forced; board could go)
  3. board goes on from harness.quota
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 8 steps (120 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 200 ms
```

## The command

From `apps/api`:

```sh
npx vitest run test/forget.test.ts
```

It exits 1, with the report above as the failure's message.

## What happens

1. The board asks `GET /api/daemon?include=quota` with the person's cookie. `callerGate` accepts the token, and the route waits for the harness.
2. Forget sends `DELETE /api/session`. Its answer clears the cookie, and the browser drops it.
3. The harness answers. `callerGate` goes on after `await next()` and, because the *request* came with the person's cookie
   (`cookieRenewed`, `apps/api/src/server/renewal.ts`), sets that cookie again for its whole keeping, thirty days.

In a scratch run, the cookie set in step 3 was the same token, and the world's browser held it at the end. Forget does not retire the token
(its own text says so), so the browser would be signed in again. The existing contract, `cookie-renewal.contract.ts`, reads one request at
a time and cannot say this.

**Can production take this order?** From reading the code, yes. The board polls this route, and the route waits up to 2 seconds for the harness.
Any other `GET` by the cookie that is still unanswered when Forget runs goes through the same renewal. I did not check it in a real browser.
`ForgetToken.tsx` reloads its own page once Forget succeeds, which may drop that tab's open reads and narrow the window. It does nothing
for reads of another tab, or for an answer that arrives before the reload.

## What the skill asks to be reported

- **Actors**: `board`, the quota read; `forget`, Settings' Forget. Both are requests to the real app, through its real gate and routes.
- **Scenario**: one browser holding the person's live token, no quota held yet. The browser's jar is the world's: a request sends the cookie
  held as it is sent, and each answer's cookie is applied as the api gives it.
- **Tried**: 3 orders, at most 1 forced switch. The search stops at the first break, so this is not every order. No call was taken to wait
  (the report has no such line); patience was the default 200 ms.
- **The wait is wrapped, and waits**: the harness's answer to the quota is `harness.quota`, and steps go on from it. With the invariant
  returning `"look"` and each actor first in turn, `board` first was answered 200 and set the cookie, then `forget` cleared it;
  `forget` first cleared it, and `board`, then sending no cookie, was rightly answered 401.
- **Seen broken**: on the code as it is, nothing planted. As a contrast, the same world with the board's read signed in by a bearer token
  instead of the cookie came back `explored` (3 orders), so the break comes from the cookie's renewal. That is no proof of that variant.
- **A mistake on the way**: my first world was `broken` too, but wrongly. It let the board send the old cookie in a request begun after
  Forget had finished, which a browser would not do. The jar fixed that; the report above is from the corrected world.
- **Left out**:
  - the waits inside the gate and the app (Effect's `runPromise`, the web handler), which are not wrapped. The search does not step in there;
  - Effect fibers giving way by themselves. The app runs its handlers on its own runtime, so `exploreEffects`, which needs an actor's whole
    program inside `budgeted`, did not fit; I used `exploreOrders`;
  - the network: a request or an answer delayed on its way, so an old request arriving after Forget, or an old answer landing after it;
  - what happens inside the harness call. The real quota asker runs, but its ask is a stand-in in place of the engine's;
  - the page's reload, other tabs, other `GET`s, streams and kills;
  - a new sign-in (`POST /api/session`) or a claimed link after Forget. Both set the cookie because a person asks for it, so I did not
    count them against the sentence. Read literally, "no answer" would include them.
- **The search is experimental** (tsverify 0.11.0): its functions and types may change.

## Checks of the new file

The api's typecheck, and oxlint and oxfmt on the file, pass. So do the guards I ran that read test files (`test-rules`, `test-kit`,
`no-shipped-verifier`, `stand-ins`, `words` and others). I did not run the whole suite. With this file in it, the api's suite is red until
the race is fixed.
