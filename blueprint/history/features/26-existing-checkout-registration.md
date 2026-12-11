# Feature: Existing checkout registration

**From build-plan:** feature 26
**Build attempt:** 1
**Implementation status:** verified on Mac; independent review pending
**Branch:** feature/existing-checkout-registration

## Goal

An operator can register an existing GitHub checkout once, reuse it across requests, and see exactly what is ready for work. Develop from local main at `21f337d59cc879afbfdbc0c156ee92dd1d6253e7`. The controlling requirements are FR-01, the registration and inspection portions of FR-03, and W3 acceptance cases AT-02 and AT-04 in [the finalized PRD](../../docs/ai_workflow_autonomous_runner_prd.md).

## In scope

Operator registration, canonical checkout selection, repeat and concurrent requests, read-only inspection, and compatibility with existing project registrations. Preserve checkout contents, local settings and trusted historical state.

## Out of scope

Interactive initialization and repairs, Windows role launches, new mission orchestration, deployment, publication and migration of live registrations. Keep Feature 25 archives, fixtures, receipts and baseline evidence intact.

## Build loop

Use feature-level review with checkpoint commits disabled. Run focused checks after each step and the repository Verify gate before review. The approved implementation goes through check and audit before completion. The complete skill creates the final feature commit.

## Build steps

- [x] **1. Resolve and validate checkout identity.** Extract the repository lookup and checkout validation shared with ticket opening. Registration accepts repository identity independently of an issue. Resolve the authorized GitHub repository and the checkout origin, compare immutable IDs, and verify the physical Git top level and configured project root before adoption. Done when fixture checks accept supported HTTPS and SSH origins and reject a nested directory, redirected path outside the root, foreign origin and mismatched ID without modifying the candidate. Existing ticket opening still passes.
- [x] **2. Register or reuse one checkout.** Expose operator registration through the project service. Serialize competing claims for the same repository ID across processes, recheck existing state under that protection, and publish the verified registration atomically. Adopt the verified operator path, reuse an existing registration, or clone once at the established ID-based destination when needed. On interrupted creation, verify what exists before reuse and surface ambiguous leftovers for operator recovery. Done when sequential requests, concurrent independent processes and a retry after interruption converge on one verified record and checkout, and competing explicit paths leave the winning mapping intact.
- [x] **3. Inspect the registered project.** Route authorized inspection to the trusted checkout. Reuse the preparation readers to report knowledge, execution and delivery independently. Compare installed workflow resources with the selected release and source revision. Include missing role references, prerequisites, Git and provider/model availability, approved delivery settings and the regression recipe. Distinguish discovery from authenticated runtime evidence. Done when removing each AT-04 input blocks the affected capability with a specific correction, restoring it clears the finding, and repeated inspection leaves the checkout, settings and registry byte-identical.
- [x] **4. Verify existing registrations and preservation through public entry points.** Exercise copies of prior registrations with their approved settings, incomplete mission state and historical receipts. Keep compatible registrations usable on their current adapter and revision. Report an incompatible registration on its recorded version with an explicit migration action. Done when compatible legacy reads and the existing manual and Feature 25 fixture paths pass, incompatible state is preserved, and the full Verify command exits successfully.

## Files / areas

- `engineering-workflows/builder-project.mjs` has the repository lookup, ID-based clone destination, supported origin formats and Git-root check in the ticket path.
- `engineering-workflows/mission-mcp.mjs`, `mission-service.mjs` and `mission/service.mjs` under the workflow package provide the registered service entry points and project configuration validation. Reuse the existing trusted routing, locking and persistence mechanisms wherever their scope covers registration.
- `engineering-workflows/readiness.mjs`, `prerequisites.mjs` and the workflow-initiate preparation, marker, delivery-settings and regression-settings helpers provide the existing checks and formats. Use inspection-only paths.
- Extend the corresponding builder and mission service/MCP tests. Keep the direct Docker planning fixture as a baseline compatibility check.

## Data / contracts

- The trusted registration lives outside the checkout. Its key is GitHub’s positive, safe-integer numeric repository ID, as used by the existing service. Resolve owner/name, default branch and authorized destination from trusted configuration and verified GitHub data. The canonical checkout is its verified physical path under the configured operator-owned project root. Checkout files cannot grant authority or choose the delivery destination.
- Expose the PRD’s `register_project` and `inspect_project` operations through authorized service routing. Only the operator may select an existing path. Repeat success identifies the same repository ID and canonical path. Revalidate identity and origin on reuse. Conflicts, inaccessible repositories, unavailable Git and failed clones return an actionable diagnosis through the existing service error conventions. Keep credentials out of returned evidence.
- Preserve tracked edits, untracked installation resources, checkout-local settings, model preferences, approvals, delivery settings and regression recipes. Report dirty paths and the smallest recovery action. Never reset, relocate, reinstall over a conflict or silently rebind a registration. Registration and inspection confer no publication authority.
- Each readiness dimension returns its determination, supporting evidence, missing or conflicting inputs and a corrective action where needed. Identify the relevant file, revision, binary, model or setting. Report recorded versus observed versions where available. Reuse established knowledge evidence for this feature. Interactive documentation discovery and setup belong to Feature 29.

## Testing

Use disposable roots, temporary Git repositories and controlled GitHub identity responses for deterministic registration, race, interruption and origin-change tests. Include both existing and absent checkout cases and assert clone count. Snapshot settings, untracked resources and legacy records before and after registration, failed adoption and repeated inspection. Exercise an altered pin, missing skill reference, absent Git, unavailable model, missing recipe and missing delivery settings independently. Verify that operator-only selection and project-scoped inspection hold through the service boundary.

Run focused Node tests for the changed paths and `bash .github/scripts/engineering-verify` from the root. The latter passed on the specified Feature 25 baseline during planning. Feature 26 acceptance evidence is collected during implementation.

## Notes for the AI

Keep the existing file-backed registration and project preparation conventions. Separate non-mutating checks from any helper that installs files, records setup decisions or launches work. If a legacy record lacks evidence needed to verify identity, surface the missing evidence for operator resolution. Preserve the original record and its history.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":7761,"specSha256":"7873de4ea6a51bb9019a0b7235175d9c081c5d1266434062858da0b34bcbea08","branch":"refs/heads/feature/existing-checkout-registration","head":"36bcfd13761af5ccd0b549b3b39fb29640d1801a","baseRef":"refs/heads/main","baseCommit":"21f337d59cc879afbfdbc0c156ee92dd1d6253e7","sourceTree":"67e6d8b51d65af74daabea50206d166558270aa1","landing":"local-merge","absentOptional":[]} -->

## Findings

### 26/F-38 [P1] closed - Delivery readiness can use an obsolete GitHub default branch

**File:** engineering-workflows/mission/project-registration.mjs:49
**Found:** 2026-12-11 by /audit (scope: current; lens: quality)
**Why it matters:** After GitHub changes the default branch, validation discards the fresh default and repeat registration returns the original record. Inspection can approve delivery settings targeting the previous branch or reject corrected settings for the current branch.
**Suggested fix:** Compare the observed branch with the registered one and report the conflict and resolution in delivery readiness. Test a default-branch change with the numeric ID and origin held constant.
**Resolution:** Independent review confirmed that deliveryEligibility uses the observed default and the drift fixture passes.

### 26/F-39 [P1] closed - Automatic recovery adopts an unfinished clone of a populated repository

**File:** engineering-workflows/mission/project-registration.mjs:76
**Found:** 2026-12-11 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Git root and origin are already present before a clone has fetched its first commit. The interrupted-clone test explicitly accepts a bare working directory initialized with git init and a matching origin, without any evidence that the upstream is empty. A retry can therefore permanently publish an incomplete checkout at the automatic clone destination.
**Suggested fix:** For automatic adoption of a leftover, verify a usable checkout or establish that the remote itself is empty. Preserve ambiguous leftovers and report the recovery action. Cover interrupted clones of populated repositories separately from truly empty repositories.
**Resolution:** Independent review confirmed the unborn-HEAD cases, but a populated clone interrupted after fetch already has HEAD. A disposable real clone made with --no-checkout lacked its tracked file and registration still published 42.json. Treat ambiguous index or working-tree state during automatic recovery as requiring explicit operator adoption. Cover the post-fetch, pre-checkout case. Automatic recovery now blocks tracked index or working-tree differences. A real no-checkout clone test verifies that no record is published until the tracked file is restored. Independent re-review passed the real post-fetch recovery fixture, the empty-upstream fixture and the unfinished populated-upstream fixture.

### 26/F-40 [P1] closed - Registration reports a modified submodule as clean

**File:** engineering-workflows/mission/project-registration.mjs:77
**Found:** 2026-12-11 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The registration status command explicitly ignores all submodule changes. If a submodule contains the only local edits, the operator receives an empty dirtyPaths list and no preservation or review action.
**Suggested fix:** Include dirty submodule paths in registration status and cover a checkout with edits confined to a submodule.
**Resolution:** Independent review confirmed the explicit submodule inclusion and the tracked-submodule fixture with an untracked child file passed.

### 26/F-41 [P2] closed - Inspection discards the missing prerequisite reference

**File:** engineering-workflows/mission/project-inspection.mjs:76
**Found:** 2026-12-11 by /audit (scope: current; lens: quality, tests)
**Why it matters:** When a prerequisite such as Graphify lacks references/query.md, checkSkill identifies that exact missing file. The catch discards the diagnosis and identifies only the top-level skill directory. AT-04 requires the exact missing input.
**Suggested fix:** Report the failed relative reference in the readiness evidence and cover removal and restoration of one prerequisite reference.
**Resolution:** Inspection now preserves the prerequisite reader diagnostic with checkout-relative paths. Removing and restoring the Graphify query reference is covered. Independent re-review passed the removal and restoration fixture.


## Independent review

**Status:** passed
**Target commit:** 36bcfd13761af5ccd0b549b3b39fb29640d1801a
**Base commit:** 21f337d59cc879afbfdbc0c156ee92dd1d6253e7
**Base ref:** main
**Spec hash:** 7873de4ea6a51bb9019a0b7235175d9c081c5d1266434062858da0b34bcbea08
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-11T13:48:02.724263+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-11T13:50:34.538043+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `EW_VERIFY_BASE=main bash .github/scripts/engineering-verify`: pass
- `node --test engineering-workflows/mission/project-registration.test.mjs`: pass, all six cases.
- `node --test engineering-workflows/mission/direct-docker-planning.test.mjs engineering-workflows/mission/service.test.mjs`: pass, 25 passed and two opt-in Docker scenarios skipped.

## Evidence

- HEAD, merge base and SHA-256 of the tracked spec matched the request. Only the two review evidence paths differed.
- Reviewed the full change to registration, inspection, MCP routing, builder checkout selection, registry, operator instructions and tests.
- Real Git recovery fixtures demonstrate preservation of a partial clone and successful reuse after restoring its tracked file. The prerequisite fixture confirms that inspection identifies the missing Graphify reference and clears the gap on restoration.

## Findings

- F-39 and F-41 closed after re-review. F-38 and F-40 remain closed.
- F-42 open, P2. An incompatible record's numeric version is missing from its diagnostic.

## Remaining risk

- Review exercised offline compatibility cases. Two opt-in Docker scenarios were skipped.

## Try it now

On a dedicated operator-configured project endpoint with a registered checkout, call `inspect_project` with empty arguments. Confirm separate knowledge, execution and delivery readiness results with missing inputs and corrective actions. Use the documented stdio invocation in engineering-workflows/mission/README.md.
