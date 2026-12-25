#!/bin/bash
# copy the coverage which was measured on Windows for a merged pull request to the branch coverage-data,
# as the baseline of the next pull requests. The last commits which have none are handled, so that a missed
# one (a merge by github-actions does not start workflows) is caught up later
set -euo pipefail
data="$(mktemp -d)/data"
if git ls-remote --exit-code origin refs/heads/coverage-data >/dev/null; then
  git fetch --quiet origin coverage-data
  git worktree add --quiet --detach "$data" FETCH_HEAD
else
  git worktree add --quiet --detach "$data"
  git -C "$data" switch --quiet --orphan coverage-data
fi
mkdir -p "$data/windows"
for sha in $(git log --first-parent --format=%H -n 10); do
  file="$data/windows/$sha.json"
  [ -e "$file" ] && continue
  head=$(gh api "repos/$GITHUB_REPOSITORY/commits/$sha/pulls" -q "[.[] | select(.merged_at != null and .merge_commit_sha == \"$sha\")][0].head.sha // empty")
  [ -n "$head" ] || continue
  # only a result for exactly this content counts
  [ "$(gh api "repos/$GITHUB_REPOSITORY/git/commits/$head" -q .tree.sha)" = "$(git rev-parse "$sha^{tree}")" ] || continue
  run=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?head_sha=$head&status=success" -q '.workflow_runs[0].id // empty')
  [ -n "$run" ] || continue
  tmp=$(mktemp -d)
  gh run download "$run" -n coverage-windows -D "$tmp" || continue
  jq '{total}' "$tmp/coverage-summary.json" >"$file"
  echo "stored the coverage of $sha"
done
git -C "$data" add -A
if git -C "$data" diff --cached --quiet; then
  echo "nothing to store"
  exit 0
fi
git -C "$data" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit --quiet -m "coverage of $(git rev-parse --short HEAD)"
git -C "$data" push --quiet origin HEAD:refs/heads/coverage-data
