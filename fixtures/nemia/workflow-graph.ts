// Nemia's workflow graph node (packages/agent-orchestrator/contracts/workflow-graph.contract.ts and
// packages/agent-orchestrator/src/summary/input-graph/input-graph.ts, emyann/nemia main at 5e936db01367f5a95939f28de512960adcdd470e),
// made self-contained: `nodeOf`, its whole spec and the helper `endingRoutes` word for word, '@emyann/tsverify' read as
// '../../src/contract.ts'. `NodeKind`, `NodeCard` (packages/objects/src/words.ts) and `GraphNode` (packages/objects/src/graph.ts, an
// Effect schema) are written inline, the last as the type its schema makes. `DEFAULT_ROUNDS` and `thingOf` are not reached by
// `nodeOf` and are left out. 0.9.2 proves every law; 0.10.1 leaves `endsOnlyOnACondition` bounded. `test/nemia.test.ts` pins every
// verdict.
import { type Implementation, spec } from '../../src/contract.ts';

/**
 * What a card node does (`card:` of a step): add the cards of a list it is given (`create`), edit labels and bodies (`patch`: the run's own
 * card, sent back, where it has no list), or remove cards that are not started (`delete`).
 */
export const NODE_CARDS = ['create', 'patch', 'delete'] as const;

/** One of `NODE_CARDS`. */
export type NodeCard = (typeof NODE_CARDS)[number];

/**
 * What a node of a workflow is, the word its file writes as `kind:` and its graph serves: a step, a condition that routes, a
 * node that starts a run of another workflow, a card node that sends the run's card back to the inbox, a command run with no
 * session, or a wait node that runs nothing and passes when its conditions are True.
 */
export const NODE_KINDS = ['step', 'condition', 'workflow', 'card', 'command', 'wait'] as const;

/** One of `NODE_KINDS`. */
export type NodeKind = (typeof NODE_KINDS)[number];

/** One node of the graph: a step, a condition with the routes it ends on, a node that starts a run or files a card, a command or a wait. */
export type GraphNode = {
  readonly name: string;
  readonly kind: NodeKind;
  readonly ends?: string[];
  readonly workflow?: string;
  readonly card?: NodeCard;
  readonly forEach?: string;
};

/**
 * A node as the graph reads it: the keys its edges and its node are worked out from. `routes` is a condition's, each route to the nodes
 * it starts, none where the route ends the run.
 */
export type GraphStep = {
  readonly name: string;
  readonly kind: NodeKind;
  readonly after: readonly string[];
  readonly consumes?: readonly string[];
  readonly produces?: string;
  readonly loop?: string;
  readonly rounds?: number;
  readonly routes?: Readonly<Record<string, readonly string[]>>;
  readonly workflow?: string;
  readonly card?: NodeCard;
  readonly run?: string;
  readonly waitsFor?: readonly string[];
  readonly forEach?: string;
  readonly route?: { readonly kind: string; readonly from?: string };
};

const nodeOfSpec = spec<(step: GraphStep) => GraphNode>({
  /** Which routes end the run, where the node has a condition's routes, is the code's, held in full by `src/summary/graph.test.ts`. */
  open: ['output.ends'],
  ensures: {
    namedByItsStep: {
      description: "A node is named by its file's name",
      condition: ({ input: [step], output }) => output.name === step.name,
    },
    kindOfItsFile: {
      description: 'A node is of the kind its file says, whatever keys it holds',
      condition: ({ input: [step], output }) => output.kind === step.kind,
    },
    namesItsCard: {
      description: 'A node names what its card node does (create, patch or delete), and names none where its file names none',
      condition: ({ input: [step], output }) => output.card === step.card,
    },
    namesItsWorkflow: {
      description: 'A node names the workflow it starts a run of, and names none where its file names none',
      condition: ({ input: [step], output }) => output.workflow === step.workflow,
    },
    onceForEachPart: {
      description: 'A node runs once per part exactly when its file names the list to run for each item of, and names that list',
      condition: ({ input: [step], output }) => output.forEach === step.forEach,
    },
    /**
     * The full law, "ends the run on the routes of its condition that start no node, in the order its file writes them", is narrowed
     * here to what tsverify proves today: a map's keys and values are not read by its solver, which leaves it `bounded`;
     * `src/summary/graph.test.ts` (`nodeOf`, a condition's routes) holds the full law until a release proves it.
     */
    endsOnlyOnACondition: {
      description: 'A node whose file names no routes ends the run on none, and a node says none rather than an empty list',
      condition: ({ input: [step], output }) =>
        (step.routes !== undefined || output.ends === undefined) && (output.ends === undefined || output.ends.length > 0),
    },
  },
});

/** `nodeOf`'s type, which `src/summary/input-graph/input-graph.ts` takes. */
export type NodeOf = Implementation<typeof nodeOfSpec>;

/**
 * A step as a node of the graph: its name and kind, its ends where it has any, the workflow it starts a run of where it has one,
 * what a card node does (`card`), and the
 * list it acts on one item at a time (`forEach`). Pure; its laws are `contracts/workflow-graph.contract.ts`'s.
 * @param step The step.
 */
export const nodeOf: NodeOf = (step) => ({
  name: step.name,
  kind: step.kind,
  ...(endingRoutes(step).length > 0 ? { ends: endingRoutes(step) } : {}),
  ...(step.workflow !== undefined ? { workflow: step.workflow } : {}),
  ...(step.card !== undefined ? { card: step.card } : {}),
  ...(step.forEach !== undefined ? { forEach: step.forEach } : {}),
});

/** The routes of a condition on which the run ends: those that start no node, in the order its file writes them. */
const endingRoutes = (step: GraphStep) => Object.keys(step.routes ?? {}).filter((route) => (step.routes?.[route] ?? []).length === 0);

