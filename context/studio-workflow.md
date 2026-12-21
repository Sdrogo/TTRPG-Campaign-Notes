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
| UI/UX Designer | `.claude/agents/ux-designer.md` | `/design <n>` | main session, shows mockups | no (mockups are a private artifact; changes no files) |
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
   on the PR: CI (suites, coverage, build) and the Claude code review run by themselves
   /qa -> qa:passed or qa:failed      /security (only with needs-security) -> security:passed or security:changes-requested
   findings -> /implement <n> fixes them in one round on the same branch -> re-check of the fixed points only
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
| `needs-security` | issue | Product Owner | the ticket gets a security review (see Checks) |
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
- `## Design handoff` (issue): link to the ticket's private design
  artifact (`#<n> <slug> - design`) and the label of the chosen version,
  decisions with the product owner, states covered, new components or
  tokens, open points.
- `## Dev handoff` (issue): PR link, deviations, what the Tester must
  know (the PR body has the rest).
- `## QA report` (PR): one row per acceptance criterion with evidence, other
  findings, what was not checked.
- `## Security review` (PR): findings by severity with fix, what was found
  sound, what was not checked.
- `## Question` (issue, with `blocked:question`): what is undefined and the
  options seen.

## Checks: what runs where

Added 2026-12-17 (product owner: the agents took too long and too many
tokens, building and running full suites too often). **CI is the only
place the full suites run**: the frontend and backend suites in shards,
the 100% coverage gates, `tsc -b && vite build`, the backend image and the
security checks (`.github/workflows/ci.yml`). No agent repeats them.

| Who | Runs | Doesn't run |
|---|---|---|
| Developer | while working and once before the push, on the side it touched: the tests of the changed files (`npx vitest run <test files>`, or `npx vitest related <changed source files> --run`; `pytest <test files>`), with coverage of the changed files only (`--coverage --coverage.include=<changed source files>`; `--cov=app.<module> --cov-report=term-missing`); `npx oxlint <changed files>` and `npx tsc -b` (frontend), `ruff check` and `mypy app` (backend) | the full suites, `npm run build` / `vite build` (only when it touches `vite.config.ts`, dependencies or code splitting), the other side's checks, deliberately breaking tests (only for a new visibility or role rule: break it once, see the test fail) |
| Tester | `gh pr checks <pr>` (CI green is the suites' evidence; red goes back to the Developer); the acceptance criteria in the browser | any suite, lint or build |
| Security reviewer | the diff and the code paths it reaches; a single test file only to confirm a suspicion | any suite, lint, build or browser walk-through |

- **Full suites locally** only to reproduce a CI failure, or when the
  change is to shared test or build setup (`conftest.py`, `vitest.config.ts`,
  test setup, i18n parity, the theme).
- **Don't wait on CI**: push, open the PR and hand off. A red CI is the
  next `/implement` round's first item.
- **Browser checks (Tester)** follow the criteria, not a matrix: desktop
  and one phone width (375 px), the Master's and a Player's view when
  visibility is involved, Italian plus English only when strings change. A
  third language only when a criterion is about layout with long strings.
  Screenshots for failures and the key states only. Locale key parity is a
  CI test: don't re-check it by hand.
- **Security review only with `needs-security`**: the Product Owner sets it
  when the ticket touches the backend, visibility, roles, ownership, auth,
  user input reaching the server, files, external URLs or dependencies.
  Purely visual or client-only changes skip it; the automatic Claude code
  review still reads every PR.
- **Fix rounds**: all findings of a report are fixed in one round (low and
  nit included, or moved to a follow-up ticket the product owner agrees
  to). The Tester then re-checks only the fixed points, plus CI; the
  Security reviewer re-checks only if the fixes touch its area. No new full
  QA pass after a fix round.
- **One agent per role per round.** The main session doesn't add extra
  verifier, critic or duplicate agents on top of the roles.
- **Short reports**: the PR body is the full description; the
  `## Dev handoff` is the PR link, deviations and anything the Tester must
  know, not a copy of the PR body. QA and security reports: the table or
  findings, then what wasn't checked, nothing else.

## Tickets and branches

- New tickets are GitHub issues and are called by their number (`#95`).
  `context/feature/` keeps tickets 01-89 as an archive; spec IDs and
  `requirements.md` are unchanged.
- One branch per ticket, `ticket/<n>-<slug>`, cut from `origin/staging`
  by the Developer; it holds only the Developer's code (the mockups live
  in the design artifact, not in the repository), and the PR targets
  `staging` (`code-standards.md` -> Branches and Pull
  Requests).
- PRs into `staging` don't close issues by themselves: the Product Owner
  agent closes merged ones when it starts.
- If `gh` is not on the PATH, call it by its full install path.
