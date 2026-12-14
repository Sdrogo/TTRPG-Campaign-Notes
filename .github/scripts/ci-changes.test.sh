#!/usr/bin/env bash
# Tests for ci-changes.sh (ticket #448). Run: bash .github/scripts/ci-changes.test.sh
set -euo pipefail

script="$(dirname "$0")/ci-changes.sh"
failures=0

# check <name> <reason> <files, one per line> <expected outputs, space separated>
check() {
  local name="$1" reason="$2" files="$3" expected="$4" got
  got="$(printf '%s\n' "$files" | GITHUB_OUTPUT=/dev/stdout GITHUB_STEP_SUMMARY=/dev/null bash "$script" "$reason" | tr '\n' ' ' | sed 's/ $//')"
  if [ "$got" = "$expected" ]; then
    echo "ok   $name"
  else
    echo "FAIL $name"
    echo "     expected: $expected"
    echo "     got:      $got"
    failures=$((failures + 1))
  fi
}

none="frontend=false backend=false image=false security=false"
front="frontend=true backend=false image=false security=true"
back="frontend=false backend=true image=true security=true"
all="frontend=true backend=true image=true security=true"

check "context only" "" "context/progress-tracker.md
context/architecture.md" "$none"
check "root documents" "" "README.md
SECURITY.md
LICENSE" "$none"
check "other repository files" "" ".claude/agents/developer.md
.github/ISSUE_TEMPLATE/ticket.md
.github/dependabot.yml
.github/workflows/deploy-vps.yml
.gitignore
.gitattributes" "$none"
check "frontend only" "" "frontend/src/App.tsx" "$front"
check "frontend README counts as frontend" "" "frontend/README.md" "$front"
check "backend only" "" "backend/app/main.py
backend/tests/test_main.py" "$back"
check "frontend and backend" "" "frontend/package.json
backend/uv.lock
context/progress-tracker.md" "$all"
check "deploy only" "" "deploy/Caddyfile" "frontend=false backend=false image=false security=true"
check "ci.yml changed" "" "context/x.md
.github/workflows/ci.yml" "$all"
check "a CI script changed" "" ".github/scripts/frontend-summary.mjs" "$all"
check "release pull request, docs only" "pull request into main" "context/x.md" "$all"
check "push to main, no files" "push to main" "" "$all"
check "no files at all" "" "" "$none"
check "path that only starts like frontend" "" "frontend-notes.md" "$none"

# The summary says why.
summary="$(mktemp)"
printf 'context/x.md\n' | GITHUB_OUTPUT=/dev/null GITHUB_STEP_SUMMARY="$summary" bash "$script" ""
grep -q "| skipped | no change in frontend/ |" "$summary" || { echo "FAIL summary skip reason"; failures=$((failures + 1)); }
printf 'context/x.md\n' | GITHUB_OUTPUT=/dev/null GITHUB_STEP_SUMMARY="$summary" bash "$script" "push to main"
grep -q "| run | full run: push to main |" "$summary" || { echo "FAIL summary full-run reason"; failures=$((failures + 1)); }
rm -f "$summary"

if [ "$failures" -gt 0 ]; then
  echo "$failures failed"
  exit 1
fi
echo "all passed"
