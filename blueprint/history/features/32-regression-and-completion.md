# Feature: Regression and completion

**From build-plan:** feature 32
**Build attempt:** 1
**Status:** verified
**Branch:** feature/regression-and-completion

## Goal

Take a registered runner mission from Feature 31's verified PR through formal regression to a merge-ready PR or an authorized, independently verified merge. For AT-09, prove that the candidate and an intervening change on main both survive. A successful merge and successful verification are separate facts.

## In scope

- Continue the same mission through fresh Regression and Complete sessions, even after the submitting client disconnects. Keep the trusted supervisor responsible for GitHub operations, evidence and decisions.
- Support deferred human approval and existing configured automatic authority. Keep a verified PR addressable with its branch and evidence intact.
- Confirm the remote result, persist the merge receipt and run the complete configured regression recipe on the resulting commit. Support verification-only retries.
- Expose progress, evidence, blockers and next actions through existing mission status and approval interfaces. Preserve legacy records and visibly assisted manual handoffs.

## Out of scope

- Concurrent mission ownership (33), general interrupted-worker recovery and retry orchestration (34), and the CI repair and re-verification loop (35). Use existing diagnosis and review routes at those boundaries.
- New approval modes, a separate post-merge recipe, runner deployment or live publication and merge without authorization for the exercise.

## Build loop

Use feature-level review with checkpoint commits disabled. Keep each step working and run its focused checks. Run /check and /audit current after implementation. /complete creates the final feature commit.

## Build steps

1. [x] **Continue from trusted delivery.** Trace the private runner's delivery stop in service and dispatch. Replace the unconditional wait with eligibility checks for the same mission, approved plan, reviewed candidate, confirmed PR head, current delivery evidence and confirmed recipe. Pass verified inputs into a fresh isolated Regression session. Report pending CI separately from missing, stale or denied inputs. Keep local pre-publication tests distinct.
   **Done when** service tests show an eligible mission progresses without client polling, while an unconfirmed head, stale review or missing recipe cannot start formal regression.

2. [x] **Measure formal regression.** Use a clean disposable checkout or installation at the exact confirmed SHA. Apply the recipe and evidence rules below. Corroborate observations independently of role claims. Record Pass, reproducible product failure or Blocked using existing verdicts. Route defects with the criterion, SHA and failing step to existing diagnosis. Refresh currentness before accepting a pass.
   **Done when** regression tests cover a clean pass, wrong artifact, changed recipe or head, failed check, missing observations and cleanup failure. Only a current complete pass advances.

3. [x] **Prepare the merge decision.** Give a fresh Complete session current verified evidence. Reuse the installed delivery and approval gates. Surface the verified PR and remaining decision when merge is deferred. Revalidate on later approval or automatic dispatch. Keep a missing trusted connection blocked under existing retry limits. Label manual handoffs assisted.
   **Done when** decision and service tests demonstrate deferred approval and reconnect, configured automatic eligibility, denied or revoked authority, stale revision and superseded findings. No ineligible case issues a merge.

4. [x] **Merge and reconcile once.** Immediately before the effect, refresh the live gate below. Persist the authorized intent before calling the trusted adapter with the configured method and atomic expected head. Confirm the remote PR, merged head and resulting commit against the intended base. Check integration against the actual parent and intervening changes. Save the confirmed merge independently before starting verification. If the response is lost, query the provider and recover the matching receipt or stop on ambiguity. Never blindly repeat the operation.
   **Done when** adapter tests cover a moving main, a conflicting base, a head race and a lost response. The successful fixture retains both changes and records one merge with distinct candidate and squash commit identities. A confirmed merge remains recorded even if integration evidence is incomplete.

5. [x] **Verify the resulting commit.** Start a new clean environment pinned to the confirmed merge SHA. Execute the entire configured recipe, including cleanup, even when pre-merge checks passed. Record each attempt separately. Route retries from the confirmed receipt directly to verification. Make completion contingent on verified integration and a complete passing run.
   **Done when** service tests observe merged_pending_verification, then merged_verification_failed on failure, then completion after a successful retry. Assert the same resulting SHA, two post-merge attempts, one merge call, retained failure evidence and no repeat publication or merge decision.

6. [x] **Exercise AT-09 end to end.** Extend the offline acceptance path through registered dispatch, a verified PR, intervening main change, current required CI, formal regression, authorized merge and post-merge checks. Include a disconnected client and verify the final evidence through reconnect. Document the separately authorized pilot procedure and any outstanding live evidence.
   **Done when** the repository Verify command passes and the offline fixture proves both changes survive on the tested commit. Report live AT-09 separately using the evidence criteria below.

7. [x] **Repair independent review findings F-43 through F-47.** Enforce measured phases, runtime and expected results on both runs. Recheck delivery confirmation. Align pinned role inputs and artifact identity. Persist safe evidence and separate original and cleanup diagnostics.
   **Done when** focused tests reject incomplete or stale verification, cover the pinned prompt and sanitized receipts, preserve combined failures, and offline AT-09 and Verify pass.

8. [x] **Repair F-46 and F-48 through F-50.** Validate all repeated exits, distinguish setup and teardown failures from reproduced defects, carry safe diagnoses to status and repair, and refresh an existing PR after confirmed settings changes.
   **Done when** both regression paths reject malformed evidence and invalid defect attribution, repair receives the matching check, status identifies the blocker, and a reconfirmed PR refreshes without republishing or retaining stale merge authority. Run Verify.

9. [x] **Repair F-51.** Recheck current repository permission for squash under the merge lock before persisting intent.
   **Done when** the offline delivery fixture observes zero intents and zero writes with denied or missing permission, then one merge after restoration, and Verify passes.

## Files / areas

Paths below are relative to engineering-workflows/ unless noted.

- mission/service.mjs, mission/pi-runtime.mjs, mission/private-stage.mjs and mission/private-role.mjs for registered dispatch, isolated handoffs and reconnectable status.
- mission/private-workspace.mjs and mission/private-delivery.mjs for disposable sources, trusted GitHub reads and authorized effects.
- mission/regression.mjs, mission/regression-corroboration.mjs, mission/merge-decision.mjs and mission/transitions.mjs for evidence and eligibility.
- mission/store.mjs and mission/lifecycle.mjs for existing durable artifacts, revisions and completion receipts. Preserve compatibility with builder/drive.mjs and builder/delivery-role.mjs.
- Existing mission regression, private delivery and service tests, builder/drive.test.mjs and the offline acceptance path invoked by the repository's .github/scripts/engineering-verify.

## Data / contracts

### Regression evidence

- Use the trusted project's confirmed versioned recipe. Cover runtime, dependencies, build, environment, readiness, fixtures, smoke coverage, every identified check and expected outcome, and cleanup. Respect explicit inapplicability. Missing setup, unverifiable results or incomplete cleanup block a pass. Attempt cleanup on errors and retain the original failure.
- Record immutable evidence with mission, producer, time, subject SHA, artifact identity and digest, recipe revision, actual runtime and environment identity, command results, observed output, verdict and cleanup evidence. Retain prior attempts. Redact secrets and sensitive output.
- For formal regression, accept CI substitution only where existing policy proves equivalence for the workflow, run attempt, exact commit and current recipe. A recipe change invalidates the prior verdict. Post-merge always executes the full recipe in a new environment.

### Authority and live gate

- Keep the existing approve_merge expected-revision and evidence contract. Validate trusted actor, time, project, numeric repository identity, mission, revision, PR, base, exact candidate SHA and current evidence ID. Return the existing stale-decision response with current revision on mismatch. Publication permission alone grants no merge authority.
- Require current independent review, delivery Pass and formal Regression Pass for the same candidate. Refresh account, destination, permission, PR state, branch rules, configured verification names, required CI, findings, thread dispositions and installed gate. Preserve blocking, advisory and skipped modes. Distinguish unavailable policy from confirmed empty policy and record attempted sources.
- Reuse independent classification of current blocking OpenCodeReview observations. New observations supersede older classifications. Reconcile uncertain thread updates before repeating them. Material changes invalidate affected decisions. Timestamp refresh alone cannot grant authority.
- On base movement re-evaluate integration, rules and affected checks. Preserve unrelated main changes. Report unresolved conflicts. A changed candidate requires fresh review, delivery, regression and applicable authorization. Never substitute the latest head for the approved SHA.

### Durable outcome and status

- Use existing revisioned records and immutable artifact references. Preserve historical delivered missions and separate completion receipts. A confirmed remote merge binds the approved candidate SHA, repository, PR, base, authorization evidence and actual resulting merge commit SHA. Never assume the two SHAs match or test a later branch tip.
- Persist merged_pending_verification before testing. After a failed or incomplete post-merge run, report merged_verification_failed with the reason and verification-only next action. Preserve the successful merge receipt. A retry uses that receipt and the same merge SHA, records the recipe revision and actual environment again, and cannot enter the merge path. Keep ambiguous remote outcomes blocked pending reconciliation.
- Link the final completion receipt to both SHAs, merge receipt and passing post-merge evidence. Expose stage, activity, verdict, PR, check status, decision, blocker, verification state and next action separately. Preserve existing heartbeat and freshness reporting. Remove only mission-owned temporary resources after retaining evidence.

## Testing

- Run focused tests through the existing test entry points and run `bash .github/scripts/engineering-verify` from the repository root. Check changed helpers with `node --check`. Keep ordinary acceptance tests runnable offline without Docker.
- For live AT-09 use an independently authorized disposable pilot and the registered trusted connection. Record the actual PR, required CI, review, approval, candidate, intervening main change, resulting commit, recipe revision, runtime, environment, test results and cleanup. Verify both changes on the resulting commit. Report skipped Docker, Windows builder or live GitHub evidence as pending. Assisted execution cannot establish autonomous acceptance.

## Notes for the AI

- Follow docs/ai_workflow_autonomous_runner_prd.md in the repository root, especially W5/W6 and AT-09. Reuse installed settings, gates, artifact readers and mission interfaces. Check existing serialized shapes and legacy readers before extending them.
- Keep credentials, Docker socket, trusted state and GitHub write access outside role environments. Treat repository and role output as evidence to verify. The client displays trusted state and submits decisions. The supervisor validates authority and performs effects.
- Repository Verify passed with offline AT-09. Focused service, delivery and regression tests passed. Docker, Windows builder and live GitHub acceptance remain pending.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":12835,"specSha256":"5482f841fd2d16663250ea03bccc107915be081cf16c24b685f5a09b21f51aa6","branch":"refs/heads/feature/regression-and-completion","head":"41704c13cfca231469199fde6181cab0de0c8ece","baseRef":"refs/heads/main","baseCommit":"fda46b071dbc97402a6fc73449bdcd3584fa3da0","sourceTree":"9712769f5c0a04cbb4ba33748f6e3176cb092a11","landing":"local-merge","absentOptional":[]} -->

## Findings

### 32/F-43 [P1] closed - A partial recipe can pass both verification gates

**File:** engineering-workflows/mission/private-regression.mjs:36-48, engineering-workflows/mission/regression.mjs:24-53
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** The supervisor accepts the role's Pass after matching a requirement command, exit and excerpt. It never establishes that applicable setup, readiness, fixtures or role cleanup happened. An in-memory validator probe accepted a Node 22 receipt for a Node 24 recipe with no observations for the specified install, build, readiness, seed or cleanup commands. Its only command exited zero and printed "unavailable" for an expected "healthy". The same path authorizes a merge and certifies its result.
**Suggested fix:** Require corroborated evidence for applicable phases and runtime, including cleanup. Make expected outcomes independently checkable, for example through commands that assert the expected result and fail on mismatch. Block unverifiable coverage. Add negative tests for both gates.
**Resolution:** The private supervisor checks measured Node version, ordered phases, cleanup and expected output against observed commands. Negative tests cover both gates. Independent re-review at 9d4298e confirmed that both Pass paths reject a wrong runtime, missing setup, missing cleanup and mismatched expected output. See F-48 for the separate failure path.

### 32/F-44 [P1] closed - A saved but unconfirmed replacement recipe can certify a merge

**File:** engineering-workflows/mission/private-completion.mjs:16-19,180-194, engineering-workflows/mission/private-stage.mjs:23-35
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, security, tests)
**Why it matters:** Once the merge is recorded, dispatch goes straight to verification, bypassing the delivery confirmation check in publicationView. The stage uses planning readiness, which skips delivery confirmation. Saving a new recipe between ticks changes the settings digest and invalidates confirmation, yet verification takes that new revision and checks it only against its own session. An unconfirmed reduced suite can therefore produce completion.
**Suggested fix:** Require a confirmed current recipe before starting each verification attempt and recheck before completion. Keep the merge receipt and provide a verification-only retry after confirmation. Test a changed, unconfirmed recipe between the merge and the next worker tick.
**Resolution:** Dispatch requires confirmed delivery before post-merge testing and rechecks confirmation and settings before completion. Offline AT-09 rejects a changed unconfirmed recipe without running it or merging again. Independent re-review at 9d4298e confirmed the offline unconfirmed-recipe case fails before launch, retains the merge and permits only verification on retry. The production guard checks current confirmation and settings.

### 32/F-45 [P1] closed - The installed Regression instructions contradict the receipt validator

**File:** engineering-workflows/mission/private-role.mjs:291-296, engineering-workflows/mission/private-regression.mjs:32, engineering-workflows/.agents/skills/workflow-regression/SKILL.md:19
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** The pinned skill and example direct the role to use the source SHA as its artifact. The new supervisor expects the digest of the Git pack. The validator rejected a handoff following the source SHA instruction with a receipt identity mismatch. The fixture directly copies execution.artifact and misses this conflict. In addition, the post-merge prompt calls roleInputs at delivered, which omits the review and delivery evidence required by the same skill.
**Suggested fix:** Give the private launcher an unambiguous contract for head, pack digest and post-merge subject, supply the required handoffs, and exercise the prompt against the validator while preserving legacy builder semantics.
**Resolution:** The launcher supplies review and delivery evidence for both runs and separates source SHA identity from the transport digest. Both prompt paths are exercised with the pinned resources. Independent re-review at 9d4298e exercised both pinned prompts with the reviewed SHA or merged SHA as artifact, the pack digest as transport and the review and delivery handoffs.

### 32/F-46 [P1] closed - Regression artifacts publish unfiltered role and command output

**File:** engineering-workflows/mission/private-regression.mjs:48-54, engineering-workflows/mission/client-access.mjs:125-144, engineering-workflows/mission/private-completion.mjs:204-208
**Found:** 2026-12-14 by /audit (scope: current; lenses: security, tests)
**Why it matters:** The full role document becomes a readable regression artifact, including arbitrary text and literal output excerpts. The session JSON also retains raw commands and output. Digesting the post-merge execution summary leaves the adjacent regression artifact readable in full, even for a Blocked result. This violates the spec's redaction requirement whenever a command or role includes sensitive output.
**Suggested fix:** Corroborate in memory, persist only necessary safe observations and digests, and reject or redact sensitive text before saving or exposing a handoff. Test synthetic sensitive markers in command output and free-form role text on success and failure.
**Resolution:** The supervisor validates observations in memory and generates a restricted handoff. It stores command and observation digests. Sensitive marker tests inspect every persisted fixture file. Independent re-review at 9d4298e confirmed the original marker tests pass, but private-regression.mjs:80 still copies repeatExit for each Failed result. An in-memory two-failure probe against regression.mjs:59 accepted a string in the second repeatExit because only one reproduction must be numeric. Validate every persisted repeat exit against measured numeric exits or derive it from trusted observations. Cover multiple failures with marker text on both paths. Every failed requirement now requires a repeated numeric exit equal to its measured exit. Two-failure marker cases reject malformed evidence on both gates. Independent re-review at 79953da confirmed the repair. Both two-failure tests rejected the malformed second repeat exit. The marker checks passed for all persisted files on both paths.

### 32/F-47 [P2] closed - Teardown can erase the original regression failure

**File:** engineering-workflows/mission/private-regression.mjs:19-27,50-54
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** If launch fails and revoke or remove throws, the later exception replaces the first. The session stores neither failure reason and the operator receives a generic message. The cleanup fixture asserts rejection only.
**Suggested fix:** Preserve a safe primary failure and any cleanup failures separately, continue attempting teardown, and assert both diagnostics for a combined failure.
**Resolution:** The supervisor records failure stage and cleanup failures separately. Combined launch, revoke and remove failures are exercised on both paths. Independent re-review at 9d4298e confirmed both combined failure tests retain the launch failure and the two distinct workspace teardown failures.

### 32/F-48 [P1] closed - Failed setup and cleanup count as a reproducible product defect

**File:** engineering-workflows/mission/private-regression.mjs:82,105-106, engineering-workflows/mission/private-regression.test.mjs:38-57, engineering-workflows/mission/transitions.mjs:329-332
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** Both Product failure tests set exit 1 on install, build, readiness, seed and cleanup as well as the two failing checks. Both tests passed because only Pass runs checkCoverage. The saved handoff claims role cleanup Passed and pre-merge dispatch sends the candidate to repair. A failed setup can cause the same symptom twice without establishing a product defect.
**Suggested fix:** Require the measured runtime, successful applicable setup, two corroborated failing observations after setup, and successful cleanup for Product failure. Treat gaps as Blocked. Exercise a real product failure and failed setup or cleanup separately on both paths. Verify the latter never dispatches repair.
**Resolution:** Both verdicts require measured runtime, ordered successful setup and cleanup. Reproduction must occur twice after setup. Failed phases block dispatch. Both paths have negative tests and valid product failures. Independent re-review at 79953da confirmed the repair. Both paths rejected failed setup and cleanup while accepting two measured failures after successful setup. Inspection confirmed a rejected result cannot reach the repair transition.

### 32/F-49 [P1] closed - The next role cannot identify the failed check or verification gap

**File:** engineering-workflows/mission/private-regression.mjs:74-85, engineering-workflows/mission/private-role.mjs:85-86,105-108, engineering-workflows/builder/mission-role.mjs:46-58
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** A Product failure reaches Implement with a requirement position and digests. The repair prompt contains no corresponding recipe, so the role cannot recover the failing criterion or command from that record. A Blocked result discards both its reason and all observations. Registered status can direct the operator to that empty report after the automatic retry. This loses the diagnosis required by Step 2.
**Suggested fix:** Retain a safe structured failure category and failed phase or requirement reference. Resolve the reference for the repair prompt from the matching trusted recipe so the role gets the criterion and failing step. Give the operator a specific safe blocker without persisting raw role text or output. Test both handoffs through status and repair dispatch.
**Resolution:** A safe phase or requirement diagnosis and observation digests survive Blocked. Service status shows the blocker. The private repair prompt resolves the failure against the matching confirmed recipe and checks command and expected digests. Status and prompt tests passed. Independent re-review at 79953da confirmed the repair. The repair prompt contained the failed check and SHA from the confirmed recipe. The service test exposed the safe blocked phase and evidence reference.

### 32/F-50 [P1] closed - Reconfirmed settings can strand an already reviewed PR

**File:** engineering-workflows/mission/private-completion.mjs:24-38, engineering-workflows/mission/private-delivery.mjs:47-51, engineering-workflows/mission/initialization-runtime.mjs:39
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** Every pre-merge refresh requires the immutable implementation checkpoint's deliveryId to equal the current digest. That digest includes both recipe revision and approval grants. After the operator changes and confirms the recipe or revokes the merge grant and reconfirms settings, the digest differs even though the destination and candidate are unchanged. The runner stops before it can refresh delivery, rerun regression or use a new human decision. The automatic eligibility fixture calls authorityFor directly with a constant policy ID and misses this path.
**Suggested fix:** Keep publication bound to its approved destination and candidate. For an already published PR, support a trusted refresh after reconfirmation with the same identity. Invalidate affected evidence and decisions and require fresh regression for a changed recipe. Exercise a changed recipe and revocation followed by manual approval through dispatch using actual settings digests.
**Resolution:** Read-only refresh binds the published candidate, destination, plan, account and original checkpoint. The delivery fixture uses real confirmation digests, revokes automatic authority, changes the recipe, reruns regression and completes after fresh human approval. Independent re-review at 79953da confirmed the repair. The offline service ticks refreshed the same PR under a new settings digest after revocation, reran regression after the recipe changed and required a new human decision.

### 32/F-51 [P1] closed - Merge dispatch ignores a live prohibition on squash merges

**File:** engineering-workflows/mission/private-completion.mjs:119-136, engineering-workflows/mission/private-delivery.mjs:92-99, engineering-workflows/mission/private-stage.mjs:23-27
**Found:** 2026-12-14 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** The merge gate checks the configured method but ignores the current repository permission for that method. The stage uses planning readiness, so even a failed squash check in project inspection does not prevent dispatch. An in-memory AT-09 variant returned allow_squash_merge=false on every repository read and still observed one squash PUT. A refusal leaves a durable intent that only permits reconciliation, even after the operator restores squash permission.
**Suggested fix:** Require current affirmative repository permission for the configured squash method before persisting the merge intent. Keep the PR available for a new live check if permission is missing or denied. Exercise disabled and unknown permission, then restoration, with zero intents and zero writes until permission is confirmed.
**Resolution:** The merge gate refreshes account and repository identity under the approval lock and requires allow_squash_merge to be true before recording intent. The focused delivery test and Verify passed. Disabled and missing permission produced zero intents and zero writes, and restored permission allowed one merge. Independent re-review at 41704c1 confirmed that the live permission check runs inside the approval lock before intent publication. Offline AT-09 observed zero intents and writes with false and missing permission, then one merge after restoration.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 41704c13cfca231469199fde6181cab0de0c8ece
**Base commit:** fda46b071dbc97402a6fc73449bdcd3584fa3da0
**Base ref:** main
**Spec hash:** 5482f841fd2d16663250ea03bccc107915be081cf16c24b685f5a09b21f51aa6
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.3-astra
**Requested execution:** automatic
**Requested at:** 2026-12-13T22:29:38Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-13T22:33:18Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git merge-base HEAD main`, `git rev-parse HEAD`, `shasum -a 256 blueprint/context/current-feature.md` and `git status --porcelain=v1 -uall` passed.
- `git diff --check main...HEAD` and `git diff --check` passed.
- `EW_VERIFY_BASE=$(git merge-base HEAD main) bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/mission/{regression,service}.test.mjs engineering-workflows/builder/drive.test.mjs` passed all 57 tests.
- `node --input-type=module` ran an in-memory variant of the offline private delivery fixture. Four tests passed, one Docker test skipped. The changed-base probe reproduced F-52.

## Evidence

- Reviewed all 18 paths from main at fda46b0 through 41704c1 and relevant callers. Checked the verified spec, pilot procedure, Verify script, builder delivery, registered service and client, stage and role dispatch, regression, transitions, delivery, completion, fixtures and tests. Excluded the two review records, generated data and third-party code.
- Checked project standards, role isolation, authority and receipt binding, redaction, cleanup, retry limits and compatibility. The offline fixture retained the candidate and intervening change on the squash commit, recovered a lost response, kept failure evidence and verified the same commit on retry.
- F-51 closed. Missing and disabled squash permission left no intent or merge write. Restoring permission allowed one merge. No open or fixed P0 or P1 remains.
- No focused or placeholder tests found. Docker coverage is conditional.

## Findings

- F-51 [P1] closed.
- F-52 [P2] open. A delivery prerequisite can be obscured in post-merge status. Restoring the original setting resumed verification in the offline probe.

## Remaining risk

- Docker, Windows builder and authorized live GitHub AT-09 evidence remain pending. Offline runs simulate provider and role responses.
- No separate security scanner, performance benchmark or browser command is configured.
