#!/bin/bash
# Builds the index and commits it to a branch of the site's own repo.
#   cd <the site's repo> && <narthex>/search/publish.sh <search.config.json> [build.js options]
#   BRANCH=search-index   PUSH=0 stops before pushing
#
# Two commits: the data, then manifest.json naming the first one's SHA. The
# browser reads the manifest from the branch and everything else from that SHA,
# so it never mixes two builds and only the manifest ever goes stale.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
CONFIG=$1; shift
BRANCH=${BRANCH:-search-index}
REMOTE=${REMOTE:-origin}
DATA=$(mktemp -d)/data

if git fetch --depth 1 "$REMOTE" "$BRANCH" 2>/dev/null; then
  git worktree add --force --detach "$DATA" FETCH_HEAD
else
  git worktree add --detach --no-checkout "$DATA" HEAD
  git -C "$DATA" checkout --orphan "new-$BRANCH"
  git -C "$DATA" rm -rfq --cached . || true
fi
trap 'git worktree remove --force "$DATA"' EXIT

node "$HERE/build.js" --config "$CONFIG" --out "$DATA" --previous "$DATA" "$@"

commit() {
  git -C "$DATA" -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -qm "$1"
}
git -C "$DATA" add -A -- records.json terms texts thumbs
if git -C "$DATA" diff --cached --quiet; then echo 'No change.'; exit 0; fi
commit "Search index"
printf '{"commit":"%s"}\n' "$(git -C "$DATA" rev-parse HEAD)" > "$DATA/manifest.json"
git -C "$DATA" add -- manifest.json
commit "Point at the new index"
if [ "${PUSH:-1}" = 0 ]; then git -C "$DATA" log --oneline -2; exit 0; fi
git -C "$DATA" push -q "$REMOTE" "HEAD:refs/heads/$BRANCH"

# jsDelivr keeps a branch file for up to 12 hours, and for some minutes after a
# push a purge only fetches the old one again. So purge until the new one is served.
REPO=$(git remote get-url "$REMOTE" | sed -E 's#^.*github\.com[:/]##; s#\.git$##')
FILE="gh/$REPO@$BRANCH/manifest.json"
WANT=$(cat "$DATA/manifest.json")
# It keeps a copy per compression, and browsers ask for br or gzip: check each.
served() {
  URL="https://cdn.jsdelivr.net/$FILE" WANT="$WANT" node -e '
    Promise.all(["br", "gzip", "identity"].map((e) => fetch(process.env.URL, { headers: { "accept-encoding": e }, signal: AbortSignal.timeout(30000) }).then((r) => r.text())))
      .then((all) => process.exit(all.every((t) => t.trim() === process.env.WANT.trim()) ? 0 : 1), () => process.exit(1))'
}
for _ in $(seq 20); do
  curl -fsS --max-time 30 "https://purge.jsdelivr.net/$FILE" >/dev/null || true
  sleep 5
  if served; then echo 'jsDelivr has it.'; exit 0; fi
  sleep 25
done
echo '::warning::jsDelivr still serves the last index'
