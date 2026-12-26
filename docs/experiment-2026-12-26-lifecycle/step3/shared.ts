// What the three worlds share: an actor's program with Nemia's Run door wrapped, and the sweep, its reports written to a file.
import fs from 'node:fs';
import { Effect } from 'effect';
import { exploreEffects, NotSwept, type EffectSetup, type EffectStage } from '@emyann/tsverify/lifecycle/effect';
import { RunDoor } from '../src/runs/runs.store.ts';

/** The whole program an actor runs, its door wrapped where it is provided, on the budget swept. */
export const driven = (stage: EffectStage, program: any): any =>
  stage.budgeted(Effect.updateService(program, RunDoor as any, (door: any) => stage.through('door', door)));

/** One sweep for each group of `BUDGETS`, the groups apart by a space: `256,64,16,4 2048` is the default sweep, then one of 2048 alone. */
export const checked = async (setup: EffectSetup) => {
  const n = (name: string, or: number) => Number(process.env[name] ?? or);
  const limits = { switches: n('SWITCHES', 1), ms: n('MS', 300_000), patience: n('PATIENCE', 2000) };
  for (const group of (process.env.BUDGETS ?? '256,64,16,4').split(' ')) {
    const began = performance.now();
    const said: string[] = [];
    const log = console.log;
    console.log = (...x) => void said.push(x.join(' '));
    try {
      await exploreEffects(setup, { ...limits, budgets: group.split(',').map(Number) });
    } catch (e) {
      if (!(e instanceof NotSwept)) throw e;
      said.push(e.message);
    } finally {
      console.log = log;
    }
    fs.appendFileSync(process.env.OUT!, `== budgets ${group}, ${Math.round(performance.now() - began)} ms\n${said.join('\n')}\n`);
  }
};
