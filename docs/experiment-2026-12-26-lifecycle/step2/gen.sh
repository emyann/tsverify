#!/usr/bin/env bash
# Puts a case of step 2 into a clone of Nemia: the checker, the harness, the case's world, and the helpers of one of the clone's own
# test files up to its first test, unchanged but for its per-test hooks, with a door (`W`) appended.
#   gen.sh <clone> <case> <package folder> <test file whose helpers are taken> <world file>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
clone=$1; name=$2; pkg=$3; from=$4; world=$5
t="$clone/$pkg/$(dirname "$from")"
src="$clone/$pkg/$from"
first=$(grep -n '^test(\|^describe(' "$src" | head -1 | cut -d: -f1)
{
  sed -n "1,$((first - 1))p" "$src" | sed -e '/^beforeEach(() => {$/,/^});$/d' -e '/^afterEach(() => {$/,/^});$/d' -e '/^afterEach(/d'
  cat "$here/$name-door.ts.txt"
} > "$t/pilot-prelude.gen.ts"
cp "$here/checker.ts" "$t/pilot-checker.ts"
cp "$here/harness.ts" "$t/pilot-harness.ts"
cp "$here/crash.ts" "$t/pilot-crash.ts"
cp "$here/$world" "$t/pilot.test.ts"
