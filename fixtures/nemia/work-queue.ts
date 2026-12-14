// Nemia's work queue (packages/agent-orchestrator/contracts/work-queue.contract.ts, contracts/work-queue-moves.contract.ts and
// src/workqueue/workqueue.ts, emyann/nemia main at ad10261039cb5039630ec36b9ec9dda301d4c0db), made self-contained: `workQueueStep` and
// the whole work-queue contract word for word ('@emyann/tsverify' read as '../../src/contract.ts'), with the declared `addKey`,
// `takeKey`, `doneKey` and `without` beneath it and the whole moves contract. The two contracts each define the same `has`, `shaped`
// and `sameKeys`, written once here (work-queue's). Left out: workqueue.ts's `RETRY_BASE_MS`, `RETRY_MAX_MS`, `EMPTY_QUEUE`,
// `leastDelay`, `nextWake`, `delaysOf` and `retryDelay`, the retry-delay and next-wake contracts, and the files' module comments.
// `workQueueStep` calls `addKey`, `takeKey` and `doneKey` over the record `QueueState`. 0.9.2 proves every law; 0.10.2 leaves
// `takeIsFair` bounded. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/** The queue's three sets: keys waiting in order, keys marked as needing a reconcile, keys a worker holds. */
export type QueueState = {
  readonly queued: readonly string[];
  readonly dirty: readonly string[];
  readonly processing: readonly string[];
};

/** One move: a key added by a wake, the next key taken by a worker, or a key a worker is done with. */
export type QueueMove =
  | { readonly kind: 'add'; readonly key: string }
  | { readonly kind: 'take' }
  | { readonly kind: 'done'; readonly key: string };

/** The queue after a move, and the key the move handed a worker: only a `take` hands one, and none from an empty queue. */
export type QueueStepped = { readonly state: QueueState; readonly taken: string | null };

const has = (xs: readonly string[], key: string) => xs.includes(key);

/** The queue's shape: every queued key marked, and no key both queued and held by a worker. */
const shaped = (s: QueueState) => s.queued.every((k) => has(s.dirty, k)) && s.queued.every((k) => !has(s.processing, k));

/** Whether `key` waits at most once in `xs`. */
const once = (xs: readonly string[], key: string) => xs.filter((k) => k === key).length <= 1;

/**
 * What a move may be given: a queue of that shape, a key waiting at most once (the one the move names, or the next to be taken),
 * and a done only of a key held.
 */
const given = (s: QueueState, m: QueueMove) =>
  shaped(s) &&
  (m.kind === 'take' ? s.queued.length === 0 || !has(s.queued.slice(1), s.queued.at(0) ?? '') : once(s.queued, m.key)) &&
  (m.kind !== 'done' || has(s.processing, m.key));

const sameKeys = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k, i) => b[i] === k);

const unchanged = (a: QueueState, b: QueueState) =>
  sameKeys(a.queued, b.queued) && sameKeys(a.dirty, b.dirty) && sameKeys(a.processing, b.processing);

const last = (xs: readonly string[]) => xs.at(-1);

const workQueueSpec = spec<(state: QueueState, move: QueueMove) => QueueStepped>({
  requires: ({ input: [s, m] }) => given(s, m),
  ensures: {
    addQueuesANewKey: {
      description: 'A key neither marked nor held, once added, waits at the end of the queue',
      condition: ({ input: [s, m], output }) =>
        m.kind === 'add' && !has(s.dirty, m.key) && !has(s.processing, m.key) ? last(output.state.queued) === m.key : true,
    },
    addOfAMarkedKeyChangesNothing: {
      description: 'A key already marked as needing a reconcile, added again, changes nothing: it is reconciled once',
      condition: ({ input: [s, m], output }) => (m.kind === 'add' && has(s.dirty, m.key) ? unchanged(s, output.state) : true),
    },
    addWhileHeldWaitsForDone: {
      description: 'A key added while a worker holds it is marked, and not queued, so no second worker takes it at once',
      condition: ({ input: [s, m], output }) =>
        m.kind === 'add' && has(s.processing, m.key) ? has(output.state.dirty, m.key) && !has(output.state.queued, m.key) : true,
    },
    addHandsNothing: {
      description: 'An add hands no worker a key',
      condition: ({ input: [, m], output }) => (m.kind === 'add' ? output.taken === null : true),
    },
    takeIsFair: {
      description: 'A take hands the worker the key that has waited longest',
      condition: ({ input: [s, m], output }) => (m.kind === 'take' && s.queued.length > 0 ? output.taken === (s.queued.at(0) ?? '') : true),
    },
    takeOfNothingWaits: {
      description: 'A take from an empty queue hands nothing and changes nothing',
      condition: ({ input: [s, m], output }) =>
        m.kind === 'take' && s.queued.length === 0 ? output.taken === null && unchanged(s, output.state) : true,
    },
    doneOfAMarkedKeyRunsAgain: {
      description: 'A key added while it was held is queued again once its worker is done, and is held no more',
      condition: ({ input: [s, m], output }) =>
        m.kind === 'done' && has(s.dirty, m.key) ? last(output.state.queued) === m.key && !has(output.state.processing, m.key) : true,
    },
    doneOfAnUnmarkedKeyLetsItGo: {
      description: 'A key nobody added while it was held is neither queued nor held once its worker is done',
      condition: ({ input: [s, m], output }) =>
        m.kind === 'done' && !has(s.dirty, m.key) ? !has(output.state.queued, m.key) && !has(output.state.processing, m.key) : true,
    },
    doneHandsNothing: {
      description: 'A done hands no worker a key',
      condition: ({ input: [, m], output }) => (m.kind === 'done' ? output.taken === null : true),
    },
  },
});

/** `workQueueStep`'s type, which `src/workqueue/workqueue.ts` takes. */
export type WorkQueueStep = Implementation<typeof workQueueSpec>;

const withoutSpec = spec<(keys: readonly string[], key: string) => readonly string[]>({
  ensures: {
    dropsTheKey: {
      description: 'The key is no longer among the keys',
      condition: ({ input: [, key], output }) => !has(output, key),
    },
    onlyTheKeys: {
      description: 'No key appears that was not among the keys',
      condition: ({ input: [keys], output }) => output.every((k) => has(keys, k)),
    },
    keepsTheOthers: {
      description: 'Every other key stays',
      condition: ({ input: [keys, key], output }) => keys.every((k) => k === key || has(output, k)),
    },
  },
});

/** `without`'s type, which `src/workqueue/workqueue.ts` takes. */
export type Without = Implementation<typeof withoutSpec>;

const addKeySpec = spec<(state: QueueState, key: string) => QueueState>({
  requires: ({ input: [s, key] }) => shaped(s) && s.queued.filter((k) => k === key).length <= 1,
  ensures: {
    staysShaped: {
      description: 'An add leaves every queued key marked and no key both queued and held',
      condition: ({ output }) => shaped(output),
    },
    queuesOnlyTheKey: {
      description: 'An add leaves the queue as it was, or with its key at the end and not before: a key waits at most once',
      condition: ({ input: [s, key], output }) =>
        sameKeys(output.queued, s.queued) || (sameKeys(output.queued, [...s.queued, key]) && !has(s.queued, key)),
    },
    marksTheKey: {
      description: 'An add marks its key as needing a reconcile',
      condition: ({ input: [, key], output }) => has(output.dirty, key),
    },
    leavesTheHeld: {
      description: 'An add changes no key a worker holds',
      condition: ({ input: [s], output }) => sameKeys(output.processing, s.processing),
    },
    namesItQueuedOnce: {
      description: 'The key an add names waits at most once afterwards',
      condition: ({ input: [, key], output }) => output.queued.filter((k) => k === key).length <= 1,
    },
    aNewKeyWaitsAtTheEnd: {
      description: 'A key neither marked nor held, once added, waits at the end of the queue',
      condition: ({ input: [s, key], output }) => (!has(s.dirty, key) && !has(s.processing, key) ? output.queued.at(-1) === key : true),
    },
    aMarkedKeyChangesNothing: {
      description: 'A key already marked as needing a reconcile, added again, changes nothing',
      condition: ({ input: [s, key], output }) =>
        has(s.dirty, key)
          ? sameKeys(output.queued, s.queued) && sameKeys(output.dirty, s.dirty) && sameKeys(output.processing, s.processing)
          : true,
    },
    aHeldKeyIsMarkedNotQueued: {
      description: 'A key a worker holds, added, is marked and not queued',
      condition: ({ input: [s, key], output }) => (has(s.processing, key) ? has(output.dirty, key) && !has(output.queued, key) : true),
    },
  },
});

/** `addKey`'s type, which `src/workqueue/workqueue.ts` takes. */
export type AddKey = Implementation<typeof addKeySpec>;

const takeKeySpec = spec<(state: QueueState) => { readonly state: QueueState; readonly taken: string | null }>({
  requires: ({ input: [s] }) => shaped(s) && (s.queued.length === 0 || !has(s.queued.slice(1), s.queued.at(0) ?? '')),
  ensures: {
    staysShaped: {
      description: 'A take leaves every queued key marked and no key both queued and held',
      condition: ({ output }) => shaped(output.state),
    },
    dropsTheHead: {
      description: 'A take drops the head of the queue and nothing else, and hands it',
      condition: ({ input: [s], output }) =>
        s.queued.length === 0
          ? output.taken === null && sameKeys(output.state.queued, s.queued)
          : output.taken === (s.queued.at(0) ?? '') && sameKeys(output.state.queued, s.queued.slice(1)),
    },
    takeHolds: {
      description: 'The key a take hands is held by the worker',
      condition: ({ output }) => (output.taken === null ? true : has(output.state.processing, output.taken)),
    },
    takeUnqueues: {
      description: 'The key a take hands is no longer queued',
      condition: ({ output }) => (output.taken === null ? true : !has(output.state.queued, output.taken)),
    },
    takeUnmarks: {
      description: 'The key a take hands is no longer marked as needing a reconcile',
      condition: ({ output }) => (output.taken === null ? true : !has(output.state.dirty, output.taken)),
    },
    neverTwoAtOnce: {
      description: 'The key a take hands is not one a worker held before',
      condition: ({ input: [s], output }) => (output.taken === null ? true : !has(s.processing, output.taken)),
    },
    emptyChangesNothing: {
      description: 'A take from an empty queue changes nothing',
      condition: ({ input: [s], output }) =>
        s.queued.length === 0 ? sameKeys(output.state.dirty, s.dirty) && sameKeys(output.state.processing, s.processing) : true,
    },
  },
});

/** `takeKey`'s type, which `src/workqueue/workqueue.ts` takes. */
export type TakeKey = Implementation<typeof takeKeySpec>;

const doneKeySpec = spec<(state: QueueState, key: string) => QueueState>({
  requires: ({ input: [s, key] }) => shaped(s) && s.queued.filter((k) => k === key).length <= 1 && has(s.processing, key),
  ensures: {
    staysShaped: {
      description: 'A done leaves every queued key marked and no key both queued and held',
      condition: ({ output }) => shaped(output),
    },
    queuesOnlyTheKey: {
      description: 'A done leaves the queue as it was, or with its key at the end and not before: a key waits at most once',
      condition: ({ input: [s, key], output }) =>
        sameKeys(output.queued, s.queued) || (sameKeys(output.queued, [...s.queued, key]) && !has(s.queued, key)),
    },
    letsItGo: {
      description: "A done ends the worker's hold on its key",
      condition: ({ input: [, key], output }) => !has(output.processing, key),
    },
    namesItQueuedOnce: {
      description: 'The key a done names waits at most once afterwards',
      condition: ({ input: [, key], output }) => output.queued.filter((k) => k === key).length <= 1,
    },
    aMarkedKeyRunsAgain: {
      description: 'A key added while it was held is queued again once its worker is done',
      condition: ({ input: [s, key], output }) => (has(s.dirty, key) ? output.queued.at(-1) === key : true),
    },
    anUnmarkedKeyIsLetGo: {
      description: 'A key nobody added while it was held is neither queued nor held once its worker is done',
      condition: ({ input: [s, key], output }) => (has(s.dirty, key) ? true : !has(output.queued, key) && !has(output.processing, key)),
    },
  },
});

/** `doneKey`'s type, which `src/workqueue/workqueue.ts` takes. */
export type DoneKey = Implementation<typeof doneKeySpec>;

/**
 * The keys without `key`: what `contracts/work-queue-moves.contract.ts` proves.
 * @param keys The keys.
 * @param key The key to leave out.
 * @public
 */
export const without: Without = (keys, key) => keys.filter((k) => k !== key);

/**
 * The queue after a key is added: marked, and queued unless it was marked already or a worker holds it: what
 * `contracts/work-queue-moves.contract.ts` proves.
 * @param state The queue before the add.
 * @param key The key added.
 * @public
 */
export const addKey: AddKey = (state, key) => {
  if (state.dirty.includes(key)) return state;
  const dirty = [...state.dirty, key];
  if (state.processing.includes(key)) return { ...state, dirty };
  return { ...state, dirty, queued: [...state.queued, key] };
};

/**
 * The queue after the next key is taken: the head leaves the queue and the marks and is held, and nothing changes where none waits:
 * what `contracts/work-queue-moves.contract.ts` proves.
 * @param state The queue before the take.
 * @public
 */
export const takeKey: TakeKey = (state) => {
  const [next, ...queued] = state.queued;
  if (next === undefined) return { state, taken: null };
  return {
    state: { queued, dirty: without(state.dirty, next), processing: [...state.processing, next] },
    taken: next,
  };
};

/**
 * The queue after a worker is done with a key: no longer held, and queued again where it was marked meanwhile: what
 * `contracts/work-queue-moves.contract.ts` proves.
 * @param state The queue before the done.
 * @param key The key the worker held.
 * @public
 */
export const doneKey: DoneKey = (state, key) => {
  const processing = without(state.processing, key);
  if (state.dirty.includes(key)) return { ...state, processing, queued: [...state.queued, key] };
  return { ...state, processing };
};

/**
 * The queue after one move, and the key the move handed a worker: what `contracts/work-queue.contract.ts` proves.
 * @param state The queue before the move.
 * @param move A key added, the next key taken, or a key a worker is done with.
 */
export const workQueueStep: WorkQueueStep = (state, move) => {
  if (move.kind === 'add') return { state: addKey(state, move.key), taken: null };
  if (move.kind === 'take') return takeKey(state);
  return { state: doneKey(state, move.key), taken: null };
};
