/**
 * Settings' Forget beside a read under way: once `DELETE /api/session` has cleared the board's cookie in a browser, no answer of the api
 * sets it there again. A world of tsverify's (`exploreOrders`): the real app, two requests of one browser, run in the orders their waits
 * allow. A clean search proves nothing: it says what was tried.
 *
 * The browser is a stand-in: a jar of one cookie, sent as a request leaves and written as an answer's headers arrive. The network waits
 * both ways, and so does Claude Code, asked for the plan's usage by the read the board's frame makes on every page
 * (`GET /api/daemon?include=quota`), through the api's own asker (`makeQuota`). The engine and the place are the stand-ins of every test.
 */
import { PERSON_TOKEN, root } from './harness.ts';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { exploreOrders } from '@emyann/tsverify/lifecycle';
import { Layer } from 'effect';
import { type HarnessQuota, storeConfigLayer } from 'agent-orchestrator';
import { testPlace } from 'agent-orchestrator/testing';
import { testEngine } from 'agent-runtime/testing';
import { TOKEN_COOKIE } from 'objects';
import { appOf, liveOf } from '../src/app.ts';
import { makeQuota, QuotaAsker } from '../src/gauges/quota.ts';
import { Engine } from '../src/store.ts';

/** The board's address, which the harness adds no token to. */
const BOARD = 'http://127.0.0.1:8787';

/** What Claude Code answers for the plan's usage. */
const USAGE: HarnessQuota = {
  kind: 'windows',
  limits: [{ key: 'five_hour', usedPercentage: 38, resetsAt: null }],
  subscription: 'max',
};

/** The token a `Set-Cookie` leaves in a browser: `''` where it clears the cookie, undefined where the answer sets none. */
const cookieSet = (res: Response) => {
  const said = res.headers.get('set-cookie');
  if (said === null) return undefined;
  const [pair = '', ...attributes] = said.split(';').map((part) => part.trim());
  assert.ok(pair.startsWith(`${TOKEN_COOKIE}=`), said);
  return attributes.some((a) => a.toLowerCase() === 'max-age=0') ? '' : pair.slice(TOKEN_COOKIE.length + 1);
};

test("once Forget has cleared a browser's cookie, no answer of the api sets it again", async () => {
  await exploreOrders(({ through }) => {
    const claude = through('claude', { usage: async () => USAGE });
    const network = through('network', { carries: async (_what: string) => {}, brings: async (_what: string) => {} });
    const ask = makeQuota();
    const { app, runtime } = appOf(
      Layer.mergeAll(
        liveOf(),
        Engine.over(testEngine().layer),
        testPlace().layer,
        storeConfigLayer({ ...process.env, WF_ROOT: root }),
        QuotaAsker.layer((opts) => ask({ ...opts, ask: claude.usage })),
      ),
    );
    const browser = { cookie: PERSON_TOKEN, forgotten: false, broken: false, log: [] as string[] };
    const sent = async (method: 'GET' | 'DELETE', url: string) => {
      const what = `${method} ${url}`;
      const held = browser.cookie;
      const headers = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
      browser.log.push(`${what} leaves ${held === '' ? 'with no cookie' : 'with the cookie'}`);
      await network.carries(what);
      const res = await app.request(`${BOARD}${url}`, {
        method,
        headers: held === '' ? headers : { ...headers, cookie: `${TOKEN_COOKIE}=${held}` },
      });
      browser.log.push(`the api answered ${what} ${res.status}`);
      await network.brings(what);
      const set = cookieSet(res);
      if (set !== undefined) {
        browser.cookie = set;
        browser.log.push(`its answer ${set === '' ? 'clears' : 'sets'} the cookie`);
        if (set !== '' && browser.forgotten) browser.broken = true;
      }
      return { status: res.status, held: held !== '' };
    };
    return {
      actors: {
        read: () => sent('GET', '/api/daemon?include=quota'),
        forget: async () => {
          const { status } = await sent('DELETE', '/api/session');
          assert.equal(browser.cookie, '', 'Forget cleared the cookie');
          browser.forgotten = true;
          return status;
        },
      },
      invariant: (ended) => {
        for (const actor of ['read', 'forget'] as const) if (!ended(actor).ok) return `${actor} failed: ${String(ended(actor).error)}`;
        const read = ended('read').value as { status: number; held: boolean };
        if (read.status !== (read.held ? 200 : 401)) return `the read answered ${read.status}`;
        if (ended('forget').value !== 200) return `Forget answered ${String(ended('forget').value)}`;
        return browser.broken ? `the cookie Forget cleared was set again: ${browser.log.join('; ')}` : null;
      },
      close: () => runtime.dispose(),
    };
  });
});
