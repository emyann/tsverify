/**
 * A tiny explicit-state checker over real code. A world is made fresh for each schedule: its actors are real programs, each given a
 * `gate` it must pass before every call to the shared state. The checker lets exactly one parked actor through at a time, so a schedule
 * is the sequence of choices made, and explores them depth first by running again from the start (stateless model checking).
 * It knows nothing of what the actors are.
 */
/** Passed before a call to the shared state; `note` says a call made in the same step as the one before, which passes no gate. */
export type Gate = ((label: string) => Promise<void>) & { readonly note: (label: string) => void };
export type Actor = { readonly name: string; readonly run: (gate: Gate) => Promise<unknown> };
export type World = {
  readonly actors: readonly Actor[];
  /** Called once every actor is over, with each one's result or error: the invariant's violation in words, or null. */
  readonly check: (ended: Readonly<Record<string, { ok: boolean; value: unknown }>>) => Promise<string | null>;
};
export type Step = { readonly actor: string; readonly label: string; readonly enabled: readonly string[]; readonly then: string[] };
export type Ran = { readonly choices: readonly number[]; readonly trace: readonly Step[]; readonly violation: string | null };

/** One schedule: the choices of `prefix`, then whoever went last for as long as it can go on. */
export async function runOne(make: () => Promise<World>, prefix: readonly number[], stuckMs = 60_000) {
  const world = await make();
  const trace: Step[] = [];
  const parked = new Map<string, { label: string; go: () => void }>();
  const ended: Record<string, { ok: boolean; value: unknown }> = {};
  let wake = () => {};
  const moved = () => wake();
  for (const actor of world.actors) {
    const pass = (label: string) =>
      new Promise<void>((go) => {
        if (parked.has(actor.name)) throw new Error(`${actor.name} reached two gates at once (${parked.get(actor.name)?.label}, ${label})`);
        parked.set(actor.name, { label, go });
        moved();
      });
    const note = (label: string) => void trace.findLast((step) => step.actor === actor.name)?.then.push(label);
    const gate: Gate = Object.assign(pass, { note });
    actor.run(gate).then(
      (value) => void ((ended[actor.name] = { ok: true, value }), moved()),
      (value) => void ((ended[actor.name] = { ok: false, value }), moved()),
    );
  }
  const live = () => world.actors.filter((a) => !(a.name in ended));
  const quiet = async () => {
    while (live().some((a) => !parked.has(a.name))) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`stuck: ${live().map((a) => a.name).join(', ')} neither parked nor over`)), stuckMs);
        wake = () => (clearTimeout(timer), resolve());
      });
    }
  };
  const choices: number[] = [];
  const widths: number[] = [];
  let last: string | undefined;
  for (;;) {
    await quiet();
    const enabled = live().map((a) => a.name);
    if (enabled.length === 0) break;
    const stay = last !== undefined && enabled.includes(last) ? enabled.indexOf(last) : 0;
    // A choice is an offset from the actor that goes on by default, so every sibling of a step is reached by counting up.
    const choice = prefix[choices.length] ?? 0;
    const name = enabled[(stay + choice) % enabled.length];
    const at = parked.get(name);
    if (at === undefined) throw new Error(`choice ${choice} names no parked actor among ${enabled.join(', ')}`);
    trace.push({ actor: name, label: at.label, enabled, then: [] });
    choices.push(choice);
    widths.push(enabled.length);
    parked.delete(name);
    last = name;
    at.go();
  }
  return { choices, widths, trace, violation: await world.check(ended) };
}

/** How many times a schedule switched away from an actor that could have gone on. */
const preemptions = (trace: readonly Step[]) =>
  trace.filter((step, k) => k > 0 && trace[k - 1].actor !== step.actor && step.enabled.includes(trace[k - 1].actor)).length;

/**
 * Every schedule of the world, depth first, each from a fresh world; with `bound`, only those of at most that many preemptions.
 * Stops at the first violation unless `all`.
 */
export async function explore(make: () => Promise<World>, options: { bound?: number; all?: boolean; say?: (line: string) => void; seen?: (ran: Ran) => void } = {}) {
  const say = options.say ?? (() => {});
  const found: Ran[] = [];
  let schedules = 0;
  let steps = 0;
  let skipped = 0;
  let prefix: number[] | null = [];
  while (prefix !== null) {
    const ran = await runOne(make, prefix);
    const within = options.bound === undefined || preemptions(ran.trace) <= options.bound;
    if (within) {
      options.seen?.(ran);
      schedules += 1;
      steps += ran.trace.length;
      if (ran.violation !== null) {
        found.push(ran);
        say(`schedule ${schedules}: VIOLATION ${ran.violation}`);
        if (!options.all) break;
      }
    } else skipped += 1;
    // The next prefix: the deepest choice that has a sibling left, taken, and everything after it dropped. A branch already past the
    // bound at depth k is past it below k too, so its siblings are tried from the first step that went over.
    let k = ran.choices.length - 1;
    if (!within) {
      let seen = 0;
      for (let j = 1; j < ran.trace.length; j++) {
        const step = ran.trace[j];
        if (ran.trace[j - 1].actor !== step.actor && step.enabled.includes(ran.trace[j - 1].actor)) seen += 1;
        if (seen > (options.bound ?? 0)) {
          k = j;
          break;
        }
      }
    }
    while (k >= 0 && ran.choices[k] + 1 >= ran.widths[k]) k -= 1;
    prefix = k < 0 ? null : [...ran.choices.slice(0, k), ran.choices[k] + 1];
  }
  return { schedules, steps, skipped, found };
}

/** A schedule as lines a person reads: who went, through which call, and who else could have. */
export const told = (ran: Ran) =>
  ran.trace.map((s, k) => `${String(k + 1).padStart(3)}  ${s.actor.padEnd(6)} ${[s.label, ...s.then].join(' > ')}${s.enabled.length > 1 ? `   (could also: ${s.enabled.filter((n) => n !== s.actor).join(', ')})` : ''}`);
