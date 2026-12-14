// Nemia's chart scale (apps/web/contracts/chart-scale.contract.ts and apps/web/src/lib/chart.ts, emyann/nemia main at
// 5e936db01367f5a95939f28de512960adcdd470e), made self-contained: `spanOf` and the declared `shareOf` it calls, both specs
// whole and their helpers word for word, '@emyann/tsverify' read as '../../src/contract.ts'. `sparkPoint`, its spec and its
// helper `aDay` are left out: neither function reaches them. `spanOf` reads no array: it calls `shareOf` twice, the second time
// under a branch. 0.9.2 proves `onTheAxis`; 0.10.1 leaves it unknown. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/** The whole track, in the thousandths a share is counted in. */
const WHOLE = 1000;

/**
 * A range bar's two ends as shares of its axis, in thousandths, and whether a time runs past the axis's end, which draws the bar open
 * there.
 */
export type Span = { readonly from: number; readonly to: number; readonly past: boolean };

/** A figure a chart is handed: a count, a cost or a time in whole units of its own, never below zero, well within what a double counts. */
const aFigure = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1_000_000_000_000;

/** An axis a chart is drawn on: a length of whole units above zero. */
const anAxis = (n: number) => aFigure(n) && n > 0;

/** Whether a share, in thousandths, is the one nearest to a value's place on its axis, a half rounded up. */
const nearShare = (share: number, value: number, axis: number) => {
  const off = 2 * (share * axis - WHOLE * value);
  return off > -axis && off <= axis;
};

const shareOfSpec = spec<(value: number, axis: number) => number>({
  requires: ({ input: [value, axis] }) => aFigure(value) && anAxis(axis),
  ensures: {
    onTheTrack: {
      description: "A rule's fill is never below nothing nor past the track's end",
      condition: ({ output }) => output >= 0 && output <= WHOLE,
    },
    inWholeThousandths: {
      description: 'A rule fills a whole number of thousandths of the track',
      condition: ({ output }) => Number.isInteger(output),
    },
    fullAtTheAxis: {
      description: 'A value at or past the end of the axis fills the whole track',
      condition: ({ input: [value, axis], output }) => value < axis || output === WHOLE,
    },
    inProportionWithin: {
      description: 'A value inside the axis fills its share of the track, to the nearest thousandth',
      condition: ({ input: [value, axis], output }) => value > axis || nearShare(output, value, axis),
    },
  },
});

/** `shareOf`'s type, which src/lib/chart.ts takes. */
export type ShareOf = Implementation<typeof shareOfSpec>;

const spanOfSpec = spec<(median: number, slowest: number, axis: number) => Span>({
  requires: ({ input: [median, slowest, axis] }) => aFigure(median) && aFigure(slowest) && anAxis(axis),
  ensures: {
    onTheAxis: {
      description: 'The bar starts no earlier than the axis and ends no later than its end, its median never past its slowest end',
      condition: ({ output }) => output.from >= 0 && output.from <= output.to && output.to <= WHOLE,
    },
    medianAtItsShare: {
      description: 'A median inside the axis is drawn at its share of it, and one past it at the end',
      condition: ({ input: [median, , axis], output }) => median > axis || nearShare(output.from, median, axis),
    },
    slowestAtItsShare: {
      description: 'A slowest tenth inside the axis and no faster than the median ends the whisker at its share of the axis',
      condition: ({ input: [median, slowest, axis], output }) => slowest > axis || slowest < median || nearShare(output.to, slowest, axis),
    },
    medianPastTheEnd: {
      description: "A median past the axis's end is drawn at the end",
      condition: ({ input: [median, , axis], output }) => median <= axis || output.from === WHOLE,
    },
    noWhiskerWhenFaster: {
      description: 'A slowest tenth faster than the median draws no whisker: the bar ends at the median',
      condition: ({ input: [median, slowest], output }) => slowest >= median || output.to === output.from,
    },
    pastExactlyBeyondTheAxis: {
      description: 'The bar is open at its end exactly when the median or the slowest tenth runs past the axis',
      condition: ({ input: [median, slowest, axis], output }) => output.past === (median > axis || slowest > axis),
    },
    pastReachesTheEnd: {
      description: 'A bar open at its end reaches the end of the axis',
      condition: ({ output }) => !output.past || output.to === WHOLE,
    },
  },
});

/** `spanOf`'s type, which src/lib/chart.ts takes. */
export type SpanOf = Implementation<typeof spanOfSpec>;

/**
 * A rule's fill as a share of its track, in whole thousandths: the value over the axis rounded, and the whole track (1000)
 * from the axis's end on.
 * @public tsverify proves it through this export.
 * @param value The figure in whole units of its own (cents, milliseconds), never below zero.
 * @param axis The length the track stands for, above zero.
 */
export const shareOf: ShareOf = (value: number, axis: number) => (value >= axis ? 1000 : Math.round((1000 * value) / axis));

/**
 * A range bar's two ends as shares of its axis, in whole thousandths: the median, and the slowest tenth, which ends the
 * whisker at the median where it is
 * faster and at the axis's end, open, where either runs past the axis.
 * @public tsverify proves it through this export.
 * @param median The median, never below zero.
 * @param slowest The time of the slowest tenth, never below zero.
 * @param axis The length the bar stands for, above zero.
 */
export const spanOf: SpanOf = (median: number, slowest: number, axis: number) => {
  const from = shareOf(median, axis);
  const past = median > axis || slowest > axis;
  if (past) return { from, to: 1000, past };
  return { from, to: slowest < median ? from : shareOf(slowest, axis), past };
};
