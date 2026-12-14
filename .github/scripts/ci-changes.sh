#!/usr/bin/env bash
# Which CI jobs a run needs (ticket #448). Reads the changed file names on
# stdin, one per line. The first argument, when not empty, is the reason for
# a full run (a pull request into main, a push to main, a run started by
# hand, the file list could not be read) and turns every area on.
#
# Writes `frontend`, `backend`, `image` and `security` (true/false) to
# $GITHUB_OUTPUT and a short table to $GITHUB_STEP_SUMMARY; both default to
# stdout / nowhere, so the test can run it outside Actions.
set -euo pipefail

reason="${1:-}"
frontend=false
backend=false
deploy=false
count=0

while IFS= read -r file; do
  [ -n "$file" ] || continue
  count=$((count + 1))
  case "$file" in
    # The CI itself changed: run everything, so the change proves itself.
    .github/workflows/ci.yml|.github/scripts/*)
      [ -n "$reason" ] || reason="the CI itself changed ($file)" ;;
    frontend/*) frontend=true ;;
    backend/*) backend=true ;;
    deploy/*) deploy=true ;;
    # Documentation, context/, .claude/, the other workflows and the
    # repository's own config start nothing.
    *) ;;
  esac
done

if [ -n "$reason" ]; then
  frontend=true
  backend=true
  deploy=true
fi

security=false
if [ "$frontend" = true ] || [ "$backend" = true ] || [ "$deploy" = true ]; then
  security=true
fi

{
  echo "frontend=$frontend"
  echo "backend=$backend"
  echo "image=$backend"
  echo "security=$security"
} >> "${GITHUB_OUTPUT:-/dev/stdout}"

why() {
  if [ -n "$reason" ]; then echo "full run: $reason"
  elif [ "$1" = true ]; then echo "$2 changed"
  else echo "no change in $2"
  fi
}
run() { if [ "$1" = true ]; then echo run; else echo skipped; fi; }

{
  echo "## Changes"
  echo
  echo "$count changed files."
  echo
  echo "| Jobs | | Why |"
  echo "|---|---|---|"
  echo "| Frontend, Frontend tests, Frontend coverage | $(run $frontend) | $(why $frontend frontend/) |"
  echo "| Backend, Backend tests, Backend coverage, Backend image | $(run $backend) | $(why $backend backend/) |"
  if [ -n "$reason" ]; then
    echo "| Security checks | run | full run: $reason |"
  elif [ "$security" = true ]; then
    echo "| Security checks | run | frontend/, backend/ or deploy/ changed |"
  else
    echo "| Security checks | skipped | no change in frontend/, backend/ or deploy/ |"
  fi
} >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
