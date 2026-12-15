#!/usr/bin/env bash
# What: captures before/after screenshots of the real running app for an open PR. It pushes the
#   repo to the offload node (a sandboxed Mac VM) through the homelab offload `run` engine, builds
#   the PR's merge-base with main ("before") and the PR head ("after") there, signs in as a generated
#   demo user, screenshots the dashboard (and any extra routes) and pulls the PNGs back.
#   It never posts: it prints the `gh pr comment --attach` command for the main session to run.
# Usage: scripts/pr-screenshots.sh --pr <N> [--routes /a,/b] [--widths 1440,1280,1024,768]
#          [--after-only] [--node offload-mac] [--out <dir>] [--dry-run]
#   Extra routes can also come from a `<!-- capture: /a, /b -->` line in the PR body.
# Env: OFFLOAD_RUN (path to the offload `run` engine, default ~/.local/share/offload/run).
# Exit: 0 every scenario captured; 3 partial (some scenario or side failed, images pulled);
#   2 usage, a PR that is not open, a commit missing locally, or input refused before the node is
#   contacted; 1 the offload or node layer failed and nothing was captured; 124 remote timeout.
#   The exit status never feeds a PR check.
# Side effects: writes <out> (default /tmp/workbench/pr-<N>-screenshots). Reads the PR through
#   `gh pr view`. Contacts the node (wakes it) unless --dry-run. Never fetches, never posts.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(git -C "$here" rev-parse --show-toplevel)"
run_engine="${OFFLOAD_RUN:-$HOME/.local/share/offload/run}"

# Harness bound for a background job running this script: (lock wait 1800 + timeout 5400 + 5 min grace) / 60.
remote_timeout_seconds=5400
route_pattern='^/[a-z0-9/_-]*$'

pr=""
routes=""
widths=""
node=""
out=""
after_only=0
dry_run=0

die() { echo "Error: $*" >&2; exit 2; }

need_value() { [[ -n "${2:-}" ]] || die "$1 requires an argument"; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --pr) need_value "$1" "${2:-}"; pr="$2"; shift 2 ;;
    --routes) need_value "$1" "${2:-}"; routes="$2"; shift 2 ;;
    --widths) need_value "$1" "${2:-}"; widths="$2"; shift 2 ;;
    --node) need_value "$1" "${2:-}"; node="$2"; shift 2 ;;
    --out) need_value "$1" "${2:-}"; out="$2"; shift 2 ;;
    --after-only) after_only=1; shift ;;
    --dry-run) dry_run=1; shift ;;
    -h|--help) sed -n 2,16p "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown argument $1" ;;
  esac
done

[[ "$pr" =~ ^[0-9]+$ ]] || die "--pr <N> is required and must be a number"
[[ -x "$run_engine" ]] || die "offload run engine not found at $run_engine (set OFFLOAD_RUN)"
[[ -n "$out" ]] || out="/tmp/workbench/pr-$pr-screenshots"

# --- Resolve the PR ------------------------------------------------------------------------------
pr_json="$(gh pr view "$pr" --json state,headRefOid,body)" || die "could not read PR $pr with gh"
state="$(jq -r '.state' <<<"$pr_json")"
head="$(jq -r '.headRefOid' <<<"$pr_json")"
body="$(jq -r '.body // ""' <<<"$pr_json")"

[[ "$state" == OPEN ]] || die "PR $pr is $state: merged PRs need no screenshots"

for commit in "$head" origin/main; do
  git -C "$repo_root" cat-file -e "$commit^{commit}" 2>/dev/null \
    || die "commit $commit is not in this checkout: run 'git -C $repo_root fetch origin' and retry (this script never fetches)"
done
base="$(git -C "$repo_root" merge-base origin/main "$head")"

# --- Routes and widths, checked before the node is contacted ------------------------------------
if [[ -z "$routes" ]]; then
  routes="$(sed -n 's/.*<!--[[:space:]]*capture:[[:space:]]*\([^>]*[^[:space:]>]\)[[:space:]]*-->.*/\1/p' <<<"$body" | head -n 1)"
fi
if [[ -n "$routes" ]]; then
  IFS=',' read -r -a route_list <<<"$routes"
  routes=""
  for route in "${route_list[@]}"; do
    route="${route#"${route%%[![:space:]]*}"}"
    route="${route%"${route##*[![:space:]]}"}"
    [[ "$route" =~ $route_pattern ]] || die "refused route '$route': a route is a path such as /accounts"
    routes="${routes:+$routes,}$route"
  done
fi
if [[ -n "$widths" && ! "$widths" =~ ^[0-9]+(,[0-9]+)*$ ]]; then
  die "refused widths '$widths': use whole numbers separated by commas"
fi

# --- Build the offload call ----------------------------------------------------------------------
run_args=(--name mm-shots --allow-full-source --max-mib 600 --git "twocommit:$base..$head"
  --timeout "$remote_timeout_seconds" --script "$repo_root/scripts/offload/capture-on-node.sh"
  --pull "shots/:$out")
[[ -z "$node" ]] || run_args+=(--node "$node")
[[ -z "$routes" ]] || run_args+=(--env "CAPTURE_ROUTES=$routes")
[[ -z "$widths" ]] || run_args+=(--env "CAPTURE_WIDTHS=$widths")
(( dry_run == 0 )) || run_args+=(--dry-run)

script_args=()
(( after_only == 0 )) || script_args=(-- --after-only)

echo "pr: $pr  before(merge-base): $base  after(head): $head" >&2
echo "routes: ${routes:-<dashboard only>}  widths: ${widths:-<default 1440,1280,1024,768>}  out: $out" >&2

mkdir -p "$out"
status=0
"$run_engine" "${run_args[@]}" "$repo_root" "${script_args[@]}" || status=$?

if (( dry_run == 1 )); then
  echo "dry run: stopped before contacting the node (offload status $status)" >&2
  exit "$status"
fi

# --- Report --------------------------------------------------------------------------------------
if [[ ! -f "$out/report.json" ]]; then
  echo "No report.json pulled: the offload or node layer failed before capture (offload status $status)." >&2
  (( status == 124 )) && exit 124
  exit 1
fi

before_count="$(find "$out/before" -maxdepth 1 -name '*.png' 2>/dev/null | wc -l | tr -d ' ')"
after_count="$(find "$out/after" -maxdepth 1 -name '*.png' 2>/dev/null | wc -l | tr -d ' ')"
python3 - "$out" "$pr" "$base" "$head" "$after_only" <<'PY'
import json
import pathlib
import sys

out, pr, base, head, after_only = pathlib.Path(sys.argv[1]), *sys.argv[2:6]
report = json.loads((out / "report.json").read_text())
lines = [
    "Screenshots of the real running app with generated demo data.",
    f"before = merge-base with main (`{base[:9]}`), after = PR head (`{head[:9]}`).",
    "Served by `vite preview` on the offload node, not the shipped nginx image.",
    "",
]
names = sorted({p.stem for side in ("before", "after") for p in (out / side).glob("*.png")})
for name in names:
    lines.append(f"- `{name}`")
failed = []
for side, entry in report["sides"].items():
    for scenario, state in entry.get("scenarios", {}).items():
        if state != "ok":
            failed.append(f"{side}/{scenario}")
    if entry.get("capture") not in (None, "ok"):
        failed.append(f"{side}: {entry.get('capture')} ({entry.get('boot') or entry.get('backend_build') or entry.get('frontend_build') or entry.get('migrate') or 'see report.json'})")
if failed:
    lines += ["", "Not captured:"] + [f"- {item}" for item in failed]
(out / "comment.md").write_text("\n".join(lines) + "\n")
PY

echo "captured: $before_count before, $after_count after. report: $out/report.json" >&2

# Pair order (before then after for each name) so the attached images read as comparisons.
attach_args=()
while IFS= read -r name; do
  for side in before after; do
    file="$out/$side/$name.png"
    [[ -f "$file" ]] || continue
    size="$(wc -c <"$file" | tr -d ' ')"
    (( size <= 10485760 )) || { echo "skip: $file is over the 10 MB attach limit" >&2; continue; }
    attach_args+=(--attach "$file")
  done
done < <(find "$out/before" "$out/after" -maxdepth 1 -name '*.png' -exec basename {} .png \; | sort -u)

echo "Post (main session only): gh pr comment $pr --body-file $out/comment.md ${attach_args[*]}"

case "$status" in
  0) exit 0 ;;
  3) exit 3 ;;
  124) exit 124 ;;
  *) exit 3 ;;
esac
