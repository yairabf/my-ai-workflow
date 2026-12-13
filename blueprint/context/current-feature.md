# Feature: Trusted delivery

**From build-plan:** feature 31
**Build attempt:** 1
**Branch:** feature/trusted-delivery
**Status:** verified

## Goal

Deliver the independently reviewed candidate to one verified GitHub PR and expose fresh immutable evidence to the isolated PR role and authorized MCP client.

## In scope

The approved mission plan for [issue #25](https://github.com/yairabf/my-ai-workflow/issues/25), revision 6, at base `6bd4668742e829011deead5c67fcd70776c6f4db`. Implement FR-09, W5/W7, AT-08 and the delivery portion of AT-09. Keep legacy and planning-only dispatch and human decisions compatible. The approved artifact is `approved-plan-ac055a22b8ecd5720d53721a9354325b56de85177e316b3f3c6382e505cd8f28.md`.

## Out of scope

Formal regression, Complete, merge, post-merge verification, automated CI repair, live installation changes and policy changes.

## Build loop

Run feature-level review with checkpoint commits disabled, followed by Blueprint Check and independent Audit against the exact candidate. Return the reviewed candidate for the requested handoff.

## Build steps

- [x] Guard private dispatch with current owner, revision, approved plan, pinned settings, project, account, destination and independent publication permission. Restore and verify the revoked private candidate. Done when invalid authority, pack, ancestry, branch and review each prevent publication.
- [x] Record push and create intent before mutation and reconcile the remote ref and all matching PRs after interruption. Done when lost responses yield one authorized branch and PR and a conflict blocks further writes.
- [x] Reconcile branch protection and paginated rules with configured check names, and recheck PR identity, head, checks and policy before recording readiness. Done when absent evidence, retargeting, changed requirements or reruns cannot supply a stale Pass.
- [x] Persist immutable receipts and validate the read-only role copy before dispatch. Expose current verdict and historical artifacts using MCP. Done when Blocked and its reason remain retrievable after a successful refresh and corrupt evidence prevents dispatch.
- [x] Verify the delivery boundary with an independent change on main and interrupted publication. Done when the candidate and intervening commit survive and the mission stops at delivery or an actionable blocker.

- [x] Preserve safe publication preflight diagnostics for F-61. Done when missing delivery confirmation, a mismatched branch and a corrupt snapshot report an actionable blocker through the dispatcher’s error contract, before launching a command or role.

## Files / areas

`engineering-workflows/mission/` private dispatch, workspace, controller and service. `engineering-workflows/builder/` publication, check evidence and role handoff. Reuse Initiate delivery settings and the existing advisory producer and reader.

## Data / contracts

Bind the validated private `mission/<project>-<issue>-<start revision>` ref and independent public `workflow/issue-<issue>` ref to the exact reviewed SHA. Keep GitHub credentials and trusted state outside role workspaces. Journal operations by mission, repository, base, branch, expected old ref and reviewed SHA. Receipts bind the mission, attempt, role, session, plan, project, refs, live PR, reviewed head, policy and recipe revisions, observed times, checks and run identities, review and gate verdict with reason, and source references. Persist evidence before publishing its checkpoint.

## Testing

Run `EW_VERIFY_BASE=6bd4668742e829011deead5c67fcd70776c6f4db bash .github/scripts/engineering-verify`, affected Node tests, and applicable isolated Docker fixtures on Windows. Use synthetic credentials and disposable state for interrupted delivery coverage. Live GitHub acceptance requires an explicitly authorized pilot.

## Notes for the AI

Preserve the blocked Windows mission and its artifacts. PR #17 remains open at `1b54afefdc2d8c637819f439fb89475761bcfa2a`. Reuse the existing OpenCodeReview receipt paths, adapt only overlapping delivery checks and focused tests, and leave merge.mjs for its separate work. A material change from the approved plan requires a new decision.
