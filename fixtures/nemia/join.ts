// Nemia's join (packages/agent-orchestrator/contracts/join.contract.ts and packages/agent-orchestrator/src/route/route.ts, emyann/nemia
// main at ad10261039cb5039630ec36b9ec9dda301d4c0db), made self-contained: `nodeFate` and the whole join contract word for word
// ('@emyann/tsverify' read as '../../src/contract.ts'), with the declared `stepMeaningOf` it calls, its table `STEP_MEANS` and the whole
// step-meaning contract (contracts/step-meaning.contract.ts, src/step-meaning/step-meaning.ts), and the undeclared `stopsFollowers`.
// `StepStatus` is written inline: objects' `STEP_STATUSES` and `StepStatusWord` (packages/objects/src/words.ts) and record.ts's
// `StepStatus = StepStatusWord`. The two contracts each define the same `STOPPING`, written once here (step-meaning's). Left out:
// route.ts's `tableRoute` and `scriptRoute`, step-meaning.ts's `satisfiesAfter`, `takesATry` and `breaksRun`, none of which `nodeFate`
// reaches, and the files' module comments.
// `nodeFate` calls `stepMeaningOf` over a `StepStatus` inside `.every` and `.some` callbacks. 0.9.2 proves every law; 0.10.2 leaves
// `readyExactlyWhenJoined`, `aStopStopsWhatIsOnItsRoute` and `skippedOnlyByARoute` bounded. `test/nemia.test.ts` pins every verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/** A step's word, as `nemia get runs` says it. */
export const STEP_STATUSES = [
  'pending',
  'running',
  'blocked',
  'unsigned',
  'checking',
  'verified',
  'unverified',
  'awaiting approval',
  'exhausted',
  'over budget',
  'budget exhausted',
  'denied',
  'failed (check)',
  'failed',
  'stopped',
  'lost',
  'skipped',
  'sent',
] as const;

/** One of `STEP_STATUSES`. */
export type StepStatusWord = (typeof STEP_STATUSES)[number];

export type StepStatus = StepStatusWord;

/**
 * What a step after this one does on it: it is filed on it (`satisfies`), passes it by as a route not taken (`passes`), is stopped by it
 * until a person answers or for good (`stops`), or waits while it is unfiled or at work (`waits`).
 */
export type StepFollows = 'satisfies' | 'passes' | 'stops' | 'waits';

/**
 * How a try takes a step on: a new session or the one it ended in (`session`), a new session alone, since none is left to continue
 * (`fresh`), its check again beside a session (`check`), or, once its session settled, a session that answers the question it asked
 * (`question`).
 */
export type StepTried = 'session' | 'fresh' | 'check' | 'question';

/** What a step not yet done is busy with: nothing filed yet (`unfiled`), its session (`session`), or its check (`check`). */
export type StepWork = 'unfiled' | 'session' | 'check';

/** Where a step stands to its budget: its tries cost its cap or more (`over`), or its harness cut its session at the cap (`cut`). */
export type StepBudget = 'over' | 'cut';

/** What one step word means to its readers. */
export type StepMeaning = {
  readonly follows: StepFollows;
  /** Whether its run is failed while the step stands so: the step broke, and only a person's try sends the run on. */
  readonly breaksRun: boolean;
  /** How a try takes it on, or null where no try is the way on. */
  readonly tried: StepTried | null;
  /** What it is busy with, or null where it is not at work. */
  readonly atWork: StepWork | null;
  /** Whether it waits at its gate for a person's approval. */
  readonly atGate: boolean;
  /** Whether its loop asked for a round past the rounds it allows, which only a person's word gives. */
  readonly outOfRounds: boolean;
  /** Where it stands to its budget, or null where its budget holds nothing. */
  readonly budget: StepBudget | null;
  /** Whether it signed off asking a person a question. */
  readonly asks: boolean;
  /** Whether it ended without a closeout the run accepts. */
  readonly closeoutRefused: boolean;
  /** Whether its harness denied it a call under `denials: fail`. */
  readonly deniedACall: boolean;
  /** Whether its check refused it or did not finish. */
  readonly checkFailed: boolean;
  /** Whether its check passed. */
  readonly checkPassed: boolean;
  /** Whether it is done on its own word, with no check to judge it. */
  readonly onItsWord: boolean;
  /** Whether it is a workflow node that filed its card or started its run. */
  readonly cardFiled: boolean;
  /** Whether its session failed, as the engine says it. */
  readonly sessionFailed: boolean;
  /** Whether the engine has no record of its task. */
  readonly taskLost: boolean;
};

/**
 * Whether `s` is one of `words`: over plain strings, so a law may name a word the status does not carry yet; a list and not a spread,
 * which the verifier does not read.
 */
const is = (s: string, words: readonly string[]) => words.includes(s);

/** The words that stop what follows: each a person's to answer, or a break. */
const STOPPING: readonly string[] = [
  'blocked',
  'unsigned',
  'awaiting approval',
  'exhausted',
  'over budget',
  'budget exhausted',
  'denied',
  'failed (check)',
  'failed',
  'stopped',
  'lost',
];

const stepMeaningSpec = spec<(status: StepStatus) => StepMeaning>({
  ensures: {
    satisfiesExactlyWhenDone: {
      description: 'A step after it is filed on it exactly when it was verified, done on its own word, or sent its card',
      condition: ({ input: [s], output }) => (output.follows === 'satisfies') === is(s, ['verified', 'unverified', 'sent']),
    },
    passesExactlyWhenSkipped: {
      description: 'A step after it passes it by exactly when its route was not taken: it neither satisfies nor stops',
      condition: ({ input: [s], output }) => (output.follows === 'passes') === is(s, ['skipped']),
    },
    stopsExactlyWhenItBrokeOrAwaitsAPerson: {
      description:
        'A step after it is stopped exactly when it broke, was lost, or waits on a person: a question, a refused closeout, a gate, its rounds, its budget, a denied call, a failed check',
      condition: ({ input: [s], output }) => (output.follows === 'stops') === is(s, STOPPING),
    },
    breaksExactlyWhenNoPersonIsAsked: {
      description: 'Its run is failed exactly while its session failed or stopped, its check failed, or its task was lost',
      condition: ({ input: [s], output }) => output.breaksRun === is(s, ['failed', 'stopped', 'failed (check)', 'lost']),
    },
    aBreakStops: {
      description: 'A step that breaks its run stops what follows it',
      condition: ({ output }) => !output.breaksRun || output.follows === 'stops',
    },
    triedBySessionAfterAnEnd: {
      description: 'A session, new or continued, takes on a step that ended unsigned, failed, stopped or denied',
      condition: ({ input: [s], output }) => (output.tried === 'session') === is(s, ['unsigned', 'failed', 'stopped', 'denied']),
    },
    aLostTaskOnlyFresh: {
      description: 'Only a fresh session takes on a step whose task was lost: the session to continue was the engine’s',
      condition: ({ input: [s], output }) => (output.tried === 'fresh') === is(s, ['lost']),
    },
    triedByCheckAfterAFailedCheck: {
      description: 'A step whose check failed is taken on by its check again or a session',
      condition: ({ input: [s], output }) => (output.tried === 'check') === is(s, ['failed (check)']),
    },
    triedByAnswerAfterAQuestion: {
      description: 'A step that signed off with a question is taken on by a session that answers it',
      condition: ({ input: [s], output }) => (output.tried === 'question') === is(s, ['blocked']),
    },
    aTryIsOnlyOfAStop: {
      description: 'A try is the way on only of a step that stops what follows',
      condition: ({ output }) => output.tried === null || output.follows === 'stops',
    },
    atWorkExactlyWhileItWaits: {
      description: 'A step is at work — unfiled, in its session, or at its check — exactly while what follows waits on it',
      condition: ({ output }) => (output.atWork !== null) === (output.follows === 'waits'),
    },
    unfiledIsPending: {
      description: 'Nothing of it filed exactly when it is pending',
      condition: ({ input: [s], output }) => (output.atWork === 'unfiled') === is(s, ['pending']),
    },
    inItsSessionIsRunning: {
      description: 'In its session exactly when it is running',
      condition: ({ input: [s], output }) => (output.atWork === 'session') === is(s, ['running']),
    },
    atItsCheckIsChecking: {
      description: 'At its check exactly when it is checking',
      condition: ({ input: [s], output }) => (output.atWork === 'check') === is(s, ['checking']),
    },
    aGateIsAwaitingApproval: {
      description: 'At its gate exactly when it awaits approval, which stops what follows and breaks nothing',
      condition: ({ input: [s], output }) =>
        output.atGate === is(s, ['awaiting approval']) && (!output.atGate || (output.follows === 'stops' && !output.breaksRun)),
    },
    outOfRoundsIsExhausted: {
      description: 'Out of rounds exactly when it is exhausted',
      condition: ({ input: [s], output }) => output.outOfRounds === is(s, ['exhausted']),
    },
    overItsCapIsOverBudget: {
      description: 'Over its cap exactly when it reads over budget',
      condition: ({ input: [s], output }) => (output.budget === 'over') === is(s, ['over budget']),
    },
    cutAtItsCapIsBudgetExhausted: {
      description: 'Cut at its cap exactly when its budget is exhausted',
      condition: ({ input: [s], output }) => (output.budget === 'cut') === is(s, ['budget exhausted']),
    },
    asksIsBlocked: {
      description: 'Asks a person a question exactly when it signed off blocked',
      condition: ({ input: [s], output }) => output.asks === is(s, ['blocked']),
    },
    closeoutRefusedIsUnsigned: {
      description: 'Its closeout refused exactly when it is unsigned',
      condition: ({ input: [s], output }) => output.closeoutRefused === is(s, ['unsigned']),
    },
    deniedACallIsDenied: {
      description: 'Denied a call exactly when it is denied',
      condition: ({ input: [s], output }) => output.deniedACall === is(s, ['denied']),
    },
    checkFailedIsFailedCheck: {
      description: 'Its check failed exactly when it reads failed (check)',
      condition: ({ input: [s], output }) => output.checkFailed === is(s, ['failed (check)']),
    },
    checkPassedIsVerified: {
      description: 'Its check passed exactly when it is verified',
      condition: ({ input: [s], output }) => output.checkPassed === is(s, ['verified']),
    },
    onItsWordIsUnverified: {
      description: 'Done on its own word exactly when it is unverified',
      condition: ({ input: [s], output }) => output.onItsWord === is(s, ['unverified']),
    },
    cardFiledIsSent: {
      description: 'Its card filed exactly when it is sent',
      condition: ({ input: [s], output }) => output.cardFiled === is(s, ['sent']),
    },
    sessionFailedIsFailed: {
      description: 'Its session failed exactly when it reads failed',
      condition: ({ input: [s], output }) => output.sessionFailed === is(s, ['failed']),
    },
    taskLostIsLost: {
      description: 'Its task lost exactly when it reads lost',
      condition: ({ input: [s], output }) => output.taskLost === is(s, ['lost']),
    },
  },
});

/** The function's type, which the code takes: it then imports nothing of tsverify. */
export type StepMeaningOf = Implementation<typeof stepMeaningSpec>;

/** A step's word, with the two the routing build adds to `StepStatus` (implement adds them there; this then reads `StepStatus`). */
export type NodeWord = StepStatus;

/** What a node not yet filed does on this pass. */
export type Fate = 'ready' | 'waits' | 'skipped' | 'unreachable';

/** A parent a follower may be filed on: work it did, or a card it filed (`sent`). */
const satisfies = (w: NodeWord) => w === 'verified' || w === 'unverified' || w === 'sent';

/** A route not taken: neither satisfies nor stops. */
const skipped = (w: NodeWord) => w === 'skipped';

const stops = (w: NodeWord) => STOPPING.includes(w);

/** Its condition answered a route that does not start it. */
const offRoute = (routes: readonly string[] | undefined, answered: string | undefined) =>
  routes !== undefined && answered !== undefined && !routes.includes(answered);

/** Its route is taken: no condition starts it, or its condition answered a route that starts it. */
const onRoute = (routes: readonly string[] | undefined, answered: string | undefined) =>
  routes === undefined || (answered !== undefined && routes.includes(answered));

const nodeFateSpec = spec<(routes: readonly string[] | undefined, answered: string | undefined, parents: readonly NodeWord[]) => Fate>({
  /**
   * Which of `waits` and `unreachable` a node no law places reads is the code's: the laws say only what must be ready, skipped or
   * stopped.
   */
  open: ['output'],
  ensures: {
    offItsRouteIsSkipped: {
      description: 'A node whose condition answered a route that does not start it is skipped',
      condition: ({ input: [routes, answered], output }) => !offRoute(routes, answered) || output === 'skipped',
    },
    everyParentSkippedIsSkipped: {
      description: 'A node every parent of which is skipped is skipped too: a skip spreads down the graph',
      condition: ({ input: [, , parents], output }) => !(parents.length > 0 && parents.every(skipped)) || output === 'skipped',
    },
    readyExactlyWhenJoined: {
      description:
        'A node is filed exactly when its route is taken, every parent is satisfied or skipped, and at least one ran — or it has none',
      condition: ({ input: [routes, answered, parents], output }) =>
        (output === 'ready') ===
        (onRoute(routes, answered) &&
          parents.every((p) => satisfies(p) || skipped(p)) &&
          (parents.length === 0 || parents.some(satisfies))),
    },
    aStopStopsWhatIsOnItsRoute: {
      description: 'A parent that stops what follows makes a node on its route unreachable, never ready and never skipped',
      condition: ({ input: [routes, answered, parents], output }) =>
        offRoute(routes, answered) || !parents.some(stops) || output === 'unreachable',
    },
    skippedOnlyByARoute: {
      description: 'A node is skipped only by a route not taken: its own, or every parent skipped',
      condition: ({ input: [routes, answered, parents], output }) =>
        output !== 'skipped' || offRoute(routes, answered) || (parents.length > 0 && parents.every(skipped)),
    },
  },
});

/** The function's type, which the code takes: it then imports nothing of tsverify. */
export type NodeFate = Implementation<typeof nodeFateSpec>;

/** What each word of a step means: its columns are the questions a reader asks, and each is stated by a law of the contract. */
const STEP_MEANS: Readonly<Record<StepStatus, StepMeaning>> = {
  pending: {
    follows: 'waits',
    breaksRun: false,
    tried: null,
    atWork: 'unfiled',
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  running: {
    follows: 'waits',
    breaksRun: false,
    tried: null,
    atWork: 'session',
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  checking: {
    follows: 'waits',
    breaksRun: false,
    tried: null,
    atWork: 'check',
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  blocked: {
    follows: 'stops',
    breaksRun: false,
    tried: 'question',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: true,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  unsigned: {
    follows: 'stops',
    breaksRun: false,
    tried: 'session',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: true,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  verified: {
    follows: 'satisfies',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: true,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  unverified: {
    follows: 'satisfies',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: true,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  'awaiting approval': {
    follows: 'stops',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: true,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  exhausted: {
    follows: 'stops',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: true,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  'over budget': {
    follows: 'stops',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: 'over',
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  'budget exhausted': {
    follows: 'stops',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: 'cut',
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  denied: {
    follows: 'stops',
    breaksRun: false,
    tried: 'session',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: true,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  'failed (check)': {
    follows: 'stops',
    breaksRun: true,
    tried: 'check',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: true,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  failed: {
    follows: 'stops',
    breaksRun: true,
    tried: 'session',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: true,
    taskLost: false,
  },
  stopped: {
    follows: 'stops',
    breaksRun: true,
    tried: 'session',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  lost: {
    follows: 'stops',
    breaksRun: true,
    tried: 'fresh',
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: true,
  },
  skipped: {
    follows: 'passes',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: false,
    sessionFailed: false,
    taskLost: false,
  },
  sent: {
    follows: 'satisfies',
    breaksRun: false,
    tried: null,
    atWork: null,
    atGate: false,
    outOfRounds: false,
    budget: null,
    asks: false,
    closeoutRefused: false,
    deniedACall: false,
    checkFailed: false,
    checkPassed: false,
    onItsWord: false,
    cardFiled: true,
    sessionFailed: false,
    taskLost: false,
  },
};

/**
 * What a step's word means (`STEP_MEANS`).
 * @param status The step's word, as a pass worked it out.
 * @public
 */
export const stepMeaningOf: StepMeaningOf = (status) => STEP_MEANS[status];

/**
 * A step in one of these stops what waits on it: for good where it broke, or until a person answers — a gate approved, a question met.
 * @param s The status of the step waited on.
 */
export const stopsFollowers = (s: StepStatus) => stepMeaningOf(s).follows === 'stops';

/**
 * What a node not yet filed does on this pass, from the routes of its condition that start it, its condition's answer and its parents'
 * words.
 * @param routes The routes of its condition that start it (`routesTo`), or undefined on a node no condition starts.
 * @param answered The route its condition answered, or undefined where it has not.
 * @param parents The words of the node's parents (`StepStatus`), as this pass reads them.
 */
export const nodeFate: NodeFate = (routes, answered, parents) => {
  if (routes !== undefined && answered !== undefined && !routes.includes(answered)) return 'skipped';
  if (parents.length > 0 && parents.every((p) => stepMeaningOf(p).follows === 'passes')) return 'skipped';
  if (parents.some((p) => stopsFollowers(p))) return 'unreachable';
  if (routes !== undefined && answered === undefined) return 'waits';
  const satisfied = (p: StepStatus) => stepMeaningOf(p).follows === 'satisfies';
  if (!parents.every((p) => satisfied(p) || stepMeaningOf(p).follows === 'passes')) return 'waits';
  return parents.length === 0 || parents.some(satisfied) ? 'ready' : 'waits';
};
