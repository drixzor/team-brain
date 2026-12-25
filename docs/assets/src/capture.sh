#!/usr/bin/env bash
# Dev helper: regenerates docs/assets/src/shots/* from REAL `tb` output, run in a throwaway copy of the
# workspace so nothing in the repo is touched. Storage output uses the test suite's fake rclone, which
# maps a remote to a local folder, so no cloud account is involved. Run from anywhere:
#   bash docs/assets/src/capture.sh && node docs/assets/src/render.mjs
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
OUT="$REPO/docs/assets/src/shots"
TMP="$(mktemp -d)"
trap 'rm -rf "${TMP:?}"' EXIT
export FORCE_COLOR=1
mkdir -p "$OUT" "$TMP/ws" "$TMP/remote"

# a copy of the working tree (tracked + untracked, minus ignored), as its own fresh git repo
( cd "$REPO" && git ls-files -z --cached --others --exclude-standard | xargs -0 cp --parents -t "$TMP/ws" )
cd "$TMP/ws"
git init -q -b main
G=(git -c user.name=Demo -c user.email=demo@example.com)
tb() { node tools/tb.mjs "$@"; }
show() { echo "\$ $*"; "$@" 2>&1 || true; }

# 1. guardrail: the pre-commit hook refusing a bad commit
tb hooks install >/dev/null
"${G[@]}" add -A && "${G[@]}" commit -q -m "Initial workspace"
printf 'fake render' > projects/acme-example/deliverables/hero-render.psd
printf '# kickoff\nnotes without front-matter\n' > "projects/acme-example/notes/Kickoff Notes.md"
printf -- '---\ntitle: "Deploy notes"\ntype: note\nproject: acme-example\ndate: 2026-01-20\nstatus: draft\n---\ntoken ghp_%s\n' "$(printf 'a%.0s' {1..36})" > projects/acme-example/notes/deploy-notes.md
git add -A -f projects
{ echo '$ git add -A'; echo '$ git commit -m "Add hero render and kickoff notes"'; "${G[@]}" commit -m "x" 2>&1 || true; } > "$OUT/guardrail.ansi"
git reset -q && rm -f projects/acme-example/deliverables/hero-render.psd "projects/acme-example/notes/Kickoff Notes.md" projects/acme-example/notes/deploy-notes.md

# 2. scaffold: project, meeting, next id
{ show tb new-project fjord-coffee --name "Fjord Coffee Roasters" --client "Fjord Coffee Roasters"
  echo
  show tb new-meeting fjord-coffee packaging-kickoff --date 2026-03-02
  echo
  show tb next-id --date 2026-03-02; } > "$OUT/scaffold.ansi"

# 3. storage test: first without a remote, then connected
export FAKE_REMOTE="$TMP/remote" PATH="$REPO/tests/fixtures/bin:$PATH"
{ echo '$ tb storage test'; FAKE_REMOTES=other-remote tb storage test 2>&1 || true
  echo
  echo '$ rclone config        # create the remote, then set storage.remote'
  echo
  echo '$ tb storage test --write'; tb storage test --write 2>&1 || true; } > "$OUT/storage-test.ansi"

# 4. assets: drop heavy files, push, show the manifest state
sed -i 's/^storage_folder:.*/storage_folder: Fjord_Coffee/' projects/fjord-coffee/README.md
mkdir -p projects/fjord-coffee/assets/renders
printf 'psd-bytes' > projects/fjord-coffee/assets/label-design.psd
printf 'video' > projects/fjord-coffee/assets/renders/bag-turntable.mov
printf 'photo' > projects/fjord-coffee/assets/roastery-hero.tiff
{ show tb assets status fjord-coffee; echo; show tb assets push fjord-coffee; echo; show tb assets status fjord-coffee; } > "$OUT/assets-push.ansi"

# 5. the file an agent produces
awk '{ print } /^```$/ { exit }' "$REPO/projects/acme-example/meetings/2026-01-12-kickoff.md" > "$OUT/meeting-file.md"
# 6. the demo GIF: a real session in a brand-new workspace made by `tb init`.
# The README shows the same command through npx (`npx github:drixzor/team-brain init`); it runs this exact
# program, so the local equivalent is used here. Only the temp directory prefix is rewritten to a friendly one.
DEMO="$TMP/demo"; mkdir -p "$DEMO"
{
  echo '$ npx github:drixzor/team-brain init fjord-studio --name "Fjord Studio"'
  ( cd "$DEMO" && node "$REPO/tools/tb.mjs" init fjord-studio --name "Fjord Studio" 2>&1 ) | sed "s#$DEMO#~/work#g"
  echo '$ cd fjord-studio'
  cd "$DEMO/fjord-studio"
  echo '$ node tools/tb.mjs new-project fjord-coffee --name "Fjord Coffee Roasters" --client "Fjord Coffee Roasters"'
  node tools/tb.mjs new-project fjord-coffee --name "Fjord Coffee Roasters" --client "Fjord Coffee Roasters" 2>&1
  echo '$ node tools/tb.mjs new-meeting fjord-coffee packaging-kickoff --date 2026-03-02'
  node tools/tb.mjs new-meeting fjord-coffee packaging-kickoff --date 2026-03-02 2>&1
  printf '# kickoff\nno front-matter here\n' > "projects/fjord-coffee/notes/Kickoff Notes.md"
  git add -A >/dev/null 2>&1
  echo '$ git commit -m "Fjord Coffee: kickoff"'
  "${G[@]}" commit -m "Fjord Coffee: kickoff" 2>&1 || true
} > "$OUT/demo.ansi"
cd "$TMP/ws"
echo "captured into $OUT"
