// Nemia's required labels (packages/agent-orchestrator/contracts/label-required.contract.ts and
// packages/agent-orchestrator/src/label-spelling/label-spelling.ts, emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e), made
// self-contained: `labelsMissing`, its whole spec and its helpers word for word, '@emyann/tsverify' read as '../../src/contract.ts'.
// `LabelGiven` and `LabelValueRule` (contracts/label-values.contract.ts) are written inline; `labelsMissing` reaches nothing else of
// label-spelling.ts. The code dedupes the keys by a `Set`, filters, and searches the rules inside its `.map`. 0.9.2 proves every law;
// 0.10.1 leaves `saysWhatTheKeyTakes` bounded. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/** A label a write gives: its key and its value, as the write sets them. */
export type LabelGiven = { readonly key: string; readonly value: string };

/** A key a factory names, and the values it takes for it. */
export type LabelValueRule = { readonly key: string; readonly values: readonly string[] };

/** A key the card misses: the key, and the values the factory takes for it, none where the factory lists none. */
export type LabelMissing = { readonly key: string; readonly takes: readonly string[] };

/** Whether `labels` give `key` a value: a label of that key whose value is not empty. */
const carried = (labels: readonly LabelGiven[], key: string) => labels.some((label) => label.key === key && label.value !== '');

/** Whether the factory requires `key`. */
const required = (keys: readonly string[], key: string) => keys.includes(key);

/** Whether a rule of the factory names `key`. */
const named = (rules: readonly LabelValueRule[], key: string) => rules.some((rule) => rule.key === key);

/** Whether `takes` lists the values a rule of the factory names for `key`, no more and no fewer. */
const takesOf = (rules: readonly LabelValueRule[], key: string, takes: readonly string[]) =>
  rules.some(
    (rule) =>
      rule.key === key && rule.values.every((value) => takes.includes(value)) && takes.every((value) => rule.values.includes(value)),
  );

const labelsMissingSpec = spec<
  (keys: readonly string[], rules: readonly LabelValueRule[], labels: readonly LabelGiven[]) => readonly LabelMissing[]
>({
  ensures: {
    everyMissingAnswered: {
      description: 'A key the factory requires that no label of the card gives a value is answered as missing',
      condition: ({ input: [keys, , labels], output }) =>
        keys.every((key) => carried(labels, key) || output.some((missing) => missing.key === key)),
    },
    onlyRequiredAndAbsent: {
      description:
        'Every key answered is one the factory requires and the card gives no value: a key it requires not, or one the card carries, is never answered',
      condition: ({ input: [keys, , labels], output }) =>
        output.every((missing) => required(keys, missing.key) && !carried(labels, missing.key)),
    },
    eachKeyOnce: {
      description: 'A key is answered once, however many times the factory names it',
      condition: ({ output }) => output.every((missing, i) => output.every((other, j) => j <= i || other.key !== missing.key)),
    },
    saysWhatTheKeyTakes: {
      description:
        'Each key answered says the values the factory takes for it, as its labelValues lists them, and none where it lists none',
      condition: ({ input: [, rules], output }) =>
        output.every((missing) => (named(rules, missing.key) ? takesOf(rules, missing.key, missing.takes) : missing.takes.length === 0)),
    },
  },
});

/** `labelsMissing`'s type, which src/label-spelling/label-spelling.ts takes: it then imports nothing of tsverify. */
export type LabelsMissing = Implementation<typeof labelsMissingSpec>;

/**
 * Which of the keys a factory requires the labels of a card give no value, each once with the values the factory takes for it (none
 * where it lists none). Pure, and proved by `contracts/label-required.contract.ts`.
 * @param keys The keys the factory requires.
 * @param rules The keys the factory names, each with the values it takes.
 * @param labels The labels the card carries.
 */
export const labelsMissing: LabelsMissing = (keys, rules, labels) =>
  [...new Set(keys)]
    .filter((key) => !labels.some((label) => label.key === key && label.value !== ''))
    .map((key) => ({ key, takes: rules.find((rule) => rule.key === key)?.values ?? [] }));
