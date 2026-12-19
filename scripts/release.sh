#!/usr/bin/env bash
# Usage: scripts/release.sh X.Y.Z [--dry-run]
# Sets the version, commits it on main, tags vX.Y.Z and pushes both. The tag starts the Build
# workflow, which checks, builds the Windows and Linux installers and publishes them, with the
# update manifest, to CydoEntis/sweatshop-releases.
set -euo pipefail

version="${1:-}"
dry="${2:-}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "usage: scripts/release.sh X.Y.Z [--dry-run]" >&2
  exit 1
fi
cd "$(git rev-parse --show-toplevel)"

branch="$(git branch --show-current)"
[[ "$branch" == "main" ]] || { echo "release from main, not $branch" >&2; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo "commit or set aside your changes first" >&2; exit 1; }
git fetch -q origin main --tags
[[ "$(git rev-parse HEAD)" == "$(git rev-parse origin/main)" ]] || { echo "main isn't the same as origin/main; pull or push first" >&2; exit 1; }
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
  echo "would set the version to $version, commit, tag v$version and push main and the tag"
  exit 0
fi

node scripts/set-version.mjs "$version"
(cd src-tauri && cargo update -q -p sweatshop --offline 2>/dev/null || cargo update -q -p sweatshop)
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -q -m "chore(release): v$version"
git tag -a "v$version" -m "Sweatshop $version"
git push -q origin main "v$version"
echo "pushed v$version; the Build workflow publishes it to CydoEntis/sweatshop-releases"
