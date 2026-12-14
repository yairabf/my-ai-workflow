# Feature: CI repair and re-verification

**From build-plan:** feature 35
**Build attempt:** 1
**Branch:** feature/ci-repair-and-re-verification
**Status:** verified

## Goal

Let the supervised runner recover from a confirmed product failure while the client is disconnected. Keep the same mission, branch and PR. Only a freshly reviewed, checked and regression-tested replacement commit can become eligible for a new merge decision.

## In scope

- Classify independent review, blocking CI, PR findings and formal regression evidence before dispatch. Share two automatic product repairs across these sources and restarts.
- Give fresh sessions focused, sanitized handoffs. Protect the approved scope and verification requirements.
- Reconcile publication, reject stale evidence and expose progress and operator decisions through MCP.
- Demonstrate all six AT-12 cases offline using controlled failures and persisted mission state.

## Out of scope

- Live Windows qualification, package compatibility and rollback belong to feature 36.
- No new approval mode, automatic budget reset, alternate PR, forced overwrite, new event service or change to target CI configuration. Keep post-merge recovery separate.

## Build loop

Review this spec before implementation. Work in order on the recorded branch, verify each step and review the feature as a whole. Checkpoint commits are disabled. Run /check and /audit current before /complete creates the final feature commit.

## Build steps

1. [x] Classify observations before product repair. Trace the private runner from check collection through delivery, independent review and regression transitions. Preserve configured blocking, advisory and skipped modes, required coverage and current-head thread classification. Apply the routing rules below to each entry point.
   **Done when** focused transition and delivery tests show confirmed defects enter repair, ambiguous evidence waits for diagnosis, infrastructure follows bounded recovery and advisory, missing, pending or stale evidence cannot start a repair or bypass a required check.
2. [x] Persist one logical repair under the mission's existing revision and ownership controls. Reconcile duplicates, concurrent observations, interrupted sessions and exhaustion before dispatch. Check diagnosis and continuation paths for unintended extra rounds.
   **Done when** controller and recovery tests reload state between gates, count two distinct repairs across different sources, reject a third automatic dispatch and show a duplicate or infrastructure retry spends nothing extra.
3. [x] Assemble the complete repair handoff for each source. Restrict writes to the owned mission workspace, validate the changed commit, revoke writes and require fresh independent review. Enforce the verification safeguards below.
   **Done when** private role and workspace fixtures inspect the supplied evidence, exclude secrets and private chat, reject unchanged commits and unauthorized weakening, and accept an approved-scope test correction with justification and preserved coverage.
4. [x] Reconcile the reviewed update with the existing remote branch and PR. Invalidate previous candidate authority and repeat verification. Retain evidence for audit.
   **Done when** private delivery, regression and merge tests refuse unexpected remote changes and old approvals or receipts, reconcile an interrupted push once, and require passing evidence for the replacement SHA before a new merge decision.
5. [x] Extend the existing mission_status response and operator guidance. Show current repair progress, diagnosis, evidence history and next action without exposing privileged state.
   **Done when** MCP tests observe the same progress after reconnect, distinguish waiting, recovery, exhaustion and success, and deny cross-mission or unauthorized access.
6. [x] Exercise the AT-12 matrix below through the supervised offline path. Reuse local Git, scripted roles and GitHub fixtures. Confirm the new cases run in the declared gate, adding them to its existing test selection if needed.
   **Done when** each case asserts durable state, dispatch counts and evidence identity, and bash .github/scripts/engineering-verify passes from the repository root.

7. [x] Reconcile changed repair evidence without spending another round. Pass the test-change justification to the reviewer. Give the writer structured failure evidence and bind MCP status to the current observation. Extend AT-12 through the private supervisor.
   **Done when** tests exercise CI reruns and changed blocking findings, preserve a reserved round during refresh, pass the justification to the isolated reviewer, exclude sensitive diagnosis text from the writer prompt, reject stale MCP classifications, and verify concurrent offline supervisor ticks and restart between repair rounds.

8. [x] Restore the passing review named by the delivery receipt after an ambiguous diagnosis. Give the writer verified source locations and observed and expected behaviors. Keep raw blocked verdicts in the saved review.
   **Done when** private supervisor coverage exercises blocked diagnosis, supplemental evidence, a confirmed defect and a refresh on the same reservation, separate corrections produce distinct writer handoffs, and registered MCP status omits sensitive verdict text.

9. [x] Carry the authorized resolution into the private repair prompt and persist repair focus using the same Markdown field parser as review validation.
   **Done when** the current continuation supplies actionable instructions without recognizable credentials or privileged paths, stale decisions cannot affect dispatch or budget, and a list-item repair focus survives review and reaches the private writer.

10. [x] Keep blocked replacement-review verdicts in the saved review and require verification justification and explicit independent approval for every private repair delta.
    **Done when** registered status stays safe after supplemental evidence and a second blocked verdict, retained commands cannot bypass review of changed verification scripts or configuration, and the reviewer checks the exact repair delta as well as the full candidate.

11. [x] Bind CI diagnoses to the failed run evidence while preserving the logical failure and any reserved repair.
    **Done when** a different failing run with the same check name and conclusion gets independent classification, a stale verdict cannot diagnose it, and the unchanged run stays in its existing recovery without consuming a product repair.

12. [x] Bind diagnosis and reserved-repair freshness to failed CI runs and blocking findings. Keep the full PR snapshot for delivery and merge checks.
    **Done when** an ordinary PR comment edit preserves the existing infrastructure recovery and a reserved writer dispatch, a substantive blocking-finding edit triggers refresh, and a same-conclusion CI rerun still requires fresh diagnosis.

13. [x] Validate delivery diagnosis against the observed failure sources and the disposition of blocking findings.
    **Done when** a failed CI run cannot receive a Resolved verdict, findings alone cannot trigger infrastructure recovery, and mixed evidence remains blocked until each source is addressed.

14. [x] Recheck the published PR before dispatching a formal regression repair (F-107).
    **Done when** a changed head prevents writer launch after reconnect and restoring the reviewed head allows the same reserved round to proceed.

15. [x] Replay saved verification during repair and scope blocking findings to policy (F-108, F-109).
    **Done when** a fresh writer can supply its own checks, a failing retained command stops advancement, and mixed CI evidence excludes advisory and skipped findings from blocking facts.

## Files / areas

Paths below are under engineering-workflows/ unless stated otherwise. Extend existing entry points only where needed.

- mission/transitions.mjs, store.mjs, recovery-state.mjs and execution-queue.mjs for mission state, ownership and retries.
- mission/private-role.mjs, private-workspace.mjs and private-stage.mjs for handoff, scoped execution and review.
- builder/check-evidence.mjs, builder/delivery.mjs, mission/private-delivery.mjs, mission/private-regression.mjs, mission/regression.mjs and mission/merge-decision.mjs for observation and gate enforcement.
- mission/tools.mjs, mission/status.mjs, mission-mcp.mjs and mission/README.md for authorized status and operator guidance.
- mission/local-acceptance.test.mjs, mission/fixtures/, adjacent controller, private delivery, regression, recovery and MCP tests. Check the root .github/scripts/engineering-verify selection.
- Product reference is [the autonomous runner PRD](../../docs/ai_workflow_autonomous_runner_prd.md), especially FR-06, W5/W6 and AT-12.

## Data / contracts

### Classification and dispatch

The supervisor validates mission, repository, PR when present, exact candidate and current evidence before acting. Treat remote text and role output as untrusted data. A red check alone does not establish a defect.

| Evidence | Action |
| --- | --- |
| Reproducible product defect, independent changes request, independently confirmed blocking PR finding or corroborated regression product failure | Bind affected criteria, failing step and evidence to the current SHA. Enter one eligible repair. |
| Infrastructure or worker failure | Use feature 34 ownership, reconciliation and bounded retries. Preserve the product budget. Surface a blocker when recovery runs out. |
| Advisory finding | Report under installed policy without blocking or spending a repair. |
| Ambiguous cause | Obtain read-only diagnosis against the exact evidence first. Reclassify only on supported evidence. Pause with the missing information if unresolved. |
| Missing or pending checks, unavailable policy, blocked regression | Follow existing coverage, waiting and diagnosis rules. Distinguish unavailable lookup from confirmed empty policy. Never infer success. |
| Stale, invalid or mismatched input | Reject state advancement, retain diagnosis and refresh trusted evidence where appropriate. |

A newer blocking review observation supersedes its old classification. Require independent classification covering current findings and thread dispositions. Reconcile uncertain external updates before retrying.

### Durable budget and identity

- Reuse the revisioned mission record, candidate history, round, failedRepairs, notes, immutable artifacts and feature 34 ownership. Preserve older records and readers. Keep the current failure and previous outcomes attributable to their source and SHA.
- The initial failure costs zero. Reserve one automatic round atomically with the decision to repair before launching a writer. Count a reserved round once, including while in progress. Derive remaining automatic attempts from two minus distinct automatic rounds reserved, floored at zero. Keep unsuccessful outcomes distinct from reservations. A revised candidate failing any product gate counts once regardless of how many checks fail.
- Match repeated observations by mission, candidate, source and stable check or finding identity with supporting evidence. Coalesce repeated notifications and reruns of the same unresolved failure. Preserve distinct findings for the active repair. Recheck revision, stage and ownership before committing a transition. A new SHA requires its own observation.
- On restart reconcile the stored round, owner, workspace, candidate and external effects before resuming. A replacement session uses the same logical round after the old writer is revoked. Never launch two writers. Uncertain state blocks further mutation pending reconciliation.
- After two unsuccessful product repairs persist diagnosis, outstanding findings, history and next action. No automatic third attempt through diagnosis, restart or gate re-entry. Preserve the existing authorized, revision-bound human continuation for one additional repair without replenishing the automatic budget.

### Role and verification boundaries

- Each fresh coder gets the approved plan, acceptance criteria, exact full candidate SHA, relevant diff, sanitized failing checks, steps and evidence, diagnosis, prior repair outcomes, current repair number and remaining budget. Use verified handoff artifacts. Exclude credentials, raw sensitive logs, privileged paths, Docker socket and trusted state.
- Validate against the approved baseline and trusted settings outside the writer's control. Inspect changes to tests, assertions, CI requirements, regression recipes and approval policies. Reject unauthorized weakening even if checks turn green. Require a scope-linked justification for legitimate test changes and independent confirmation that required behavior remains covered. Pause for a human if scope or authority is unclear.
- Require a clean changed commit on the mission branch, replay verification and revoke write access. Start a fresh read-only reviewer with original requirements, approved plan, actual diff, tests and evidence. Exclude coder chat and self-assessment. A failed gate prevents advancement.
- Before publishing, verify repository, branch, open PR identity and expected prior remote SHA. Guard the update against a race with a concurrent push. If the intended SHA is already present, reconcile the matching effect. For any unexpected change stop and report the mismatch without overwriting it. If repair precedes first publication, follow normal initial PR creation after review.
- On candidate change retire earlier candidate-specific approvals and receipts from eligibility immediately. Preserve history and existing plan approval rules. Require fresh independent review, configured CI and formal regression on the clean exact PR head with current recipe and settings. Recheck live head and evidence before accepting a new authorized merge decision. Never transfer the old decision.

### MCP status

Extend the existing authorized mission_status result additively. Report repair number and remaining automatic budget as nonnegative integers, failure classification and sanitized diagnosis when known, failed check names, ordered candidate SHA and outcome history, and current next action. Before repair show zero rounds used and two available, empty lists where applicable and no invented diagnosis. Distinguish diagnosis in progress, recovery, active repair, verification, human pause and readiness. Preserve existing permission, mission selection and error behavior. The client observes progress and submits authorized decisions. The supervisor owns dispatch and persistence.

## Testing

Run focused Node tests from the repository root with node --test and the relevant engineering-workflows/mission/*.test.mjs paths. Use the normal controller, supervisor and MCP entry points with isolated fixture repositories. Verify these AT-12 cases independently.

| Case | Observable proof |
| --- | --- |
| SF-005 success | One controlled CI defect triggers one repair. Same mission, branch and PR, changed SHA, distinct reviewer session and fresh passing CI and formal regression all match the new head. |
| Exhaustion | Fail two repairs across gates, including a regression product failure. Restart between attempts. Zero remaining, retained diagnosis and no third automatic session. |
| Infrastructure | Ambiguous failure waits for diagnosis, then bounded infrastructure recovery runs without code repair or budget loss. Advisory evidence remains non-blocking. |
| Stale evidence | Replay old review, CI, regression and merge authority individually. Each fails to advance the new head. An external push survives a publication race. |
| Duplicate events | Repeat and concurrently deliver the same check and finding. Assert one logical repair, one budget reservation and no duplicate publication. |
| Interrupted repair | Interrupt after reservation and separately after remote update before receipt. Reconnect to the same mission, reconcile ownership and effects and finish without an extra round, writer or PR. |

Run bash .github/scripts/engineering-verify after the changes. Record skipped integrations separately. Offline fixtures do not establish live Windows qualification.

## Notes for the AI

The pre-spec Verify command exited 0. Existing transitions already count failed repairs across gates and the private role has regression-specific handoff logic. Extend these paths and check all diagnosis routes before adding state. Keep fixture evidence separate from live execution. Do not edit the build plan or start feature 36.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":16573,"specSha256":"90c23da70d962a9b4234a5f9e3183635267c362d61c326faf4672b9209251777","branch":"refs/heads/feature/ci-repair-and-re-verification","head":"6b31f5e1d3f04333d3e3d5b78f1ff14648058330","baseRef":"refs/heads/main","baseCommit":"f05994dba233b9131f11dc2fe636172d16efdcdf","sourceTree":"54a2a8562bef3932b413785150d966e89d68e1d8","landing":"local-merge","absentOptional":[]} -->

## Findings

### 35/F-93 [P1] closed - Changed evidence strands a reserved repair after a blocked diagnosis

**File:** engineering-workflows/mission/transitions.mjs:455-468, engineering-workflows/mission/private-stage.mjs:67-108
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** An ambiguous delivery diagnosis can be blocked, supplemented with exact-candidate evidence and then confirmed as Product. If the CI run or review findings change before writer dispatch, the refresh checks the immediately preceding review, which is Blocked. The trusted receipt points to an earlier passing review. The rejected transition strands the mission in repair even when the new checks pass.
**Suggested fix:** Restore the exact passing review named by the trusted delivery receipt and retain intervening diagnoses as history. Test refreshed evidence after a blocked diagnosis, supplemental evidence and a Product verdict on the same candidate.
**Resolution:** Independent re-review confirmed that refresh restores the passing review named by the delivery receipt and preserves both intervening diagnoses. The private supervisor fixture passed after a blocked diagnosis, supplementation, confirmation, and a CI rerun. Regression proceeded with the original reservation and no writer launch.

### 35/F-94 [P1] closed - The private reviewer cannot inspect the test-change justification

**File:** engineering-workflows/mission/private-role.mjs:166-179,269-276, engineering-workflows/builder/mission-role.mjs:63-91
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, security, tests)
**Why it matters:** The candidate saves its justification only in the repair artifact. The private review prompt names that artifact but supplies the separate verification artifact and earlier evidence. An offline recording reader confirmed that roleInputs never retrieves the repair artifact. The isolated reviewer must approve the verification change without access to the justification or block an otherwise eligible scoped correction.
**Suggested fix:** Put the validated changed paths and scope-linked justification in the trusted review handoff. Exercise the private reviewer prompt with a legitimate test correction, and require the reviewer to assess the supplied justification against the plan and diff.
**Resolution:** Independent re-review confirmed that the private reviewer reads the validated changed paths and the approved-scope justification from the candidate artifact. A passing review requires explicit approval of the verification changes. The focused offline prompt test passed.

### 35/F-95 [P1] closed - The offline matrix bypasses the production repair dispatch

**File:** engineering-workflows/mission/local-acceptance.test.mjs:131-168,209-240, engineering-workflows/mission/private-delivery.test.mjs:355-395
**Found:** 2026-12-14 by /audit independent current (scope: current, lens: tests)
**Why it matters:** AT-12 calls the legacy publisher without the trusted adapter, then scripts the review, repair commit and regression transition. Its exhaustion case reopens the store only after both repairs are complete. The private delivery fixture checks duplicate transition calls and restarts after a push, but it does not dispatch a reserved repair through the supervisor. The declared gate can pass without exercising the private stale-evidence preflight, a restart between repairs, concurrent duplicate observations or an interruption after reservation. F-93 is a reachable failure that the fixture misses.
**Suggested fix:** Drive the trusted supervisor with synthetic GitHub and role adapters. Assert the current repair identity, single writer, remaining budget and evidence on each requested AT-12 transition, including reopening after reservation and between rounds.
**Resolution:** The private acceptance fixture now drives competing supervisor ticks with trusted delivery, scripted workspace roles and the production regression gate. It reopens persisted state after reservation and between rounds, and covers per-head evidence, stale regression replay, exhaustion and cleared evidence without a writer. The lost-push fixture verifies publication reconciliation. Independent Verify passed.

### 35/F-96 [P2] closed - Mission status attributes an old diagnosis to newer evidence

**File:** engineering-workflows/mission/tools.mjs:62-69,77-82
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The latest review's classification takes precedence without testing whether it matches the current failure ID. A direct statusFor probe on one SHA placed a new Verify observation in review while the prior diagnosis was Infrastructure. Status reported Infrastructure for the new failure. It also reported Infrastructure after the delivery observation cleared the failure, with an empty failedChecks list.
**Suggested fix:** Match diagnoses to the current observation and phase. Keep superseded diagnoses in history and withhold a current classification until the new observation has been independently diagnosed. Cover a second same-head failure and a subsequent passing observation.
**Resolution:** Status selects the diagnosis by the current delivery failure identity. The focused status test passed for a new same-head failure and a cleared observation.

### 35/F-97 [P1] closed - Repair prompts forward sensitive text copied into diagnoses

**File:** engineering-workflows/mission/private-role.mjs:107-131
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: security, tests)
**Why it matters:** The writer prompt forwards free-form diagnosis and note text after filtering selected token formats, HTTP URLs and two checkout paths. A fixture diagnosis containing a synthetic credential-bearing database connection string and the Docker socket path passed both values unchanged to the implementation role. The approved handoff requires the supervisor to withhold credentials, raw sensitive logs and privileged paths.
**Suggested fix:** Construct the repair evidence from validated fields for the affected criterion, failing step, check result and bounded reproduction. Keep raw evidence out of the writer handoff and test the final prompt with synthetic credentials and privileged paths.
**Resolution:** The writer prompt uses structured failure fields and the approved plan. The offline test confirmed that synthetic credential text and a privileged socket path in diagnosis and continuation artifacts stay out of the writer prompt.

### 35/F-98 [P1] closed - The writer handoff omits the defect it must repair

**File:** engineering-workflows/mission/private-role.mjs:91-127,175-179, engineering-workflows/mission/transitions.mjs:262-270
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** For an inspection-based repair, the isolated writer receives the criterion and step ordinals, artifact names and PR finding digests. Those values identify records the writer cannot read and omit the affected behavior and requested correction. Two different confirmed corrections with the same focus produced identical repair facts in an offline probe. The writer can spend a reserved round rediscovering a defect the reviewer has already confirmed.
**Suggested fix:** Include bounded, validated source locations and approved-scope observations or reproduction identifiers in the verified writer handoff. Bind each item to the current evidence and keep raw diagnosis text out. Exercise two distinct findings against the same criterion in the final writer prompt.
**Resolution:** Independent re-review confirmed that stored repair focus provides distinct source locations and observed and expected behaviors to the writer. The prompt fixture passed for separate and combined corrections. Older reservations missing this evidence return to review before dispatch. F-101 covers an inconsistency in saving an alternate Markdown form of the validated field.

### 35/F-99 [P1] closed - Mission status exposes the raw blocked diagnosis verdict

**File:** engineering-workflows/mission/service.mjs:419-422,466-469
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: security, tests)
**Why it matters:** The registered service copies the full reviewer verdict into the top-level next action and blocker for a CI or PR diagnosis blocked on ambiguity. An offline service call returned a synthetic sensitive marker in both fields even though the repair diagnosis field was sanitized. Reviewer output can contain private paths or sensitive CI details.
**Suggested fix:** Use the observation-bound sanitized diagnosis for the delivery-classification status fields. Keep the full review in its authorized artifact and test the final service response with synthetic sensitive input.
**Resolution:** Independent re-review confirmed that the registered mission_status fixture passed with sanitized nextAction, blocker and pendingNotification. The synthetic raw verdict remained available in the saved review identified by reviewFile.

### 35/F-100 [P1] closed - The private writer never receives the operator resolution for a continued repair

**File:** engineering-workflows/mission/private-role.mjs:108-124, engineering-workflows/mission/private-role.mjs:177-181, engineering-workflows/mission/service.mjs:509-516
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The revision-bound continue_repair call saves the operator resolution, but the private writer receives only a boolean indicating that a continuation exists. The old repair handoff read the current continuation artifact. The writer can repeat the same failed repair when the operator supplied a prerequisite or an in-scope correction. An offline prompt assertion confirmed that a safe operator instruction was absent even though the continuation matched the candidate and evidence.
**Suggested fix:** Supply the private writer with the current candidate-bound, validated resolution in a sanitized form. Exercise safe instructions and sensitive text in the private prompt, and preserve the existing budget and revision binding.
**Resolution:** Independent re-review confirmed that the private writer receives the authorized resolution for the retained candidate, review evidence and round. The offline prompt test preserved the actionable instruction, redacted the fixture credentials and paths, and omitted stale decisions. The private supervisor fixture also verified revision-bound operator authorization after exhaustion.

### 35/F-101 [P1] closed - An accepted Markdown repair focus is discarded before writer dispatch

**File:** engineering-workflows/mission/transitions.mjs:292-294, engineering-workflows/mission/private-role.mjs:266-274, engineering-workflows/mission/private-stage.mjs:73-78
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The private reviewer verifies a list-item Repair focus through the shared field parser. The transition then checks only for a bare field and silently saves the review without the verified focus. In an offline transition and dispatch assertion, a confirmed repair returned to review instead of launching its writer. A repeated identical review can then hit the duplicate-artifact guard.
**Suggested fix:** Use the same field recognition when verifying and persisting repair focus. Cover a list-item review through the transition and private dispatch.
**Resolution:** Independent re-review confirmed that both private validation and transition persistence use the shared field parser. The offline private supervisor reached the writer with list-item repair focus without spending another reservation. The Docker variant was skipped.

### 35/F-102 [P1] closed - Status exposes the raw verdict for a blocked replacement review

**File:** engineering-workflows/mission/service.mjs:419-426, engineering-workflows/mission/service.mjs:470-477
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: security, tests)
**Why it matters:** After the fresh reviewer of a replacement commit blocks again following supplemental evidence, the review has no trusted delivery classification on the new SHA. The registered status service uses the full reviewer verdict as the next action and repeats it in the blocker and pending notification. An offline registered status call on a persisted repaired candidate returned the synthetic private detail in all three fields.
**Suggested fix:** Use a safe status action for a blocked replacement review after its evidence pass. Retain the full verdict in the authorized review artifact and cover the registered response on the repaired SHA.
**Resolution:** Registered status uses a safe action for blocked replacement reviews. The persisted private supervisor fixture exercises the supplemental evidence pass and a second blocked verdict, verifies that nextAction, blocker and pendingNotification omit the raw details, and reads those details from the authorized review artifact. Independent re-review confirmed all four assertions in the offline Verify gate and confirmed the controller status paths with the focused suite.

### 35/F-103 [P1] closed - Verification config and scripts can skip the required justification

**File:** engineering-workflows/mission/private-role.mjs:190-196, engineering-workflows/mission/private-role.mjs:237-241, engineering-workflows/mission/private-role.mjs:260-267, engineering-workflows/mission/transitions.mjs:274-276
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, security, tests)
**Why it matters:** The private supervisor classifies verification changes solely by filename patterns. An offline probe confirmed that changes to a conventional runner config, a test setup module and a script invoked by a verification command all return an empty list without a justification. Replaying the same command string can execute changed verification. The candidate carries no verification-change record, so a passing review needs neither the approved-scope justification nor explicit confirmation for those changes.
**Suggested fix:** Include changed approved verification entry points and their configuration in the guard, and require an explicit independent verification-change disposition for repairs so gaps in path inference cannot silently skip the justified review. Test an altered verification script with the retained command string and a justified test configuration correction.
**Resolution:** The private supervisor records the entire repair path set and requires verification justification. The independent reviewer must inspect both Git deltas and explicitly approve verification. Docker coverage changes both the retained verification script and runner configuration, replays the same command, and confirms that Pass without explicit approval is rejected. Independent re-review confirmed both the path validation and the approval transition offline. The focused transition probe rejected Pass without approval and accepted Pass with approval. The Docker variant was skipped.

### 35/F-104 [P1] closed - A new failing CI run reuses an obsolete infrastructure diagnosis

**File:** engineering-workflows/builder/delivery.mjs:289-309, engineering-workflows/mission/private-delivery.mjs:287-293
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The classification key includes check names and conclusions but omits the run identity. In the offline private delivery fixture, an independent Infrastructure diagnosis for a failed Verify run remained authoritative after a different Verify run failed with the same conclusion. Changing the run URL and start time still entered infrastructure recovery. Delivery suppressed an independent diagnosis of the new run before it could save the new observation. A persistent product failure after an outage can exhaust infrastructure recovery without becoming eligible for product repair.
**Suggested fix:** Keep the logical repair identity stable for deduplication and budget tracking. Bind reuse of a diagnosis to the current trusted failed run evidence. Reclassify changed evidence without spending another round, and cover a same-conclusion rerun after an Infrastructure verdict.
**Resolution:** The diagnosis binds to the failing run evidence separately from the logical repair. The private delivery fixture confirms same-run recovery, ignores an unrelated passing check, independently diagnoses a same-conclusion rerun and rejects a stale Infrastructure verdict. Independent re-review confirmed those cases in offline Verify and the focused suite. The supervisor reused the reservation across refreshed evidence. F-105 covers a separate change to unrelated PR activity while the failed run stays the same.

### 35/F-105 [P1] closed - Ordinary PR comments restart recovery for the same failed CI run

**File:** engineering-workflows/builder/delivery.mjs:299-306, engineering-workflows/.agents/skills/workflow-pr/scripts/advisory-evidence.mjs:125-150, engineering-workflows/mission/private-delivery.mjs:287-292
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, performance, tests)
**Why it matters:** With blocking review enabled, the CI failure identity includes the full advisory snapshot. An offline private delivery probe changed an ordinary PR comment with zero blocking findings and an identical failed Verify run. Delivery changed the logical failure ID and queued a new independent diagnosis after entering infrastructure recovery. A new diagnosis advances the mission revision, giving the same outage a new retry scope. Repeated unrelated comments can generate extra paid review sessions and postpone the bounded infrastructure blocker.
**Suggested fix:** Keep CI diagnosis and recovery bound to the failed run and its governing CI policy. Bind independent PR classification to the current blocking findings and their disposition evidence. Reuse the same criteria before dispatching a reserved repair. Cover ordinary comment changes and substantive blocking-finding changes alongside a same-conclusion CI rerun.
**Resolution:** Independent diagnosis and repair dispatch use the failed CI runs and blocking review evidence. The full PR snapshot still governs delivery and merge. Offline fixtures confirm that an ordinary comment edit retains the infrastructure recovery scope and deadline, leaves a reserved writer authorized, and preserves corroboration for unchanged findings. A changed blocking finding refreshes the reservation and the existing same-conclusion CI rerun still needs a fresh diagnosis. Independent re-review confirmed that ordinary PR discussion leaves the recovery scope, retry deadline, and reserved writer unchanged. The reviewer also checked that a substantive blocking-finding edit refreshes the reservation and a same-conclusion CI rerun needs fresh diagnosis.

### 35/F-106 [P1] closed - Delivery accepts diagnoses that do not match the failure source

**File:** engineering-workflows/mission/transitions.mjs:295, engineering-workflows/builder/delivery.mjs:294, engineering-workflows/mission/private-delivery.mjs:287
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The supervisor validates the receipt identity and verdict but accepts Resolved for a still-failing CI run and Infrastructure when the observation contains only blocking PR findings. An offline transition probe reproduced both. On the next poll, a Resolved verdict suppresses independent diagnosis of the unchanged failed run and sends delivery back to waiting. An Infrastructure verdict on an unresolved finding can consume the CI recovery schedule for an observation with no failed checks. Neither path can dispatch a needed product repair.
**Suggested fix:** Validate each verdict against the trusted failure sources. Require failed CI evidence for Infrastructure and a finding disposition with no unresolved failed CI for Resolved. When both sources are present, require a disposition for each and preserve an unresolved blocker. Cover invalid verdicts through repeat delivery polls.
**Resolution:** Independent re-review confirmed that verdict validation requires matching failure sources and corroboration for passing diagnoses. Delivery and status disregard older unsupported verdicts, including prior corroboration tied to those verdicts. The private delivery fixture covers fresh challenges, repeated polls of persisted invalid verdicts, mixed CI and blocking findings, and advisory findings alongside CI.

### 35/F-107 [P1] closed - Regression repair dispatch skips the live PR identity check

**File:** engineering-workflows/mission/private-stage.mjs:67-90, engineering-workflows/mission/private-completion.mjs:51-55
**Found:** 2026-12-15 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The supervisor verifies the live PR before accepting a regression result. After that result reserves a repair, a later worker tick checks the live PR only for a delivery-triggered repair. A regression-triggered repair can start or resume a writer on the old candidate if someone changed the PR head between those ticks. An offline dispatch probe supplied a live adapter that reported a replacement SHA and confirmed that the writer ran without any remote lookup. The publisher's later lease cannot prevent the stale writer dispatch.
**Suggested fix:** Reconfirm the retained PR and exact head before starting or resuming a regression-triggered writer. Preserve the reservation and refuse stale dispatch when the identity changes. Exercise a persisted regression repair with a PR head change between reservation and dispatch.
**Resolution:** Independent re-review confirmed that regression repair dispatch checks the published PR URL, open state, head SHA, branch and base before writer launch. The supervisor fixture changes the head after reservation, checks that no writer ran and then restores the reviewed head for the same round.

### 35/F-108 [P1] closed - Fresh repair writers must guess exact prior verification commands

**File:** engineering-workflows/mission/private-role.mjs:145-158,217-218,284-293 and engineering-workflows/mission/private-workspace.test.mjs:321-330,403-410
**Found:** 2026-12-15 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The supervisor rejects a repair unless the writer returns every saved command verbatim. The fresh writer receives the plan and selected repair facts, with no prior command list or access to the private checkpoint. A prior writer can supply an ad hoc command with setup steps absent from the repository. The fixture supplies that exact string to both sessions through a shared variable. A fresh writer returning the repository test script alone will fail before verification, even if the fix is correct.
**Suggested fix:** Have the trusted supervisor replay the saved commands alongside additional writer checks on the clean candidate. Exercise an initial ad hoc command and a repair session that only supplies its own checks. Confirm that a retained failure still prevents advancement.
**Resolution:** Independent Docker re-review verified that the supervisor replays the retained ad hoc check before the fresh writer’s own command. A failed retained check stopped advancement without saving a candidate. The successful checkpoint contained both commands in order.

### 35/F-109 [P2] closed - Private repair facts label advisory findings as blocking

**File:** engineering-workflows/mission/private-role.mjs:127-135
**Found:** 2026-12-15 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A product CI failure can coexist with advisory findings. An offline repairContext probe with advisory mode and null blocking evidence returned the advisory hash in blockingFindings. This gives the writer contradictory scope information even though the finding did not trigger repair.
**Suggested fix:** Filter current observations through observedBlockingFindings before extracting hashes. Cover advisory and blocking modes alongside a product CI failure.
**Resolution:** Independent re-review confirmed that repairContext uses observedBlockingFindings. The mixed CI fixture retained the blocking hash and excluded it under advisory and skipped policies.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 6b31f5e1d3f04333d3e3d5b78f1ff14648058330
**Base commit:** f05994dba233b9131f11dc2fe636172d16efdcdf
**Base ref:** main
**Spec hash:** 90c23da70d962a9b4234a5f9e3183635267c362d61c326faf4672b9209251777
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-14T22:55:19Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-14T22:59:54Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git diff --check main...HEAD`: pass
- `EW_VERIFY_BASE=$(git merge-base main HEAD) bash .github/scripts/engineering-verify`: pass
- `EW_PRIVATE_TEST_IMAGE=sha256:452a97b71465cc1dfb61eddf8e5f3b6f156bab7de21f37d25d8a61eaccc24844 node --test engineering-workflows/mission/{private-delivery,private-workspace,mission-controller,local-acceptance}.test.mjs`: pass

## Evidence

- Reviewed the full 21-file checkpoint against the verified spec and repository standards, including the gate, advisory and CI evidence, delivery, private execution, transitions, recovery, status, documentation and fixtures.
- The focused suite passed 47 tests with zero skips. It exercised concurrent reservations, changed evidence, interrupted publication, budget exhaustion, operator continuation, clean Docker verification replay and independent review of the repair delta.

## Findings

- F-108 and F-109 closed. No new findings.

## Remaining risk

- Offline GitHub fixtures and local Linux Docker runs leave live Windows and hosted service qualification to feature 36.
