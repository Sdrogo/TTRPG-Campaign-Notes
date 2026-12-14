#!/bin/bash
# Runs a backend command against the local dev environment with
# backend/.env.dev and nothing else (2026-12-14).
#
# app/config.py reads `.env` from the current directory, and on the product
# owner's machine backend/.env holds PRODUCTION values. Exporting .env.dev
# alone is not enough: every key it leaves out would fall back to
# production. So the command runs from deploy/dev/.run, a folder with no
# .env, and the production file is never read at all.
#
#   deploy/dev/with-dev-env.sh api              # uvicorn on :8000
#   deploy/dev/with-dev-env.sh migrate          # alembic upgrade head
#   deploy/dev/with-dev-env.sh migrate current  # any alembic arguments
#   deploy/dev/with-dev-env.sh python -c '...'  # anything else, as is
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
backend="$(cd "$here/../../backend" && pwd)"
envfile="$backend/.env.dev"
[ -f "$envfile" ] || { echo "backend/.env.dev is missing: run deploy/dev/setup.sh" >&2; exit 1; }

python="$backend/.venv/Scripts/python.exe"
[ -x "$python" ] || python="$backend/.venv/bin/python"
[ -x "$python" ] || { echo "no backend venv: see README -> Backend" >&2; exit 1; }

# Settings already exported in the calling shell (for instance after
# sourcing the production .env) would still reach the backend for every key
# .env.dev leaves out. So first clear every setting app/config.py declares,
# in upper and lower case (pydantic-settings matches either).
#
# The names come from the one-line `name: type` fields of `Settings`, at
# four spaces. The checks below stop the script if that layout changes
# (a setting moved to a multi-line annotation or behind an alias would
# otherwise not be cleared). `tr`, not `${name^^}`: that needs bash 4,
# and macOS ships 3.2.
settings_names="$(grep -oE '^    [a-z][a-z_0-9]*:' "$backend/app/config.py" | tr -d ' :')"
for required in database_url auth_token_secret s3_secret_access_key cors_origins; do
  printf '%s\n' "$settings_names" | grep -qx "$required" || {
    echo "with-dev-env.sh: cannot list the settings of app/config.py ($required not found); update the grep above" >&2
    exit 1
  }
done
if grep -qE 'alias=|validation_alias' "$backend/app/config.py"; then
  echo "with-dev-env.sh: app/config.py uses an alias; clear that variable name too" >&2
  exit 1
fi
while read -r name; do
  unset "$name" "$(printf '%s' "$name" | tr '[:lower:]' '[:upper:]')"
done <<< "$settings_names"

set -a
# shellcheck disable=SC1090
. <(tr -d '\r' < "$envfile")
set +a

# Native Windows Python wants a Windows path in PYTHONPATH.
backend_native="$backend"
command -v cygpath >/dev/null && backend_native="$(cygpath -m "$backend")"
export PYTHONPATH="$backend_native"

run="$here/.run"
mkdir -p "$run"
[ ! -e "$run/.env" ] || { echo "$run/.env must not exist" >&2; exit 1; }
cd "$run"

case "${1:-}" in
  api)
    shift
    exec "$python" -m uvicorn app.main:app --app-dir "$backend_native" --port 8000 "$@"
    ;;
  migrate)
    shift
    [ $# -gt 0 ] || set -- upgrade head
    exec "$python" -m alembic -c "$backend_native/alembic.ini" "$@"
    ;;
  python)
    shift
    exec "$python" "$@"
    ;;
  *)
    echo "usage: $0 api | migrate [alembic args] | python [args]" >&2
    exit 2
    ;;
esac
