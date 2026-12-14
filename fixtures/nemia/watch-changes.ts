// Nemia's watch changes (packages/agent-orchestrator/contracts/watch-changes.contract.ts and
// packages/agent-orchestrator/src/list-watch/list-watch.ts, emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e), made
// self-contained: `watchChanges`, its whole spec and its helpers word for word, '@emyann/tsverify' read as '../../src/contract.ts'.
// `WatchEventType` (packages/objects/src/words.ts) is written inline with its `WATCH_EVENT_TYPES`. The code's `.find` inside a
// `.map` callback and the law's `versionIn` `.find` inside `output.every` search the same array by the same key. 0.9.2 proves every
// law; 0.10.1 leaves `modifiedOnlyTheChanged` bounded. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/**
 * What a watch of a list says, in Kubernetes' words: an object it holds that the watcher was not sent (`ADDED`), one sent that changed
 * (`MODIFIED`), one sent that it no longer holds (`DELETED`), and a mark that every change up to a `resourceVersion` was sent
 * (`BOOKMARK`), the first of which ends the initial state.
 */
export const WATCH_EVENT_TYPES = ['ADDED', 'MODIFIED', 'DELETED', 'BOOKMARK'] as const;

/** One of `WATCH_EVENT_TYPES`. */
export type WatchEventType = (typeof WATCH_EVENT_TYPES)[number];

/** What a watch says of one object, as `objects` names them (`WATCH_EVENT_TYPES` but `BOOKMARK`). */
export type WatchChangeType = Exclude<WatchEventType, 'BOOKMARK'>;

/**
 * An object of a list, by its key, unique in the list, and its version: the object as its list's route compares it, its JSON as served.
 */
export type Versioned = { readonly key: string; readonly version: string };

/** What a watch sends of one object: what happened to it, and its key. */
export type WatchChange = { readonly type: WatchChangeType; readonly key: string };

/** Whether no key is in `objects` twice, as a list names each object once. */
const distinct = (objects: readonly Versioned[]) => objects.every((o, i) => !objects.slice(0, i).some((p) => p.key === o.key));

/** Whether `objects` holds the object of `key`. */
const holds = (objects: readonly Versioned[], key: string) => objects.some((o) => o.key === key);

/** The version `objects` holds of `key`, undefined where it holds none. */
const versionIn = (objects: readonly Versioned[], key: string) => objects.find((o) => o.key === key)?.version;

const watchChangesSpec = spec<(sent: readonly Versioned[], now: readonly Versioned[]) => WatchChange[]>({
  requires: ({ input: [sent, now] }) => distinct(sent) && distinct(now),
  /**
   * Narrowed to what tsverify proves today: each change said is the right one (the three `…OnlyThe…` laws). The other halves — every
   * object new now is ADDED, every one sent at another version MODIFIED, every one gone DELETED — and that no object is said twice run out
   * of the solver's work through the `filter` of the result (the last on some runs and not others), and are held whole by
   * `src/list-watch/list-watch.test.ts` until tsverify card `src-a-filter-s-result-is-pro-p25m` (a filter's result proved to keep every
   * element that passes) restores them here; tsverify 0.9.0 still leaves each `bounded`.
   */
  ensures: {
    addedOnlyTheNew: {
      description: 'An object ADDED is one the list holds now and the watcher was never sent',
      condition: ({ input: [sent, now], output }) => output.every((c) => c.type !== 'ADDED' || (holds(now, c.key) && !holds(sent, c.key))),
    },
    modifiedOnlyTheChanged: {
      description: 'An object MODIFIED is one the list holds now at another version than the one the watcher was sent',
      condition: ({ input: [sent, now], output }) =>
        output.every(
          (c) => c.type !== 'MODIFIED' || (holds(now, c.key) && holds(sent, c.key) && versionIn(sent, c.key) !== versionIn(now, c.key)),
        ),
    },
    deletedOnlyTheGone: {
      description: 'An object DELETED is one the watcher was sent and the list no longer holds',
      condition: ({ input: [sent, now], output }) =>
        output.every((c) => c.type !== 'DELETED' || (holds(sent, c.key) && !holds(now, c.key))),
    },
  },
});

/** `watchChanges`'s type, which `src/list-watch/list-watch.ts` takes. */
export type WatchChanges = Implementation<typeof watchChangesSpec>;

/**
 * What changed between the objects sent a watcher (`sent`) and those the list holds now (`now`): each object of `now` it was never sent,
 * ADDED; each it was sent at another version, MODIFIED; then each of `sent` the list no longer holds, DELETED. With nothing sent, every
 * object is ADDED: a watch's first read. The three are apart, so each key is said at most once.
 * @param sent The objects the watcher was sent, each by its key and its version.
 * @param now The objects the list holds now.
 */
export const watchChanges: WatchChanges = (sent, now) =>
  [
    ...now.map(
      (n) =>
        (!sent.some((s) => s.key === n.key)
          ? { type: 'ADDED', key: n.key }
          : sent.find((s) => s.key === n.key)?.version === n.version
            ? null
            : { type: 'MODIFIED', key: n.key }) satisfies WatchChange | null,
    ),
    ...sent.map((s) => (now.some((n) => n.key === s.key) ? null : { type: 'DELETED', key: s.key }) satisfies WatchChange | null),
  ].filter((c) => c !== null);
