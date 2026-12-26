/**
 * A watch of the runs in a state beside a person who approves a run and the run controller that records it, in the orders their steps can
 * take: a world of tsverify's experimental search of orders (`exploreOrders`). The watch (`watchable`), the list, the approval and the
 * controller's pass (`runStatusesPassed`) are the real ones, over a store and an app of each order's own; only the clock the watch beats
 * by is the world's, which answers each beat with a promise and interrupts the watch once it has had `BEATS`.
 */
import { seatPerson } from './harness.ts';
import { passed } from './passed.ts';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Clock, Duration, Effect, Layer, Schema } from 'effect';
import { Hono } from 'hono';
import { exploreOrders, type Stage } from '@emyann/tsverify/lifecycle';
import { keepSteps, plantRun, taskJournalWritten } from 'agent-orchestrator/testing';
import { AnyObjectList, WatchedObject, watchEventOf } from 'objects';
import { scratch } from 'test-kit/scratch';
import { appOf, liveOf } from '../src/app.ts';
import { type ApiEnv, type ApiRuntime, Beats } from '../src/layer.ts';
import { watchable } from '../src/watch/watch.ts';

const WatchEvent = watchEventOf(WatchedObject);
type WatchEvent = typeof WatchEvent.Type;

/** The beat the watch reads the head on, told from its bookmarks' by its length. */
const BEAT = Duration.millis(50);
/** The beats the watch waits for before it is interrupted, beside the one it takes as it opens. */
const BEATS = 2;

/** A run waiting at the gate of its first step, that step's task done. */
const plantWaiting = (home: string, id: string) => {
  const at = '2026-11-05T06:00:00.000Z';
  const closeout = { outcome: 'done', summary: 'Designed it.', needs: null, artifacts: [] };
  const events = [
    { kind: 'filed', at, brief: 'Design it.', cwd: '/code/app', maxAttempts: 1, harness: 'codex' },
    { kind: 'starting', at, attempt: 1 },
    { kind: 'spawned', at, attempt: 1 },
    { kind: 'ended', at, attempt: 1, sessionId: `ae/t-${id}/1`, observed: 'done', reason: 'harness', closeout },
    { kind: 'settled', at, outcome: 'succeeded' },
  ];
  taskJournalWritten(home, `t-${id}`, events.map((e) => `${JSON.stringify(e)}\n`).join(''));
  const run = {
    id,
    repo: '/code/app',
    workspace: '/code/app',
    baseRef: 'abc123',
    branch: 'main',
    isolate: true,
    brief: 'Design it.',
    workflowDir: path.join(home, 'no-such-workflow'),
    createdAt: at,
    stepsFiles: keepSteps(home, [
      { name: 'design', after: [], body: 'Design it.', harness: 'codex' },
      { name: 'implement', after: ['design'], body: 'Implement it.', harness: 'codex' },
    ]),
    gates: ['design'],
    steps: { design: { taskId: `t-${id}` }, implement: { taskId: null } },
  };
  plantRun(home, id, JSON.stringify(run));
};

/** The clock the watch beats by: each beat a wait of the world's (`beats`), the watch interrupted after `BEATS`, a bookmark never due. */
const beatingBy = (real: Clock.Clock, beats: { readonly wait: () => Promise<void> }) => {
  let taken = 0;
  return {
    currentTimeMillisUnsafe: () => real.currentTimeMillisUnsafe(),
    currentTimeMillis: real.currentTimeMillis,
    currentTimeNanosUnsafe: () => real.currentTimeNanosUnsafe(),
    currentTimeNanos: real.currentTimeNanos,
    monotonicTimeNanosUnsafe: () => real.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: real.monotonicTimeNanos,
    sleep: (duration) =>
      Effect.suspend(() => {
        if (Duration.toMillis(duration) !== Duration.toMillis(BEAT)) return Effect.never;
        taken += 1;
        return taken > BEATS ? Effect.interrupt : Effect.promise(() => beats.wait());
      }),
  } satisfies Clock.Clock;
};

/** Each event of a watch's whole answer. */
const eventsOf = (text: string) =>
  text
    .split('\n\n')
    .filter((frame) => frame.startsWith('data: '))
    .map((frame) => Schema.decodeUnknownSync(WatchEvent)(JSON.parse(frame.slice('data: '.length))));

/** What a watch last knew of the list: the runs it last read of it, each with its revision, and the head it had replayed to. */
type Known = { read: ReadonlyMap<string, number>; head: number };

/**
 * How the events break the sentence, or null: a MODIFIED of a run the watcher was not sent, or a run the watch read, at a revision it had
 * replayed to, that it never said.
 */
const brokenBy = (events: readonly WatchEvent[], known: Known) => {
  const said = events.map((e) => (e.type === 'BOOKMARK' ? e.type : `${e.type} ${e.object.metadata.name}`)).join(', ');
  const sent = new Set<string>();
  for (const event of events) {
    if (event.type === 'BOOKMARK') continue;
    const { name } = event.object.metadata;
    if (event.type === 'MODIFIED' && !sent.has(name)) return `${name} was sent MODIFIED and the watcher was never sent it: ${said}`;
    if (event.type === 'DELETED') sent.delete(name);
    else sent.add(name);
  }
  const unsaid = [...known.read].find(([name, revision]) => revision <= known.head && !sent.has(name));
  return unsaid === undefined ? null : `${unsaid[0]} is held by the list the watch read and was never said: ${said}`;
};

/**
 * A world of one order: `moving` waits at its gate and `held` is approved, both recorded; a watch of the runs in flight, the person who
 * approves `moving`, and the controller's pass.
 */
const worldOf = async ({ through }: Stage) => {
  const home = scratch('nemia-api-watch-orders-');
  seatPerson(home);
  const { app, runtime } = appOf(
    Layer.merge(liveOf({ ...process.env, WF_ROOT: home }), Layer.succeed(Beats)({ ...Beats.defaultValue(), feed: BEAT })),
  );
  const approve = async (id: string) => {
    const answer = await app.request(`/api/namespaces/default/runs/${id}/steps/design/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', host: '127.0.0.1:8787' },
      body: '{}',
    });
    assert.equal(answer.status, 202, await answer.text());
  };
  plantWaiting(home, 'moving');
  plantWaiting(home, 'held');
  await approve('held');
  await passed(runtime);

  const known: Known = { read: new Map(), head: 0 };
  const store = through('store', {
    ask: async (program: Parameters<ApiRuntime['runPromise']>[0]) => {
      const answer = await runtime.runPromise(program);
      if (typeof answer === 'object' && answer !== null && 'head' in answer) known.head = Number(answer.head);
      return answer;
    },
  });
  const runs = through('runs', {
    list: async (request: Request) => {
      const answer = await app.request(request);
      const { items } = Schema.decodeUnknownSync(AnyObjectList)(await answer.clone().json());
      known.read = new Map(items.map((o) => [o.metadata.name, Number(o.metadata.resourceVersion)]));
      return answer;
    },
  });
  const person = through('person', { approve });
  const controller = through('controller', { pass: () => passed(runtime) });
  const clock = beatingBy(Effect.runSync(Clock.clockWith(Effect.succeed)), through('beat', { wait: async () => undefined }));
  const watching = new Proxy(runtime, {
    get: (target, key) =>
      key === 'runPromise'
        ? store.ask
        : key === 'runPromiseExit'
          ? (program: Parameters<ApiRuntime['runPromiseExit']>[0], options: Parameters<ApiRuntime['runPromiseExit']>[1]) =>
              target.runPromiseExit(Effect.provideService(program, Clock.Clock, clock), options)
          : Reflect.get(target, key),
  });
  const watched = new Hono<ApiEnv>()
    .use(async (c, next) => {
      c.set('runtime', watching);
      await next();
    })
    .get(
      '/api/runs',
      watchable((c, request = c.req.raw) => runs.list(request), { kind: 'Run' }),
    );

  return {
    actors: {
      watcher: async () => {
        const answer = await watched.request('/api/runs?watch=true&fieldSelector=status.state%3DinFlight');
        const text = await answer.text();
        assert.equal(answer.status, 200, text);
        return eventsOf(text);
      },
      person: () => person.approve('moving'),
      controller: () => controller.pass(),
    },
    events: (value: unknown) => value as readonly WatchEvent[],
    known,
    close: () => runtime.dispose(),
  };
};

/** The search's limits: every wait here is the machine's own, so an actor is never taken to wait for another before `patience`. */
const LIMITS = { patience: 10_000, ms: 110_000 };

test('a watch of the runs in a state says ADDED for a run it holds that the watcher was not sent, and MODIFIED only for one it was sent', async () => {
  await exploreOrders(async (stage) => {
    const { actors, events, known, close } = await worldOf(stage);
    return {
      actors,
      invariant: (ended) => {
        for (const actor of ['watcher', 'person', 'controller'])
          if (!ended(actor).ok) return `${actor} failed: ${String(ended(actor).error)}`;
        const sent = events(ended('watcher').value);
        return brokenBy(sent, known);
      },
      close,
    };
  }, LIMITS);
});
