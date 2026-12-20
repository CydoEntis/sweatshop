#!/usr/bin/env bash
# Usage: scripts/release.sh X.Y.Z [--dry-run]
# Sets the version on dev, brings main up to dev, tags vX.Y.Z on main and pushes all three. The
# tag starts the Build workflow, which checks, builds the Windows and Linux installers and
# publishes them, with the update manifest, to CydoEntis/sweatshop-releases.
set -euo pipefail

version="${1:-}"
dry="${2:-}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "usage: scripts/release.sh X.Y.Z [--dry-run]" >&2
  exit 1
fi
cd "$(git rev-parse --show-toplevel)"

branch="$(git branch --show-current)"
[[ "$branch" == "dev" ]] || { echo "release from dev, not $branch" >&2; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo "commit or set aside your changes first" >&2; exit 1; }
git fetch -q origin dev main --tags
[[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/dev)" ]] || { echo "dev isn't the same as origin/dev; pull or push first" >&2; exit 1; }
git merge-base --is-ancestor origin/main HEAD || { echo "main has commits dev doesn't; merge main into dev first" >&2; exit 1; }
if git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then
  echo "v$version already exists" >&2
  exit 1
fi
current="$(node -p 'require("./src-tauri/tauri.conf.json").version')"
newest="$(printf '%s\n%s\n' "$current" "$version" | sort -V | tail -1)"
if [[ "$version" == "$current" || "$newest" != "$version" ]]; then
  echo "v$version isn't newer than $current" >&2
  exit 1
fi

if [[ "$dry" == "--dry-run" ]]; then
  echo "would set the version to $version on dev, bring main up to dev, tag v$version and push all three"
  exit 0
fi

node scripts/set-version.mjs "$version"
(cd src-tauri && cargo update -q -p sweatshop --offline 2>/dev/null || cargo update -q -p sweatshop)
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -q -m "chore(release): v$version"
git tag -a "v$version" -m "Sweatshop $version"
git push -q origin dev "HEAD:main" "v$version"
echo "pushed v$version; the Build workflow publishes it to CydoEntis/sweatshop-releases"
