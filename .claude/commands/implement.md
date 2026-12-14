---
description: Developer agent - implement a ready ticket and open its PR
argument-hint: <issue number>
---

Ticket: issue #$ARGUMENTS. Check that it has `status:ready-for-dev` (or
`status:in-progress` / `status:in-review`, to continue or fix findings);
otherwise stop and say which label it has.

Then hand the work to the `developer` subagent with the issue number, and
report back its result: the PR link, what was built, and any
`## Question` it left on the issue.
