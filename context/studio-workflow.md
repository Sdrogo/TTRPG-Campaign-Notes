# Studio Workflow

Added 2026-12-14. Work on this project is split between role agents that
collaborate through **GitHub issues, labels and pull requests**, with the
**product owner** (the user) approving at fixed gates. Every agent starts
with no memory of the others: what one role leaves on the issue or the PR
is all the next role knows, so handoffs follow the formats below.

## Roles

| Role | Agent file | Command | Where it runs | Changes code? |
|---|---|---|---|---|
| Product Owner | `.claude/agents/product-owner.md` | `/ticket` | main session, talks with the product owner | no |
| UI/UX Designer | `.claude/agents/ux-designer.md` | `/design <n>` | main session, shows mockups | only `design/` |
| Developer | `.claude/agents/developer.md` | `/implement <n>` | subagent | yes |
| Tester | `.claude/agents/tester.md` | `/qa <n>` | subagent | no |
| Security reviewer | `.claude/agents/security-reviewer.md` | `/security <n>` | subagent | no |
| Code reviewer | `.github/workflows/claude-code-review.yml` | automatic on PRs | GitHub Actions | no |

The Product Owner and the Designer need the product owner in the
conversation, so their commands turn the current session into that role.
The Developer, Tester and Security reviewer run as subagents, where the
`disallowedTools` in their files are enforced (the Tester and the
Security reviewer cannot edit files).

## Skills

Project skills live in `.claude/skills/` and travel with the repository:

| Skill | For | What it holds |
|---|---|---|
| `run-dev-stack` | Tester, Designer, Developer | starting backend and frontend against **dev** (never the production `.env`), `--strictPort` on 5173 for CORS, stopping servers by PID |
| `visibility-audit` | Security reviewer, Developer | tracing each read and write path to the visibility filter and the role checks, Invariants 1-7, the Player test that proves it |
| `demo-update` | Product Owner, Developer, Tester | whether a feature needs Demo data, a tour step or a landing card, and where those live |

The subagents preload theirs with `skills:` in their frontmatter; the
Product Owner and the Designer run in the main session and load theirs
with the Skill tool when they reach the step. Each agent file also names
a few plugin skills (`zizi-skills:*`, `design:*`, `frontend-design`):
those are installed on the product owner's machine only, and a missing
one is skipped. When a skill and a `context/` file disagree, `context/`
wins. Plugins written for other stacks (`zizi-skills:frontend`,
`tabler-ui`, both Vue) are deliberately not used: the frontend is React
and Mantine.

## Dashboard

A local dashboard shows what each role is doing. It is a separate
repository (`studio-dashboard`, kept out of this repo's CI and deploys),
expected next to this repository's main checkout, or wherever
`STUDIO_DASHBOARD` points. Each agent reports its role, ticket and a short
note with `bash .claude/studio-status.sh <role> <n> "<note>"`, which finds
the dashboard through git (worktrees included) and does nothing, always
exiting 0, when it is not installed or not running. The dashboard's hooks
are registered per machine in `.claude/settings.local.json`, which is not
committed; the dashboard's README says how to install them.

## Lifecycle

```
/ticket -> status:needs-approval --(product owner)--> status:ready-for-design --/design--> status:design-review --(product owner)--> status:ready-for-dev
                                 \--(product owner, no needs-design)---------------------------------------------------------------> status:ready-for-dev
status:ready-for-dev --/implement--> status:in-progress --> status:in-review (PR into staging)
   on the PR, in parallel: Claude code review | /qa -> qa:passed or qa:failed | /security -> security:passed or security:changes-requested
   qa:failed or security:changes-requested -> /implement <n> fixes on the same branch -> checks run again
   all passed -> product owner merges into staging -> issue closed ("Merged in #<pr>")
```

## Labels

| Label | On | Set by | Meaning |
|---|---|---|---|
| `status:needs-approval` | issue | Product Owner | ticket written, waiting for the product owner |
| `status:ready-for-design` | issue | **product owner** | approved, needs mockups |
| `status:design-review` | issue | Designer | mockups ready, waiting for the product owner |
| `status:ready-for-dev` | issue | **product owner** | ticket (and design) approved |
| `status:in-progress` | issue | Developer | being built on `ticket/<n>-<slug>` |
| `status:in-review` | issue | Developer | PR open, checks running |
| `needs-design` | issue | Product Owner | the ticket has a UI to design |
| `blocked:question` | issue | any role | a `## Question` waits for the product owner |
| `qa:passed` / `qa:failed` | PR | Tester | acceptance criteria verified / not |
| `security:passed` / `security:changes-requested` | PR | Security reviewer | nothing medium or above / findings to fix |

Exactly one `status:` label at a time; a role that moves the ticket
removes the old one. `bug`, `enhancement` and `db-migration` keep their
meaning. `.github/scripts/studio-labels.sh` creates the studio labels.

## Gates the product owner keeps

1. Approving a ticket (`status:needs-approval` -> ready).
2. Approving a design (`status:design-review` -> `status:ready-for-dev`).
3. Merging the PR. No agent merges, pushes to `staging` or `main`, or
   changes `context/requirements.md` without the product owner's word.

## Handoff formats

Each is a comment starting with its heading, so the next role (and any
tool reading the issue) can find it.

- **Ticket**: the issue body, from `.github/ISSUE_TEMPLATE/ticket.md`.
- `## Design handoff` (issue): chosen version and path in
  `design/<n>-<slug>/`, decisions with the product owner, states covered,
  new components or tokens, open points.
- `## Dev handoff` (issue): PR link, what was built per acceptance
  criterion, deviations, how to try it.
- `## QA report` (PR): one row per acceptance criterion with evidence, other
  findings, what was not checked.
- `## Security review` (PR): findings by severity with fix, what was found
  sound, what was not checked.
- `## Question` (issue, with `blocked:question`): what is undefined and the
  options seen.

## Tickets and branches

- New tickets are GitHub issues and are called by their number (`#95`).
  `context/feature/` keeps tickets 01-89 as an archive; spec IDs and
  `requirements.md` are unchanged.
- One branch per ticket, `ticket/<n>-<slug>`, cut from `origin/staging`;
  the Designer's `design/` commits and the Developer's code share it, and
  the PR targets `staging` (`code-standards.md` -> Branches and Pull
  Requests).
- PRs into `staging` don't close issues by themselves: the Product Owner
  agent closes merged ones when it starts.
- If `gh` is not on the PATH, call it by its full install path.
