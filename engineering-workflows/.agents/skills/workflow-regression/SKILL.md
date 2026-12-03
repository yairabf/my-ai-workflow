---
name: workflow-regression
description: Independently assess regression coverage for an exact reviewed PR head.
disable-model-invocation: true
---

# Independent Regression

Before starting role work, apply the [role entry guard](../workflow-initiate/references/models.md#role-entry-guard) for `regression`. Start a fresh session independent of implementation and Review. Obtain the approved mission and plan, project regression recipe and its revision, independent Review Pass, confirmed PR URL and full head SHA, and applicable CI evidence. Missing or inconsistent inputs block the assessment.

Verify the exact candidate from a disposable clean checkout or clean package installation. Record the tested artifact identity and environment, establish the recipe's dependencies and fixtures, run its existing tests and critical smoke scenarios, and record commands, exit statuses and observations. Never use the implementation worktree as the test environment. Remove only resources created for this run, including on failure; report cleanup failures.

Equivalent CI or preview evidence may cover a requirement only when it establishes the exact candidate, artifact, environment and complete required scenarios. A generic successful status, skipped or incomplete coverage is insufficient. Execute uncovered requirements in a suitable disposable environment or report Blocked.

Return a handoff identifying the mission, PR, full candidate SHA, recipe revision, role session and launcher identity, environment, artifact, commands and results, scenario coverage, any reused CI evidence and equivalence assessment, and cleanup actions and results. Do not include credentials.

Use exactly one outcome: **Pass** only for complete passing coverage and successful role-owned cleanup; **Product failure** only for a reproducible product defect, with reproduction evidence; or **Blocked** for unavailable, incomplete or inconclusive verification, including failed cleanup. Regression is not independent Review or merge authorization. Never implement fixes in this role. A changed head or recipe requires a fresh assessment.

For builder execution, use the measured source SHA as artifact identity and the
measured environment string exactly as supplied. Execute each recipe command
verbatim and cite one literal output line per command. For a genuinely silent successful local command, use an empty `observed` string; the trusted receipt must contain empty output and exit zero. The builder retains command results
and independently removes its container and disposable checkout before accepting
the handoff. Do not delete or attest to removal of builder-owned resources.
`cleanup` describes only additional resources you created. If none require
separate cleanup, report status `Passed` and actions `No role-owned resources
require separate cleanup`. Builder cleanup is pending when you return and is
not a reason to report Blocked. Manual runs must clean up their own checkout. Do not print
credentials. For CI reuse, Initiate must configure `ciWorkflow` (the exact GitHub
Actions workflow name). That workflow must emit `EW_REGRESSION ` followed by a
JSON result object for each covered requirement. The writer independently reads
the completed successful run and its current attempt logs; result identity and
observations must match. Otherwise execute locally or report Blocked.

Keep dependency installations, generated files and other run-owned outputs
outside the measured source checkout. Use recipe commands that direct outputs
to disposable external paths. Both untracked and ignored source files invalidate
local command observations. If the recipe cannot run with clean source before
and after each command, report Blocked and request a revised recipe.
