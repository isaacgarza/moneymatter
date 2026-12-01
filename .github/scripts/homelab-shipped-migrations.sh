#!/usr/bin/env bash
# homelab-shipped-migrations.sh — fail when a PR edits, deletes or renames a migration that has
# already shipped in a homelab image.
#
# Usage: .github/scripts/homelab-shipped-migrations.sh <base-ref>
#        (run inside the repository with full history and tags fetched)
#
# A migration has shipped once it exists at the newest `v*-hl.*` tag: it has run against the
# homelab database, so changing the file leaves that database silently diverged from it. Adding
# a migration is always fine. Only files directly under packages/backend/src/migrations count;
# the frozen snapshots in migrations/utils/ are covered by their own unit tests.
#
# Exits 1 and names each offending file. Exits 0 when there is no hl tag yet. Side effects: none.
set -euo pipefail

base_ref="${1:-}"
[[ -n "$base_ref" ]] || { echo "Error: usage: $0 <base-ref>" >&2; exit 2; }

readonly MIGRATIONS_DIR='packages/backend/src/migrations'

shipped_tag="$(git tag --list 'v*-hl.*' |
  { grep -E '^v[0-9]+\.[0-9]+\.[0-9]+-hl\.[0-9]+$' || true; } |
  sed -E 's/-hl\./ /' | sort -V -k1,1 -k2,2n | tail -n 1 | sed -E 's/ /-hl./')"
if [[ -z "$shipped_tag" ]]; then
  echo "No homelab release tag found; nothing has shipped."
  exit 0
fi

# --no-renames reports a rename as a delete plus an add, so the old path is still caught.
changed="$(git diff --name-only --no-renames --diff-filter=MD "${base_ref}...HEAD" -- \
  ":(glob)${MIGRATIONS_DIR}/*")"

offending=()
while IFS= read -r path || [[ -n "$path" ]]; do
  [[ -n "$path" ]] || continue
  if git cat-file -e "${shipped_tag}:${path}" 2>/dev/null; then
    offending+=("$path")
  fi
done <<<"$changed"

if ((${#offending[@]} == 0)); then
  echo "No shipped migration changed (shipped as of ${shipped_tag})."
  exit 0
fi

echo "These migrations shipped in ${shipped_tag} and must not be edited, deleted or renamed:" >&2
printf '  %s\n' "${offending[@]}" >&2
echo "Add a new migration instead." >&2
exit 1
