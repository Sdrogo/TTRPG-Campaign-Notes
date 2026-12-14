---
description: Security reviewer agent - security review of a ticket PR
argument-hint: <issue or PR number>
---

Target: #$ARGUMENTS (an issue: use its open PR; or a PR directly).

Hand the work to the `security-reviewer` subagent and report back its
`## Security review` findings by severity and the label it set
(`security:passed` or `security:changes-requested`).
