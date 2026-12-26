/**
 * Once Settings' Forget has cleared a person's cookie (`DELETE /api/session`), no answer of the api sets that cookie again: searched as a
 * world by tsverify's `exploreOrders`, over the real app (`appOf`), in the orders a read of the board's and the Forget can take. A clean
 * search says what was tried, never a proof.
 *
 * The board's read is `GET /api/daemon?include=quota`, since it waits on the harness it asks: that ask is the one wait stood in for,
 * under the api's own asker (`makeQuota`), and it answers by a promise as the harness does. The browser is a jar of one cookie, which
 * sends what it holds as each request leaves and keeps what each answer says, in the order the answers come: a
 * read that leaves after the Forget carries no token, and is refused 401.
 */
import { NO_TOKEN, PERSON_TOKEN } from './harness.ts';
import { test } from 'vitest';
import { Layer, Logger } from 'effect';
import { exploreOrders } from '@emyann/tsverify/lifecycle';
import { TOKEN_COOKIE } from 'objects';
import { appOf, liveOf } from '../src/app.ts';
import { makeQuota, QuotaAsker, type ReadQuota } from '../src/gauges/quota.ts';

const NOW = Date.parse('2026-09-19T10:00:00.000Z');

/** The harness the quota is asked of: it answers by a promise, as the real one does once its process has said its usage. */
const harness = { quota: async () => ({ kind: 'unanswered', subscription: 'max' }) as const };

/** The browser's keeping of the board's cookie: what it holds, whether an answer has cleared it, and what set it after that. */
const browser = () => {
  const held: { token: string | undefined; cleared: boolean; setAgain: string | undefined } = {
    token: PERSON_TOKEN,
    cleared: false,
    setAgain: undefined,
  };
  return {
    held,
    /** The headers a request leaves with: the cookie where the jar holds one, else no token at all. */
    sends: () => (held.token === undefined ? NO_TOKEN : { cookie: `${TOKEN_COOKIE}=${held.token}` }),
    /** Keeps what `answer`, to `request`, says of the cookie, as it arrives. */
    keeps: (request: string, answer: Response) => {
      const said = answer.headers.getSetCookie().find((cookie) => cookie.startsWith(`${TOKEN_COOKIE}=`));
      if (said === undefined) return;
      const token = said.slice(TOKEN_COOKIE.length + 1).split(';')[0];
      if (token === '') {
        held.token = undefined;
        held.cleared = true;
        return;
      }
      held.token = token;
      if (held.cleared) held.setAgain = `${request} answered ${answer.status} and set the cookie again after Forget had cleared it`;
    },
  };
};

test("once Forget has cleared the person's cookie, no answer of the api sets it again, whatever read is under way", async () => {
  await exploreOrders(
    ({ through }) => {
      const asked = through('harness', harness);
      const quota = makeQuota();
      const read: ReadQuota = (opts) => quota({ ...opts, ask: () => asked.quota(), waitMs: 60_000, now: () => NOW, mono: () => 0 });
      const { app, runtime } = appOf(Layer.mergeAll(liveOf(), QuotaAsker.layer(read), Logger.layer([])));
      const jar = browser();
      const asks = async (method: 'GET' | 'DELETE', path: string) => {
        const headers = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...jar.sends() };
        const answer = await app.request(path, { method, headers });
        jar.keeps(`${method} ${path}`, answer);
        return answer.status;
      };
      return {
        actors: {
          board: () => asks('GET', '/api/daemon?include=quota'),
          forget: () => asks('DELETE', '/api/session'),
        },
        invariant: (ended) => {
          const forgot = ended('forget');
          if (!forgot.ok || forgot.value !== 200 || !jar.held.cleared)
            return `Forget did not clear the cookie: ${String(forgot.error ?? forgot.value)}`;
          const board = ended('board');
          if (!board.ok || (board.value !== 200 && board.value !== 401)) return `the read failed: ${String(board.error ?? board.value)}`;
          return jar.held.setAgain ?? null;
        },
        close: () => runtime.dispose(),
      };
    },
    { patience: 5_000 },
  );
});
