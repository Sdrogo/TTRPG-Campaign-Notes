#!/bin/bash
# Tells the local studio dashboard which role is working on which ticket
# (context/studio-workflow.md -> Dashboard). The dashboard is a separate
# repository; without it this does nothing. Always exits 0, so an agent
# never fails on it.
#
#   bash .claude/studio-status.sh <role> [<ticket>] "<what you are doing>"
#
# Where the dashboard lives: $STUDIO_DASHBOARD if set, otherwise a
# `studio-dashboard` folder next to this repository's main checkout (found
# through git, so it works from a worktree too).
dir="${STUDIO_DASHBOARD:-}"
if [ -z "$dir" ]; then
  common="$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || exit 0
  dir="$(dirname "$common")/../studio-dashboard"
fi
script="$dir/bin/studio-status.js"
[ -f "$script" ] && command -v node >/dev/null || exit 0
node "$script" "$@" || true
exit 0
