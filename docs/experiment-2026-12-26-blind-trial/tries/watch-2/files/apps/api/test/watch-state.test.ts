/**
 * Two worlds of the watch of the runs in a state (`?watch=true&fieldSelector=status.state=waiting`, src/watch/watch.ts), run in the orders
 * the watch's steps and the run controller's can take (`exploreOrders`): it says ADDED for a run it holds that the watcher was not sent,
 * and MODIFIED only for a run the watcher was sent. In one a run at work comes to wait, in the other the
 * controller files a run beside the watch, which comes to wait.
 *
 * Real: the watch (`watchable`), the runs' list it reads (the whole app's route), the keyspace, a new one for each order, and the
 * controller's pass (`runStatusesPassed`). Stood in for: the engine and the place, by the package's test ones, and the clock of the
 * watch's beats, whose answer is a step, so no order waits one out. The watcher's first beats are free; it then waits for the
 * controller to be over and takes two more, so what it was not sent by then is not merely late.
 *
 * Here and not beside the code: no file under a workspace's `src/` imports the verifier.
 */
import { seatPerson } from './harness.ts';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import path from 'node:path';
import { exploreOrders } from '@emyann/tsverify/lifecycle';
import { Clock, Duration, Effect, Layer, Schema } from 'effect';
import { Hono } from 'hono';
import { BOOKMARK_EVERY } from 'agent-orchestrator';
import { keepSteps, plantRun, testPlace } from 'agent-orchestrator/testing';
import { testEngine } from 'agent-runtime/testing';
import { WatchedObject, watchEventOf } from 'objects';
import { scratch } from 'test-kit/scratch';
import { appOf, liveOf } from '../src/app.ts';
import type { ApiEnv, ApiRuntime } from '../src/layer.ts';
import { Engine } from '../src/store.ts';
import { watchable, type Listed } from '../src/watch/watch.ts';
import { passed } from './passed.ts';
import { engineFor } from './placed.ts';

const WatchEvent = watchEventOf(WatchedObject);
const WAITING = '/api/runs?fieldSelector=status.state%3Dwaiting';
/** The beats the watcher takes whatever the controller does, and those it takes once the controller is over. */
const FREE_BEATS = 2;
const LAST_BEATS = 2;

const AT = '2026-11-05T06:00:00.000Z';
const DONE = { outcome: 'done', summary: 'Wrote it.', needs: null, artifacts: [] };

/**
 * A store of its own with the api over it: `held` waits at its gate, `moves` is at work, both judged by the controller's pass. `file`
 * files a run of two steps, the first gated and at work; `finish` ends that step, so its run waits at the gate from the next pass.
 */
const storeOf = async () => {
  const home = scratch('nemia-watch-state-');
  seatPerson(home);
  const engine = testEngine();
  const tasks = engineFor(engine);
  const { app, runtime } = appOf(Layer.mergeAll(liveOf({ ...process.env, WF_ROOT: home }), Engine.over(engine.layer), testPlace().layer));
  const file = (id: string) => {
    Effect.runSync(tasks.file({ id: `${id}-write`, brief: 'Write it.', cwd: home, harness: 'codex' }));
    engine.settle(`${id}-write`, 'working', { startedAt: AT, spawnedAt: AT });
    plantRun(
      home,
      id,
      JSON.stringify({
        id,
        place: { kind: 'folder' },
        workspace: path.join(home, 'runs', id, 'work'),
        brief: `Do ${id}.`,
        createdAt: AT,
        workflowDir: path.join(home, 'no-such-workflow'),
        stepsFiles: keepSteps(home, [
          { name: 'write', after: [], body: 'Write it.', harness: 'codex', workspace: 'folder' },
          { name: 'next', after: ['write'], body: 'Go on.', harness: 'codex', workspace: 'folder' },
        ]),
        gates: ['write'],
        steps: { write: { taskId: `${id}-write` }, next: { taskId: null } },
      }),
    );
  };
  const finish = (id: string) =>
    void engine.settle(`${id}-write`, 'succeeded', { startedAt: AT, spawnedAt: AT, endedAt: AT, exitCode: 0, closeout: DONE });
  file('held');
  finish('held');
  file('moves');
  await passed(runtime);
  return { app, runtime, file, finish, pass: () => passed(runtime) };
};
type Store = Awaited<ReturnType<typeof storeOf>>;

/** A promise, and what settles it. */
const latch = () => {
  let resolve = () => {};
  const promise = new Promise<void>((settled) => {
    resolve = settled;
  });
  return { promise, resolve: () => resolve() };
};

/** The names of the runs the list of the waiting holds. */
const waitingOf = async (app: Store['app']) => {
  const answer = await app.request(WAITING);
  assert.equal(answer.status, 200);
  const list = (await answer.json()) as { items: { metadata: { name: string } }[] };
  return list.items.map((run) => run.metadata.name);
};

/**
 * What `said`, the events sent in order, says against the sentence, given the runs the list holds at the end: null where nothing.
 * A run is counted as sent from its first ADDED or MODIFIED on.
 */
const against = (said: readonly string[], held: readonly string[]) => {
  const sent = new Set<string>();
  for (const event of said) {
    const [type, name = ''] = event.split(' ');
    if (type === 'MODIFIED' && !sent.has(name)) return `MODIFIED for ${name}, which the watcher was not sent: ${said.join(', ')}`;
    if (type === 'ADDED' || type === 'MODIFIED') sent.add(name);
  }
  const unsaid = held.filter((name) => !said.includes(`ADDED ${name}`));
  return unsaid.length === 0 ? null : `no ADDED for ${unsaid.join(', ')}, which the list holds: ${said.join(', ')}`;
};

/**
 * The search of the orders of a watcher and the controller, which does `work` on the store.
 * @param work The controller's writes and passes, each `step` one it waits at.
 */
const explored = (work: (store: Store, step: (does: () => unknown) => Promise<void>) => Promise<void>) =>
  exploreOrders(
    async ({ through }) => {
      const store = await storeOf();
      const said: string[] = [];
      const over = latch();
      const watched = latch();
      const beats = { taken: 0 };

      const clock = through('clock', {
        beat: async () => {
          beats.taken += 1;
          if (beats.taken > FREE_BEATS) await over.promise;
        },
      });
      const real = await store.runtime.runPromise(Effect.clockWith((now) => Effect.succeed(now)));
      const beaten: Clock.Clock = {
        currentTimeMillisUnsafe: () => real.currentTimeMillisUnsafe(),
        currentTimeMillis: real.currentTimeMillis,
        currentTimeNanosUnsafe: () => real.currentTimeNanosUnsafe(),
        currentTimeNanos: real.currentTimeNanos,
        monotonicTimeNanosUnsafe: () => real.monotonicTimeNanosUnsafe(),
        monotonicTimeNanos: real.monotonicTimeNanos,
        sleep: (duration) =>
          Effect.suspend(() => {
            if (Duration.toMillis(duration) >= Duration.toMillis(BOOKMARK_EVERY)) return Effect.never;
            if (beats.taken < FREE_BEATS + LAST_BEATS) return Effect.promise(() => clock.beat());
            watched.resolve();
            return Effect.never;
          }),
      };
      const asked = through('store', { ask: (program: Parameters<ApiRuntime['runPromise']>[0]) => store.runtime.runPromise(program) });
      const runtime = {
        runPromise: asked.ask,
        runPromiseExit: (program: Parameters<ApiRuntime['runPromiseExit']>[0], options?: { signal?: AbortSignal }) =>
          store.runtime.runPromiseExit(Effect.provideService(program, Clock.Clock, beaten), options),
      } as unknown as ApiRuntime;
      const list = through('list', { read: async (request: Request) => store.app.fetch(request) });
      const listed: Listed = (c, request = c.req.raw) => list.read(request);
      const api = new Hono<ApiEnv>()
        .use(async (c, next) => {
          c.set('runtime', runtime);
          await next();
        })
        .get('/api/runs', watchable(listed, { kind: 'Run' }));

      const watcher = async () => {
        const answer = await api.request(`${WAITING}&watch=true`);
        assert.equal(answer.status, 200);
        const reader = answer.body?.pipeThrough(new TextDecoderStream()).getReader();
        assert.ok(reader, 'the stream has a body');
        const read = (async () => {
          let text = '';
          for (;;) {
            const { done, value } = await reader.read();
            if (done) return;
            const frames = (text + value).split('\n\n');
            text = frames.pop() ?? '';
            for (const frame of frames) {
              const event = Schema.decodeUnknownSync(WatchEvent)(JSON.parse(frame.slice('data: '.length)));
              if (event.type !== 'BOOKMARK') said.push(`${event.type} ${event.object.metadata.name}`);
            }
          }
        })();
        await watched.promise;
        await reader.cancel();
        await read;
      };
      const controls = through('controller', {
        step: async (does: () => unknown) => {
          await does();
        },
      });
      const controller = async () => {
        try {
          await work(store, controls.step);
        } finally {
          over.resolve();
        }
      };

      return {
        actors: { watcher, controller },
        invariant: async (ended) => {
          for (const actor of ['watcher', 'controller'] as const)
            if (!ended(actor).ok) return `${actor} failed: ${String(ended(actor).error)}`;
          return against(said, await waitingOf(store.app));
        },
        close: () => store.runtime.dispose(),
      };
    },
    { patience: 1_000, ms: 100_000 },
  );

test('a watch of the runs waiting says ADDED for a run at work that comes to wait, and MODIFIED only for a run it sent', async () => {
  await explored(async (store, step) => {
    store.finish('moves');
    await step(store.pass);
  });
});

test('a watch of the runs waiting says ADDED for a run filed beside it that comes to wait, and MODIFIED only for a run it sent', async () => {
  await explored(async (store, step) => {
    await step(() => store.file('filed'));
    store.finish('filed');
    await step(store.pass);
  });
});
