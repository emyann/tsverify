# Trial: once Forget has cleared the cookie, no answer of the api sets it again

**The sentence does not hold.** A read already under way when Forget is answered sets the cookie again when its own answer comes.
The search came back `broken`, on the code as it is. No source was changed.

## The order that breaks it

1. The board sends `GET /api/daemon?include=quota` with the cookie. `callerGate` judges the token live, and the read waits on the harness.
2. The person presses Forget. `DELETE /api/session` answers 200 and clears the cookie.
3. The harness answers the read. `callerGate` goes on after `await next()` (`apps/api/src/caller/caller.ts`) and calls `setCookie` with the
   token the request carried when it left, kept for thirty days. Nothing there knows of the Forget.

The browser is signed in again, with a token that is still live, since Forget retires no token. `cookieRenewed` decides from the
method, where the token came from and the kind of caller, so its proved contract does not cover this: it speaks of one request, not two.

By reading, not by running: every slow `GET` the person's cookie signs in goes through the same lines, so the quota read is one case
of several. The board polls this one (`apps/web/src/lib/api/quota.ts`). `ForgetToken.tsx` reloads its page after the Forget, which may
drop that tab's own late answers, but not another open tab's, nor one that arrives before the reload.

## The last report of the search, word for word

```text
NotExplored: broken, with 1 forced switch: GET /api/daemon?include=quota answered 200 and set the cookie again after Forget had cleared it
  1. board starts, calls harness.quota  (forget could go)
  2. forget starts  (forced; board could go)
  3. board goes on from harness.quota
  tried: 3 orders, 2 with no forced switch, 1 with 1 forced switch; 8 steps (299 ms)
  limits: 1 forced switch, 10000 orders, 60000 ms, 100000 steps an order, patience 5000 ms
```

## The command

From `apps/api`:

```sh
npx vitest run test/forget-cookie.test.ts
```

It exits 1, and will until the source is fixed: **the new test leaves the api's suite red**. I did not loosen or skip it.

## What the skill asks to be reported

- **Verdict**: `broken`. The order can happen in production, so by the skill's reading the code is wrong, not the world.
- **Sentence**: once Settings' Forget has cleared a person's cookie, no answer of the api sets that cookie again.
- **Actors**: `board`, the read above, and `forget`, `DELETE /api/session`. Both go through the real app (`appOf`), with its real gate,
  handlers and quota asker.
- **Scenario**: one browser holding a live token of the person's. It sends the cookie it holds as each request leaves, and applies each
  answer's `Set-Cookie` in the order the answers come. A read that leaves after the Forget carries no token and is refused 401.
- **Tried**: 3 orders, at most 1 forced switch. The search stops at its first broken order. Both orders with no forced switch were clean.
- **Waits**: the ask of the harness's quota is wrapped and answers by a promise; step 3 `goes on from harness.quota`, so it waits in the
  world as it does in production. There was no `taken to wait` line.
- **Waits not wrapped**: those inside the app: the runtime's `runPromise`, `placeFor`, the token's lookup, the asker's own time limit
  (raised to 60 s, never reached). Orders around those are untried.
- **Seen broken, and seen clean**: broken on the real code, with nothing planted. As a control, a temporary copy in which the read was
  signed in by a bearer, which renews nothing, came back `explored` over 3 orders. The copy is deleted.
- **Left out**: other reads, watches and streams; a refused read; two tabs; a real browser and a real socket, so "the order the answers
  come" is the order the app resolves them. Also `POST /api/session` and `POST /api/links/claim`, which set the cookie too: one under
  way during a Forget was not searched, and a sign-in the person makes after it breaks the sentence's letter on purpose.
- **A kill** was not searched: Forget writes nothing to the store.
- The search is **experimental**: its functions and types may change in any release.

## Checks on the new file

Typecheck, lint and format pass on it, as do the api's layout, harness and source tests, four guard files (`test-rules`, `comments`,
`suite`, `test-kit`) and the orchestrator's `words` test. The whole suite was not run.

**Network**: my first run used `npx`, and npm printed its "new version available" notice, so npm itself probably asked its registry for
its version. Every later run called the installed binaries directly. The tests reach no network. To keep npm quiet, set
`npm_config_update_notifier=false` before the command above.
