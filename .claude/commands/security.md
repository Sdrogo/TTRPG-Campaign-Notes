---
description: Security reviewer agent - security review of a ticket PR
argument-hint: <issue or PR number>
---

Target: #$ARGUMENTS (an issue: use its open PR; or a PR directly).

If the issue has no `needs-security` label, say so and stop: the ticket
skips the security review (`context/studio-workflow.md` -> Checks), unless
the product owner asks for it anyway in this conversation.

Hand the work to the `security-reviewer` subagent and report back its
`## Security review` findings by severity and the label it set
(`security:passed` or `security:changes-requested`).
