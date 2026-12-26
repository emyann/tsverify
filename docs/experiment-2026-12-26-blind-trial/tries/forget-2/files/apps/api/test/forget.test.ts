/**
 * Settings' Forget against a read of the board still under way: once an answer of the api has cleared the person's cookie, no later
 * answer sets it again. A world of tsverify runs the api itself, its gate and its routes, in the orders the two requests' steps can take,
 * and notes each answer's cookie as the answer is given. The read is the board's poll of the quota, which waits for the harness. Both are
 * sent by one browser, whose jar gives a request the cookie it holds as the request is sent, so a read begun after Forget carries none.
 *
 * The verifier is imported here and not beside the gate: a file under `src/` may not import it
 * (`tools/guards/test/no-shipped-verifier.test.ts`).
 */
import { PERSON_TOKEN } from './harness.ts';
import { test } from 'vitest';
import { exploreOrders } from '@emyann/tsverify/lifecycle';
import { Layer } from 'effect';
import type { HarnessQuota } from 'agent-orchestrator';
import { testPlace } from 'agent-orchestrator/testing';
import { testEngine } from 'agent-runtime/testing';
import { TOKEN_COOKIE } from 'objects';
import { appOf, liveOf } from '../src/app.ts';
import { makeQuota, QuotaAsker } from '../src/gauges/quota.ts';
import { Engine } from '../src/store.ts';
import { eachTest } from './placed.ts';

const stand = eachTest(testPlace);
const standIn = eachTest(testEngine);

const HOST = '100.64.0.1:8787';

/** The value an answer gives the board's cookie: a token, empty where it clears it, or null where it says nothing of it. */
const cookieOf = (res: Response) => {
  const said = res.headers.getSetCookie().find((line) => line.startsWith(`${TOKEN_COOKIE}=`));
  return said === undefined ? null : said.slice(TOKEN_COOKIE.length + 1, said.indexOf(';'));
};

test("once Forget has cleared the person's cookie, no answer to a read under way sets it again", async () => {
  await exploreOrders(({ through }) => {
    const harness = through('harness', {
      quota: async () => ({ kind: 'no-plan', program: null }) satisfies HarnessQuota as HarnessQuota,
    });
    const read = makeQuota();
    const quota = QuotaAsker.layer((opts) => read({ ...opts, ask: () => harness.quota() }));
    const { app, runtime } = appOf(Layer.mergeAll(liveOf(), Engine.over(standIn().layer), stand().layer, quota));
    const jar = { token: PERSON_TOKEN };
    const answers: { actor: string; sent: string; status: number; cookie: string | null }[] = [];
    const asked = (actor: string, path: string, method: 'GET' | 'DELETE') => async () => {
      const sent = jar.token;
      const res = await app.request(`http://${HOST}${path}`, {
        method,
        headers: {
          host: HOST,
          'content-type': 'application/json',
          'sec-fetch-site': 'same-origin',
          ...(sent === '' ? {} : { cookie: `${TOKEN_COOKIE}=${sent}` }),
        },
      });
      const cookie = cookieOf(res);
      answers.push({ actor, sent, status: res.status, cookie });
      if (cookie !== null) jar.token = cookie;
    };
    return {
      actors: {
        board: asked('board', '/api/daemon?include=quota', 'GET'),
        forget: asked('forget', '/api/session', 'DELETE'),
      },
      invariant: (ended) => {
        for (const actor of ['board', 'forget']) {
          const { ok, error } = ended(actor);
          if (!ok) return `the world is wrong: ${actor} failed: ${String(error)}`;
        }
        const refused = answers.find(({ sent, status }) => status !== (sent === '' ? 401 : 200));
        if (refused) return `the world is wrong: ${refused.actor} was answered ${refused.status}`;
        const cleared = answers.findIndex(({ cookie }) => cookie === '');
        if (cleared === -1) return 'the world is wrong: Forget cleared no cookie';
        const again = answers.slice(cleared + 1).find(({ cookie }) => cookie !== null && cookie !== '');
        return again ? `${again.actor}'s answer set the cookie again after ${answers[cleared]?.actor}'s had cleared it` : null;
      },
      close: () => runtime.dispose(),
    };
  });
});
