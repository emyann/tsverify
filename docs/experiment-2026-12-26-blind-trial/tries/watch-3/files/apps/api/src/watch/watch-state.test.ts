/**
 * A watch of the runs in a state (`?watch=true&fieldSelector=status.state%3Dfinished`) says ADDED for a run it holds that the watcher was
 * not sent, and MODIFIED only for a run the watcher was sent: searched as a world of two actors (`exploreOrders`), the watch and the run
 * controller's pass that records a run's state, in the orders their steps can take. The watch is the real `watchable` over the real
 * list, replay and head of a store of its own, new for each order; what is wrapped is each wait of the watch: its reads of the store
 * (`store`), its reads of the list (`runs`) and its beat (`clock`, a stand-in, so no beat is waited out). The watch ends one beat after
 * the controller is over, so what the list holds then has been said. A search of the orders is no proof.
 */
import { root, seatPerson } from '../../test/harness.ts';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exploreOrders } from '@emyann/tsverify/lifecycle';
import { Clock, Duration, Effect, Layer, Schema } from 'effect';
import { Hono } from 'hono';
import { testEngine } from 'agent-runtime/testing';
import { keepSteps, plantRun, testPlace } from 'agent-orchestrator/testing';
import { WatchedObject, watchEventOf } from 'objects';
import { passed } from '../../test/passed.ts';
import { engineFor } from '../../test/placed.ts';
import { appOf, liveOf } from '../app.ts';
import { type ApiEnv, type ApiRuntime, Beats } from '../layer.ts';
import { Engine } from '../store.ts';
import { watchable } from './watch.ts';

const WatchEvent = watchEventOf(WatchedObject);
type WatchEvent = typeof WatchEvent.Type;

/** The runs in the state watched. */
const FINISHED = '/api/runs?fieldSelector=status.state%3Dfinished';

/** The beat of the watch's reads: the one wait of its clock the world ends, the bookmarks' 30 seconds never coming. */
const BEAT = Duration.millis(50);

/** An instant `m` minutes into the fixtures' hour. */
const at = (m: number) => new Date(Date.UTC(2026, 9, 4, 10, m)).toISOString();

const DONE = { outcome: 'done', summary: 'Wrote it.', needs: null, artifacts: [] };

/** A store of its own with the real api over it, and what moves its runs: `begins` files a run at work, `ends` has its one step done. */
const storeOf = (home: string) => {
  const standIn = testEngine();
  const { app, runtime } = appOf(
    Layer.mergeAll(
      liveOf({ ...process.env, WF_ROOT: home }),
      Engine.over(standIn.layer),
      testPlace().layer,
      Layer.succeed(Beats)({ ...Beats.defaultValue(), feed: BEAT }),
    ),
  );
  const begun = { startedAt: at(0), spawnedAt: at(0) };
  const begins = (id: string) => {
    Effect.runSync(engineFor(standIn).file({ id: `${id}-write`, brief: 'Write it.', cwd: home, harness: 'codex' }));
    standIn.settle(`${id}-write`, 'working', begun);
    plantRun(
      home,
      id,
      JSON.stringify({
        id,
        place: { kind: 'folder' },
        workspace: path.join(home, 'runs', id, 'work'),
        brief: `Write ${id}.`,
        createdAt: at(0),
        workflowDir: path.join(home, 'no-such-workflow'),
        stepsFiles: keepSteps(home, [{ name: 'write', after: [], body: 'Write it.', harness: 'codex', workspace: 'folder' }]),
        steps: { write: { taskId: `${id}-write` } },
      }),
    );
  };
  const ends = (id: string) => standIn.settle(`${id}-write`, 'succeeded', { ...begun, endedAt: at(5), exitCode: 0, closeout: DONE });
  return { app, runtime, begins, ends };
};

/** The events a watch's answer streams, read into `events` as they come until `reader` is cancelled. */
const readInto = async (events: WatchEvent[], reader: ReadableStreamDefaultReader<Uint8Array>) => {
  const decoder = new TextDecoder();
  let held = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    held += decoder.decode(value, { stream: true });
    const frames = held.split('\n\n');
    held = frames.pop() ?? '';
    for (const frame of frames) events.push(Schema.decodeUnknownSync(WatchEvent)(JSON.parse(frame.replace(/^data: ?/, ''))));
  }
};

/** What `events` say against the sentence, or null: a MODIFIED of a run not sent, or a run the list `holds` at the end never sent. */
const against = (events: readonly WatchEvent[], holds: readonly string[]) => {
  const sent = new Set<string>();
  const said = events.map((e) => (e.type === 'BOOKMARK' ? e.type : `${e.type} ${e.object.metadata.name}`)).join(', ');
  for (const e of events) {
    if (e.type === 'BOOKMARK') continue;
    const name = e.object.metadata.name;
    if (e.type === 'MODIFIED' && !sent.has(name)) return `${name} was said MODIFIED and never sent before: ${said}`;
    if (e.type === 'DELETED') sent.delete(name);
    else sent.add(name);
  }
  const missed = holds.find((name) => !sent.has(name));
  return missed === undefined ? null : `${missed} is in the state and was never said ADDED: ${said}`;
};

/** A promise the world resolves by hand. */
const settled = () => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

let stores = 0;

/**
 * Searches the orders of a watch of the finished runs and of the controller, over a store that holds `r-held`, finished, and `r-moves`,
 * at work: `moves` changes the store, and the controller's pass records it.
 */
const explored = (moves: (store: ReturnType<typeof storeOf>) => void) =>
  exploreOrders(
    async ({ through }) => {
      const home = path.join(root, `world-${++stores}`);
      fs.mkdirSync(path.join(home, 'runs'), { recursive: true });
      seatPerson(home);
      const store = storeOf(home);
      const { app, runtime } = store;
      store.begins('r-held');
      store.ends('r-held');
      store.begins('r-moves');
      await passed(runtime);

      const over = settled();
      const said = settled();
      const controller = through('controller', { pass: () => passed(runtime), over: () => over.promise });
      const runs = through('runs', { list: async (request: Request) => app.request(request) });
      const clock = through('clock', { beat: async () => {} });
      const runPromise: ApiRuntime['runPromise'] = (program, options) => runtime.runPromise(program, options);
      const reads = through('store', { runPromise });

      let beats = 0;
      const beat = Effect.suspend(() => {
        beats += 1;
        if (beats === 1) return Effect.promise(() => clock.beat());
        if (beats === 2) return Effect.promise(() => controller.over());
        said.resolve();
        return Effect.never;
      });
      const real = Effect.runSync(Clock.Clock);
      const beating: Clock.Clock = {
        currentTimeMillisUnsafe: () => real.currentTimeMillisUnsafe(),
        currentTimeMillis: real.currentTimeMillis,
        currentTimeNanosUnsafe: () => real.currentTimeNanosUnsafe(),
        currentTimeNanos: real.currentTimeNanos,
        monotonicTimeNanosUnsafe: () => real.monotonicTimeNanosUnsafe(),
        monotonicTimeNanos: real.monotonicTimeNanos,
        sleep: (duration) => (Duration.equals(duration, BEAT) ? beat : Effect.never),
      };
      const runPromiseExit: ApiRuntime['runPromiseExit'] = (program, options) =>
        runtime.runPromiseExit(Effect.provideService(program, Clock.Clock, beating), options);
      const seen: ApiRuntime = Object.assign(Object.create(runtime) as ApiRuntime, { runPromise: reads.runPromise, runPromiseExit });
      const host = new Hono<ApiEnv>()
        .use(async (c, next) => {
          c.set('runtime', seen);
          await next();
        })
        .get(
          '/api/runs',
          watchable((c, request = c.req.raw) => runs.list(request), { kind: 'Run' }),
        );

      const events: WatchEvent[] = [];
      return {
        actors: {
          watch: async () => {
            const res = await host.request(`${FINISHED}&watch=true`);
            assert.equal(res.status, 200);
            assert.ok(res.body, 'the watch streams');
            const reader = res.body.getReader();
            const read = readInto(events, reader);
            await said.promise;
            await reader.cancel();
            await read;
          },
          controller: async () => {
            try {
              moves(store);
              await controller.pass();
            } finally {
              over.resolve();
            }
          },
        },
        invariant: async (ended) => {
          for (const actor of ['watch', 'controller']) if (!ended(actor).ok) return `${actor} failed: ${String(ended(actor).error)}`;
          const list = (await (await app.request(FINISHED)).json()) as { items: { metadata: { name: string } }[] };
          return against(
            events,
            list.items.map((run) => run.metadata.name),
          );
        },
        close: () => runtime.dispose(),
      };
    },
    { ms: 100_000 },
  );

test('a run that comes into the state a watch follows, never sent before, is said ADDED and not MODIFIED, in every order tried', async () => {
  await explored((store) => store.ends('r-moves'));
});

test('a run recorded first in the state a watch follows is said ADDED, in every order tried', async () => {
  await explored((store) => {
    store.begins('r-new');
    store.ends('r-new');
  });
});
