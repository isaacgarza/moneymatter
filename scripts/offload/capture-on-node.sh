#!/usr/bin/env bash
# What: runs on the offload node (started by scripts/pr-screenshots.sh through the offload `run`
#   engine). Builds and serves the app from the base tree (HEAD~1 of the pushed two-commit repo) and
#   from the head tree (HEAD), signs in as a generated demo user and screenshots each side with the
#   capture spec, writing shots/before/*.png, shots/after/*.png and shots/report.json.
# Usage: scripts/offload/capture-on-node.sh [--after-only]
# Env: CAPTURE_ROUTES, CAPTURE_WIDTHS (see packages/frontend/e2e/capture/scenarios.ts),
#   OFFLOAD_DOCKER_LABEL (set by the engine; every container is created with it).
# Exit: 0 every scenario captured on every side; 3 some scenario or side failed but images exist;
#   1 nothing was captured.
# Side effects: caches under ~/.offload/cache (npm, Playwright browsers); containers labelled with
#   OFFLOAD_DOCKER_LABEL, removed on exit. Nothing is ever exposed beyond the node's 127.0.0.1.
set -euo pipefail

after_only=0
for arg in "$@"; do
  case "$arg" in
    --after-only) after_only=1 ;;
    *) echo "Error: unknown argument $arg" >&2; exit 2 ;;
  esac
done

root="$(pwd)"
shots="$root/shots"
status_file="$shots/side-status.tsv"
cache="$HOME/.offload/cache"
web_port=4173
api_port=8081
db_user=mm_capture
db_pass="$(openssl rand -hex 16)"
before_tree="$root/.before-tree"
heap_mb=4096
pids=()
containers=()

mkdir -p "$shots/before" "$shots/after" "$cache/npm" "$cache/ms-playwright"
: > "$status_file"

log() { echo "capture: $*" >&2; }

cleanup() {
  local pid name
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  for name in "${containers[@]}"; do docker rm -f "$name" >/dev/null 2>&1 || true; done
}
trap cleanup EXIT

record() { printf '%s\t%s\t%s\n' "$1" "$2" "$3" >> "$status_file"; }

# --- 0. Memory check -----------------------------------------------------------------------------
node_mem_max="$(cat /sys/fs/cgroup/memory.max 2>/dev/null || echo unknown)"
dind_mem_total="$(docker info --format '{{.MemTotal}}' 2>/dev/null || echo unknown)"
dind_mem_max="$(docker run --rm --label "$OFFLOAD_DOCKER_LABEL" alpine:3 cat /sys/fs/cgroup/memory.max 2>/dev/null || echo unknown)"
log "memory.max offload-node=$node_mem_max dind=$dind_mem_max docker-MemTotal=$dind_mem_total"
record memory node_memory_max "$node_mem_max"
record memory dind_memory_max "$dind_mem_max"
record memory docker_mem_total "$dind_mem_total"

# A 6 GiB build heap needs a cap above it; the default build starts smaller.
node_mem_ok_for_large_heap() {
  [[ "$node_mem_max" =~ ^[0-9]+$ ]] && (( node_mem_max >= 8 * 1024 * 1024 * 1024 )) || [[ "$node_mem_max" == max ]]
}

# --- 1. Trees ------------------------------------------------------------------------------------
if (( after_only == 0 )); then
  git worktree add --detach "$before_tree" HEAD~1 >/dev/null
fi

# --- 2. Dependencies and browser -----------------------------------------------------------------
log "npm ci (head tree)"
npm ci --cache "$cache/npm" --no-audit --no-fund >/dev/null

# Hard-links every node_modules of the head tree into the base tree.
link_node_modules() {
  local dir
  for dir in node_modules packages/*/node_modules; do
    [[ -d "$root/$dir" ]] || continue
    mkdir -p "$before_tree/$(dirname "$dir")"
    cp -al "$root/$dir" "$before_tree/$dir"
  done
}

install_before_tree() {
  if git diff --quiet HEAD~1 HEAD -- package-lock.json; then
    log "lockfile unchanged: linking node_modules into the base tree"
    link_node_modules
    return 0
  fi
  log "lockfile changed: npm ci (base tree)"
  (cd "$before_tree" && npm ci --cache "$cache/npm" --no-audit --no-fund >/dev/null)
}

if (( after_only == 0 )); then install_before_tree; fi

export PLAYWRIGHT_BROWSERS_PATH="$cache/ms-playwright"
(cd "$root/packages/frontend" && npx playwright install chromium >/dev/null)

# --- 3. Shared containers ------------------------------------------------------------------------
start_container() {
  local name="$1"
  shift
  docker run -d --rm --name "$name" --label "$OFFLOAD_DOCKER_LABEL" "$@" >/dev/null
  containers+=("$name")
}

wait_for() {
  local what="$1" attempts="$2"
  shift 2
  local _
  for _ in $(seq 1 "$attempts"); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo "Error: $what did not become ready" >&2
  return 1
}

log "starting postgres, redis, currency-rates"
start_container mm-capture-pg -e POSTGRES_USER="$db_user" -e POSTGRES_PASSWORD="$db_pass" -e POSTGRES_DB=postgres \
  --tmpfs /var/lib/postgresql/data -p 127.0.0.1:5432:5432 postgres:16
start_container mm-capture-redis -p 127.0.0.1:6379:6379 redis:7
start_container mm-capture-rates \
  -e DATABASE_URL='sqlite:/app/data/currency_rates.db?mode=rwc' -e HOST=0.0.0.0 -e PORT=8080 \
  -e DEFAULT_API_BASE=USD -e SEED_ON_STARTUP=true -e SYNC_ON_STARTUP=true \
  -p 127.0.0.1:8080:8080 letehaha/currency-rates-api:latest

wait_for postgres 45 docker exec mm-capture-pg pg_isready -U "$db_user"
wait_for redis 30 docker exec mm-capture-redis redis-cli ping
wait_for currency-rates 60 curl -fsS http://127.0.0.1:8080/health

# --- 4. One side ---------------------------------------------------------------------------------
build_frontend() {
  local tree="$1"
  (
    cd "$tree/packages/frontend"
    export VITE_APP_API_HTTP="" VITE_APP_API_VER=/api/v1
    NODE_OPTIONS="--max-old-space-size=$heap_mb" npx vite build >/dev/null
  )
}

capture_side() {
  local side="$1" tree="$2"
  local database="mm_$side" out="$shots/$side"
  local backend_pid="" web_pid="" ok=1

  docker exec mm-capture-pg psql -U "$db_user" -d postgres -c "CREATE DATABASE $database" >/dev/null
  docker exec mm-capture-redis redis-cli FLUSHALL >/dev/null

  log "$side: building backend"
  local start_seconds=$SECONDS
  if ! (cd "$tree/packages/backend" && npm run build >/dev/null); then
    record "$side" backend_build failed; return 1
  fi

  log "$side: building frontend (heap ${heap_mb} MiB)"
  if ! build_frontend "$tree"; then
    if node_mem_ok_for_large_heap && (( heap_mb < 6144 )); then
      log "$side: frontend build failed at ${heap_mb} MiB; retrying at 6144 MiB"
      heap_mb=6144
      build_frontend "$tree" || { record "$side" frontend_build failed; return 1; }
    else
      record "$side" frontend_build failed; return 1
    fi
  fi
  record "$side" build_seconds "$((SECONDS - start_seconds))"

  # The backend runs as production: demo accounts are switched on only here, for generated data.
  local origin="http://127.0.0.1:$web_port"
  local jwt_secret session_secret auth_secret
  jwt_secret="$(openssl rand -hex 24)"
  session_secret="$(openssl rand -hex 24)"
  auth_secret="$(openssl rand -hex 24)"
  export NODE_ENV=production APPLICATION_HOST=127.0.0.1 APPLICATION_PORT="$api_port" \
    APPLICATION_DB_HOST=127.0.0.1 APPLICATION_DB_PORT=5432 APPLICATION_DB_USERNAME="$db_user" \
    APPLICATION_DB_PASSWORD="$db_pass" APPLICATION_DB_DATABASE="$database" APPLICATION_DB_DIALECT=postgres \
    APPLICATION_REDIS_HOST=127.0.0.1 CURRENCY_RATES_API_URL=http://127.0.0.1:8080 \
    APPLICATION_JWT_SECRET="$jwt_secret" APP_SESSION_ID_SECRET="$session_secret" \
    BETTER_AUTH_SECRET="$auth_secret" BETTER_AUTH_URL="$origin" AUTH_ORIGIN="$origin" \
    ALLOWED_ORIGINS="$origin" SYSTEM_DEMO_DISABLED=false IS_SELF_HOST=true \
    ATTACHMENTS_DIR="$root/.attachments-$side"

  log "$side: migrating and starting the backend"
  (cd "$tree/packages/backend" && npm run migrate >/dev/null) || { record "$side" migrate failed; return 1; }
  (cd "$tree/packages/backend" && exec node --enable-source-maps dist/app.js) >"$shots/$side-backend.log" 2>&1 &
  backend_pid=$!
  pids+=("$backend_pid")
  wait_for "$side backend" 45 curl -fsS "http://127.0.0.1:$api_port/health" || ok=0

  if (( ok == 1 )); then
    export CAPTURE_FRONTEND_ROOT="$tree/packages/frontend" CAPTURE_WEB_PORT="$web_port" CAPTURE_API_PORT="$api_port"
    (cd "$root/packages/frontend" && exec npx vite preview --config "$root/scripts/offload/vite-preview.config.mjs") \
      >"$shots/$side-preview.log" 2>&1 &
    web_pid=$!
    pids+=("$web_pid")
    wait_for "$side web" 30 curl -fsS "$origin/" || ok=0
  fi

  if (( ok == 1 )); then
    log "$side: capturing"
    # Playwright always runs from the head tree: the base tree has no capture spec.
    if (cd "$root/packages/frontend" \
      && PLAYWRIGHT_BASE_URL="$origin" CAPTURE_OUT="$out" npm run test:capture >"$shots/$side-playwright.log" 2>&1); then
      record "$side" capture ok
    else
      record "$side" capture failed
    fi
  else
    record "$side" boot failed
  fi

  [[ -z "$web_pid" ]] || kill "$web_pid" 2>/dev/null || true
  kill "$backend_pid" 2>/dev/null || true
  wait "$backend_pid" "$web_pid" 2>/dev/null || true
  record "$side" peak_memory "$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo unknown)"
  return 0
}

if (( after_only == 0 )); then capture_side before "$before_tree" || true; fi
capture_side after "$root" || true

# --- 5. Report -----------------------------------------------------------------------------------
python3 - "$shots" "$after_only" <<'PY'
import json
import pathlib
import sys

shots = pathlib.Path(sys.argv[1])
report = {"memory": {}, "sides": {}}
for line in (shots / "side-status.tsv").read_text().splitlines():
    side, key, value = line.split("\t", 2)
    if side == "memory":
        report["memory"][key] = value
    else:
        report["sides"].setdefault(side, {})[key] = value

def walk(suite, found):
    for spec in suite.get("specs", []):
        found[spec["title"]] = "ok" if spec.get("ok") else "failed"
    for child in suite.get("suites", []):
        walk(child, found)

failures = 0
captured = 0
sides = ("after",) if sys.argv[2] == "1" else ("before", "after")
for side in sides:
    results = shots / side / "playwright-results.json"
    entry = report["sides"].setdefault(side, {})
    scenarios = {}
    if results.exists():
        for top in json.loads(results.read_text()).get("suites", []):
            walk(top, scenarios)
    entry["scenarios"] = scenarios
    entry["png_count"] = len(list((shots / side).glob("*.png")))
    captured += entry["png_count"]
    failures += sum(1 for state in scenarios.values() if state != "ok")
    if entry.get("capture") != "ok":
        failures += 1

(shots / "report.json").write_text(json.dumps(report, indent=2) + "\n")
sys.exit(1 if captured == 0 else (3 if failures else 0))
PY
