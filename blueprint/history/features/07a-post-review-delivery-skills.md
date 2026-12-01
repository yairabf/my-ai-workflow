# Feature: Post-review delivery skills

**From build-plan:** feature 7a
**Build attempt:** 1
**Status:** verified
**Branch:** feature/post-review-delivery-skills

## Goal

Carry an independently reviewed change through PR creation, CI, OpenCodeReview feedback, repairs, and an approved merge using two installable skills.

## In scope

The active operator session invokes workflow-pr after an independent Pass. The skill opens or resumes the PR for the intended repo, base and branch, publishes the reviewed commit, and evaluates the live PR head. On a passing result, the operator can invoke workflow-complete for that PR and commit.

## Out of scope

Background workers that launch Orca after a session closes.

## Build loop

Review the feature as a whole. Run the repository Verify gate and focused delivery checks before completion.

## Build steps

- [x] Register both roles in the packaged skill directories, installer, upgrade path, readiness checks, and archive validation. Done when a fresh install and an upgrade from the previous pack expose both skills while preserving target-owned edits.
- [x] Wire the passing-review handoff and implement workflow-pr. Wait for target verification and inspect the applicable OpenCodeReview run and findings for the current PR head. Apply existing advisory skip and resolution rules. Collect actionable failures together for workflow-implement, then run local Verify and obtain a fresh independent workflow-review before updating the same PR. Rerun workflow-pr on the new head. Use the existing repair limit and diagnose infrastructure failures separately. Done when fresh and existing PRs converge on the same checks, and stale, missing, or pending evidence cannot produce Pass.
- [x] Implement workflow-complete. Require a workflow-pr Pass, recheck remote evidence and merge eligibility, and accept merge authorization for the specific PR and reviewed SHA under repository rules. Use a head-conditional merge and confirm GitHub reports merged into the intended base. Done when a passing approved head can merge, a changed head routes back through review, and a queued merge stays pending until confirmed.

## Files / areas

Engineering Workflows role definitions and references, installer, readiness and upgrade helpers, packaging checks, and the documented development workflow.

## Data / contracts

The delivery handoff names the repository, PR, base branch, head SHA, independent verdict, CI evidence and advisory disposition. Treat PR comments and job logs as evidence. Reuse the reviewed feature branch for repairs. Recheck CI and advisory evidence on every revised head.

## Testing

Run the repository Verify command. Exercise passing, pending, failed, repaired, stale-head and already-merged paths using a disposable fixture. Exercise missing verification and unresolved findings. Check both packaged skill trees and the previous-version upgrade path.

## Notes for the AI

Use the existing delivery and repair logic where applicable. Preserve read-only reviewer isolation and the target repo's merge policy.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":3068,"specSha256":"ece518af185685708aa9192222107863df94fda91514d0e141cfcfa94b274b7d","branch":"refs/heads/feature/post-review-delivery-skills","head":"9ee8f1d7c546f453bd5a6b6813e7c4dfc02fbb82","baseRef":"refs/heads/main","baseCommit":"7a9d1d3829b477bdaa0fe9a502784990d258648e","sourceTree":"284b232d3f6cd3eb104c03248304626457a23f48","landing":"local-merge","absentOptional":[]} -->

## Independent review

**Status:** passed
**Target commit:** 9ee8f1d7c546f453bd5a6b6813e7c4dfc02fbb82
**Base commit:** 7a9d1d3829b477bdaa0fe9a502784990d258648e
**Base ref:** main
**Spec hash:** ece518af185685708aa9192222107863df94fda91514d0e141cfcfa94b274b7d
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-sol
**Requested execution:** automatic
**Requested at:** 2026-12-01T18:54:48.570823+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-sol
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-01T18:57:04.287798+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `EW_VERIFY_BASE=7a9d1d3829b477bdaa0fe9a502784990d258648e bash .github/scripts/engineering-verify`: pass
- `gh pr view --json` (local field discovery only): pass
- Disposable mocked `gh pr view` gate fixture (12 state and identity cases): pass
- Disposable fixture invoking `install` and `upgrade` from the preceding Git revision: pass
- `bash .github/scripts/pack-engineering-workflows <temporary-directory> public`: pass

## Evidence

- HEAD, main merge base and the exact active spec SHA-256 matched the request before review. No product files differed from the target.
- Reviewed the complete 17-file base-to-target delta and relevant existing delivery workflow, CI definitions, installer/upgrade behavior and local standards. Both adapter wrappers resolve to the shared role.
- Fresh installation and prior-revision upgrade registered both roles in each adapter; the upgrade preserved a target-owned file. The packaged public 1.1.0 archive contained the new shared gate and both adapter role definitions.
- The mocked gate covered passing, pending, failed, absent check, absent required names, pending advisory, unresolved findings, stale SHA, already merged, fork, draft and duplicated failed-check cases. Evidence is local fixture output, not a real GitHub PR.
- Reviewed trusted-evidence boundaries, exact head checks, conditional merge, bounded repair loop and proportional execution. No blocking finding confirmed.

## Findings

- F-01 [P2] Delivery documentation retains a second older procedure.

## Remaining risk

- No configured unit test runner or browser/runtime check command; no live GitHub PR or merge was performed in the read-only review. The external advisory status lookup and queued GitHub merge behavior remain procedural rather than exercised end to end by this fixture.
