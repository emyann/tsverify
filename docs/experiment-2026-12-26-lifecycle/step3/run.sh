#!/usr/bin/env bash
# Runs one case of step 3 on one commit of Nemia, through the packed entry. One at a time: a run holds up to 1 GB.
#   run.sh <a clone of emyann/nemia, installed; only read> <the tarball of npm pack> <a folder to work in> <teardown|duty|gate> <buggy|fixed>
# The folder has to be on a disk and outside both repositories. It gets a copy of the commit whose packages are links to the clone's.
# BUDGETS, SWITCHES, MS and PATIENCE are read by shared.ts.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
clone=$(cd "$1" && pwd); tarball=$(realpath "$2"); mkdir -p "$3"; work=$(cd "$3" && pwd); name=$4; which=$5
case $name-$which in
  teardown-buggy) commit=ef3a0293ca;; teardown-fixed) commit=116bf7fb5e;;
  duty-buggy) commit=4c8d78975f;; duty-fixed) commit=e30b6c8a7e;;
  gate-buggy) commit=8d9690366d;; gate-fixed) commit=46bd53377b;;
  *) echo "no such case: $name $which" >&2; exit 2;;
esac
copy=$work/$name-$which
if [ ! -d "$copy" ]; then
  mkdir -p "$copy/node_modules"
  git -C "$clone" archive "$commit" package.json tsconfig.base.json vite.config.ts packages tools apps/cli apps/api | tar x -C "$copy"
  for e in "$clone"/node_modules/* "$clone/node_modules/.bin"; do
    b=$(basename "$e")
    case $b in
      @*) mkdir -p "$copy/node_modules/$b"; for s in "$e"/*; do ln -s "$s" "$copy/node_modules/$b/"; done;;
      # A workspace's link stays relative, so it is the copy's own.
      *) if [ -L "$e" ]; then cp -P "$e" "$copy/node_modules/"; else ln -s "$e" "$copy/node_modules/"; fi;;
    esac
  done
  # Real folders, not links: Vite writes its config cache there.
  for p in agent-orchestrator agent-runtime objects; do
    q=$copy/packages/$p/node_modules; mkdir -p "$q"
    for e in "$clone/packages/$p/node_modules"/*; do if [ -e "$e" ]; then ln -s "$e" "$q/"; fi; done
  done
fi
# The entry as a project installs it, in the place of the link to the clone's own.
own=$copy/node_modules/@emyann/tsverify
rm -rf "$own"; mkdir -p "$own"; tar xzf "$tarball" -C "$own" --strip-components=1

# Nemia's own test helpers, as the two passes before took them, then the world and what the worlds share.
t=$copy/packages/agent-orchestrator/test
case $name in
  duty) bash "$here/../step2/gen.sh" "$copy" duty packages/agent-orchestrator test/duties.test.ts duty-world.ts;;
  gate) bash "$here/../step2/gen.sh" "$copy" gate packages/agent-orchestrator test/gate-files-walk.boundary.test.ts gate-world.ts;;
  teardown)
    mkdir -p "$work/gen"; cp "$here"/../pilot/{gen.sh,checker.ts,teardown-world.ts} "$work/gen/"
    ln -sfn "$copy" "$work/gen/$name-$which"; bash "$work/gen/gen.sh" "$name-$which";;
esac
cp "$here/shared.ts" "$t/shared.ts"; cp "$here/$name-world.ts" "$t/pilot.test.ts"

mkdir -p "$work/tmp" "$work/out"
export WF_ROOT=$(mktemp -d "$work/tmp/wf-XXXX") AE_ROOT=$(mktemp -d "$work/tmp/ae-XXXX") TMPDIR=$work/tmp OUT=$work/out/$name-$which${TAG:+-$TAG}.txt
rm -f "$OUT"; cd "$copy/packages/agent-orchestrator"
/usr/bin/time -f 'wall %e s, peak %M KB' npx vitest run test/pilot.test.ts > "$OUT.log" 2>&1 || { tail -40 "$OUT.log"; exit 1; }
tail -1 "$OUT.log" >> "$OUT"
cat "$OUT"
