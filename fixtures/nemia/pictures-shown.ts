// Nemia's pictures shown (packages/agent-orchestrator/contracts/pictures-shown.contract.ts and
// packages/agent-orchestrator/src/filed/pictures/pictures.ts, emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e), made
// self-contained: `picturesShown`, its whole spec and its helpers word for word, '@emyann/tsverify' read as '../../src/contract.ts'. The
// contract imports nothing else; `PICTURE_BOUNDS` is not reached and is left out. The code's shown are a filter, sliced. 0.9.2 proves every
// law; 0.10.1 leaves `noHarnessShowsNone` bounded. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/** A format a model takes a picture in, closed: what the Messages API's image block takes. */
export type PictureType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';

/**
 * A picture handed to the run, as the filing read it: its name in the run's `inputs/`, its format read off its header (null where it is
 * none of `PictureType`, an SVG, a BMP, an AVIF, or a header that does not read), its size in bytes, and its sides in pixels (null where
 * the header does not give them).
 */
export type HandedPicture = {
  readonly name: string;
  readonly type: PictureType | null;
  readonly bytes: number;
  readonly width: number | null;
  readonly height: number | null;
};

/**
 * Why a picture is not shown, closed: `harness`, the step's harness shows none (its declaration lists no `pictures`, or it is a remote
 * agent); `format`, no format a model takes; `size`, more bytes than one picture may be; `sides`, a side past the bound or not read;
 * `count`, as many as one message shows were shown before it.
 */
export type HeldReason = 'harness' | 'format' | 'size' | 'sides' | 'count';

/** A picture held back: its name and why. */
export type PictureHeld = { readonly name: string; readonly reason: HeldReason };

/** What the first step is shown: the names of the pictures put in its first message, in the order handed, and each held back. */
export type PicturesShown = { readonly shown: readonly string[]; readonly held: readonly PictureHeld[] };

/** How many pictures one message shows (`count`), how many bytes one may be (`bytes`), and the longest side one may have (`side`). */
export type PictureBounds = { readonly count: number; readonly bytes: number; readonly side: number };

/** Whether `p` may be put before a model as it is: a format it takes, its bytes and both its sides within the bounds. */
const fits = (p: HandedPicture, bounds: PictureBounds) =>
  p.type !== null && p.bytes <= bounds.bytes && p.width !== null && p.height !== null && p.width <= bounds.side && p.height <= bounds.side;

/** Whether the picture named `a` is handed before the one named `b`: `b` at a place after `a`'s (names are each handed once). */
const handedBefore = (handed: readonly HandedPicture[], a: string, b: string) =>
  handed.some((p, j) => p.name === a && handed.some((q, k) => k > j && q.name === b));

const picturesShownSpec = spec<(handed: readonly HandedPicture[], shows: boolean, bounds: PictureBounds) => PicturesShown>({
  requires: ({ input: [handed, , bounds] }) =>
    handed.every((p, i) => handed.every((o, j) => j <= i || o.name !== p.name)) &&
    handed.every((p) => Number.isSafeInteger(p.bytes) && p.bytes >= 0) &&
    handed.every((p) => (p.width === null || Number.isSafeInteger(p.width)) && (p.height === null || Number.isSafeInteger(p.height))) &&
    Number.isSafeInteger(bounds.count) &&
    bounds.count > 0 &&
    Number.isSafeInteger(bounds.bytes) &&
    bounds.bytes > 0 &&
    Number.isSafeInteger(bounds.side) &&
    bounds.side > 0,
  ensures: {
    noneLost: {
      description: 'Every picture handed is either shown or held back',
      condition: ({ input: [handed], output }) =>
        handed.every((p) => output.shown.includes(p.name) || output.held.some((h) => h.name === p.name)),
    },
    heldIsNotShown: {
      description: 'No picture held back is shown',
      condition: ({ output }) => output.held.every((h) => !output.shown.includes(h.name)),
    },
    onlyWhatWasHanded: {
      description: 'Every picture said, shown or held, was handed',
      condition: ({ input: [handed], output }) =>
        output.shown.every((s) => handed.some((p) => p.name === s)) && output.held.every((h) => handed.some((p) => p.name === h.name)),
    },
    noneShownTwice: {
      description: 'No picture is shown twice',
      condition: ({ output }) => output.shown.every((s, i) => output.shown.every((o, j) => j <= i || o !== s)),
    },
    noneHeldTwice: {
      description: 'No picture is held back twice',
      condition: ({ output }) => output.held.every((h, i) => output.held.every((o, j) => j <= i || o.name !== h.name)),
    },
    noHarnessShowsNone: {
      description: 'A step whose harness shows no picture is shown none, each held back for its harness',
      condition: ({ input: [, shows], output }) => shows || (output.shown.length === 0 && output.held.every((h) => h.reason === 'harness')),
    },
    harnessOnlyWhereItShowsNone: {
      description: 'A picture is held back for its harness only where the harness shows none',
      condition: ({ input: [, shows], output }) => !shows || output.held.every((h) => h.reason !== 'harness'),
    },
    whatIsShownFits: {
      description: 'A picture shown is in a format a model takes, within the bytes and the sides a picture may have',
      condition: ({ input: [handed, , bounds], output }) =>
        output.shown.every((name) => handed.some((p) => p.name === name && fits(p, bounds))),
    },
    asManyAsAMessageShows: {
      description: 'No more pictures are shown than one message shows',
      condition: ({ input: [, , bounds], output }) => output.shown.length <= bounds.count,
    },
    heldForWhatItIs: {
      description: 'A picture held back is held for what is true of it: no format, too many bytes, a side past the bound or not read',
      condition: ({ input: [handed, , bounds], output }) =>
        output.held.every((h) =>
          handed.some(
            (p) =>
              p.name === h.name &&
              (h.reason === 'harness' ||
                (h.reason === 'format' && p.type === null) ||
                (h.reason === 'size' && p.type !== null && p.bytes > bounds.bytes) ||
                (h.reason === 'sides' &&
                  p.type !== null &&
                  p.bytes <= bounds.bytes &&
                  (p.width === null || p.height === null || p.width > bounds.side || p.height > bounds.side)) ||
                (h.reason === 'count' && fits(p, bounds))),
          ),
        ),
    },
    countOnlyOnceFull: {
      description: 'A picture that fits is held back for the count only once as many as a message shows are shown',
      condition: ({ input: [, , bounds], output }) =>
        output.held.every((h) => h.reason !== 'count' || output.shown.length === bounds.count),
    },
    theFirstAreShown: {
      description: 'Where more fit than a message shows, the first handed are shown: each held for the count comes after every one shown',
      condition: ({ input: [handed], output }) =>
        output.held.every((h) => h.reason !== 'count' || output.shown.every((s) => handedBefore(handed, s, h.name))),
    },
    shownInTheOrderHanded: {
      description: 'The pictures shown are in the order they were handed',
      condition: ({ input: [handed], output }) =>
        output.shown.every((s, i) => i === 0 || handedBefore(handed, output.shown[i - 1] ?? '', s)),
    },
  },
});

/** Which pictures handed to a run its first step is shown, and why each other is held back. */
export type PicturesShownOf = Implementation<typeof picturesShownSpec>;

/**
 * Which pictures of `handed` the step is shown, in the order handed, and why each other is held: all held for its harness where it shows
 * none; else each held for its format, its bytes or its sides where it does not fit, and once as many as a message shows are shown, for
 * the count.
 * @param handed The pictures handed to the run, as the filing read each one's header.
 * @param shows Whether the step's harness shows a session a picture.
 * @param bounds How many pictures a message shows, and how large one may be.
 */
export const picturesShown: PicturesShownOf = (handed, shows, bounds) => {
  const sidesFit = (p: HandedPicture) => p.width !== null && p.height !== null && p.width <= bounds.side && p.height <= bounds.side;
  const fits = (p: HandedPicture) => shows && p.type !== null && p.bytes <= bounds.bytes && sidesFit(p);
  const reasonOf = (p: HandedPicture) => {
    const reason: HeldReason = !shows
      ? 'harness'
      : p.type === null
        ? 'format'
        : p.bytes > bounds.bytes
          ? 'size'
          : !sidesFit(p)
            ? 'sides'
            : 'count';
    return reason;
  };
  const shown = handed
    .filter(fits)
    .slice(0, bounds.count)
    .map((p) => p.name);
  const held = handed.filter((p) => !shown.includes(p.name)).map((p) => ({ name: p.name, reason: reasonOf(p) }));
  return { shown, held };
};
