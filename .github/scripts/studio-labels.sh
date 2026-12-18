#!/bin/bash
# Creates (or updates) the labels of the studio workflow
# (context/studio-workflow.md -> Labels). Safe to run again.
set -euo pipefail

GH="${GH:-gh}"

label() { "$GH" label create "$1" --color "$2" --description "$3" --force; }

label "status:needs-approval"   "fbca04" "Ticket written, waiting for the product owner"
label "status:ready-for-design" "c5def5" "Approved, needs mockups"
label "status:design-review"    "fbca04" "Mockups ready, waiting for the product owner"
label "status:ready-for-dev"    "0e8a16" "Ticket and design approved"
label "status:in-progress"      "1d76db" "Being built on its ticket branch"
label "status:in-review"        "5319e7" "PR open, QA and security checks running"
label "needs-design"            "d4c5f9" "The ticket has a UI to design"
label "needs-security"          "d4c5f9" "The ticket gets a security review"
label "blocked:question"        "b60205" "A question waits for the product owner"
label "qa:passed"               "0e8a16" "Tester: acceptance criteria verified"
label "qa:failed"               "d93f0b" "Tester: acceptance criteria not met"
label "security:passed"         "0e8a16" "Security reviewer: nothing medium or above"
label "security:changes-requested" "d93f0b" "Security reviewer: findings to fix"
