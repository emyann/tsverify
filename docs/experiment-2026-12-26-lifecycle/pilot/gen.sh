#!/usr/bin/env bash
# Puts the pilot into a clone: the checker, the world, and the clone's own teardown test helpers wrapped in a function, unchanged.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
t="$here/$1/packages/agent-orchestrator/test"
src="$t/teardown.test.ts"
root=$(grep -n '^const ROOT' "$src" | head -1 | cut -d: -f1)
desc=$(grep -n '^describe(' "$src" | head -1 | cut -d: -f1)
{
  sed -n "1,$((root - 1))p" "$src"
  echo 'const SHARED_ENV: Record<string, string | undefined> = { ...process.env };'
  echo 'const SHARED_STAGE = staged({ runWith: runEngine, main: told, engineOf, env: SHARED_ENV });'
  echo 'export function makeWorld() {'
  sed -n "${root},$((desc - 1))p" "$src" | sed 's|^const stage = staged(.*$|Object.assign(SHARED_ENV, ENV); const stage = SHARED_STAGE;|'
  echo '  return { ROOT, ENV, STARTED, stage, engine, tick, ticked, atWork, sign, failed, tasksOf, runEngine, counting, world };'
  echo '}'
} > "$t/pilot-prelude.gen.ts"
cp "$here/checker.ts" "$t/pilot-checker.ts"
cp "$here/teardown-world.ts" "$t/pilot.test.ts"
