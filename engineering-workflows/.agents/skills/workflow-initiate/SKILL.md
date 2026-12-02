---
name: workflow-initiate
description: Prepare a target Git checkout's workflow prerequisites before an investigation in Pi, OpenCode, Claude Code, or Codex.
disable-model-invocation: true
---

# Initiate

Before starting any role work, apply the [role entry guard](references/models.md#role-entry-guard) for `initiate`.

Run this role with the operator's authorized target checkout and selected
mission harness (`pi`, `opencode`, `claude-code`, or `codex`). If either
input is missing or unclear, ask for it before acting. Identify the Git root
from the supplied path and confirm that it is the intended target and an
accessible, non-bare worktree. Follow the target's repository instructions.
Resolve the companion references relative to this skill, then run
target commands from the target root unless a step specifies a staging folder.

## Read existing readiness

Follow the [readiness reference](references/readiness.md) to inspect the local
marker. Stop on an invalid or unreadable marker and identify the file that
needs attention. If the selected harness is recorded, run its read-only quick
check. On success, skip prerequisite installation and continue to role model and task-source setup. On failure, identify the affected prerequisite or
runtime and stop before investigation. Leave the marker and installations
untouched on either repeat path.

## Prepare missing prerequisites

Use the [preparation reference](references/preparation.md) for the only six
prerequisites and their sources. Work within the operator's write access.
Reuse complete checkout-local or already discoverable installations. Prepare
missing checkout-local skill registrations for all four harnesses, including
ones that are currently absent. Preserve an existing destination with missing
or conflicting resources and report the repair needed. Continue independent
preparation when one source or destination fails.

## Verify readiness

Follow the [readiness reference](references/readiness.md) for each available
harness. Record only successful verification. Report each harness as ready,
pending because its executable is absent, or requiring repair or a concrete
verification step. On repeat entry, describe other harnesses as previously
verified or unverified unless you actually ran their current check.

## Configure role models

After readiness, follow the [project role model settings](references/models.md) before dispatch. For unattended setup, require existing confirmed choices.

## Configure approval choices

Follow the [project approval choices](references/approvals.md) before mission
submission. Reopen and display the saved choices on repeat interactive setup.

## Configure delivery

Follow the [delivery settings](references/delivery.md) independently of the task source.

## Configure regression

For new and previously prepared checkouts, run `node <skill>/scripts/regression-settings.mjs show <checkout>`. Agree a project-specific recipe with the operator and save it using `node <skill>/scripts/regression-settings.mjs save <checkout>` with JSON on standard input. Include string fields runtime, dependencies, build, environment, readiness, fixtures, cleanup and ci (equivalence requirements). Include a nonempty requirements array of objects with unique id, command and expected outcome strings covering existing tests and critical smoke scenarios. Explicitly record inapplicable steps. Keep credentials out of the recipe. Missing or invalid settings require preparation before regression. For equivalent GitHub Actions evidence, agree the exact optional `ciWorkflow` name with the operator and verify that its logs emit the structured evidence described in [Regression](../workflow-regression/SKILL.md).

## Configure interactive task intake

After the selected harness passes readiness, follow the shared [task source settings](../workflow-investigate/references/task-source.md). Do this on the first interactive setup and when a previously prepared checkout has no preference yet. Reuse a saved choice on repeat entry. An explicit request to change the queue reopens this step. For an unattended builder with an assigned mission, continue directly to that mission.

Hand the target reference, any supplied assignment and acceptance criteria to
[`workflow-investigate`](../workflow-investigate/SKILL.md) in a fresh session
with read-only target access.
