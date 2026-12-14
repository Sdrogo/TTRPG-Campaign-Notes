---
description: Tester agent - verify a ticket PR against its acceptance criteria
argument-hint: <issue or PR number>
---

Target: #$ARGUMENTS (an issue: use its open PR; or a PR directly).

Hand the work to the `tester` subagent and report back its `## QA report`
summary and the label it set (`qa:passed` or `qa:failed`).
