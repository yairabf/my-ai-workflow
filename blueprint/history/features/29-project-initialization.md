# Feature: Project initialization

**From build-plan:** feature 29
**Build attempt:** 1
**Branch:** feature/project-initialization
**Status:** verified

## Goal

An operator can prepare a registered project for workflow missions, understand what is missing, review the exact changes and continue interrupted setup. Feature 26 supplies the verified checkout and project identity.

## In scope

- Inspect project knowledge, execution and delivery independently. For each dimension, return evidence, missing inputs and the smallest corrective action. Repeated inspection is read-only.
- Preserve existing documentation, conventions and settings. Generate only missing material or improvements the operator explicitly approves. Ask the operator only for information the checkout cannot supply.
- Provide resumable initialization through the project service. Keep manual initialization available outside the factory. Confirm settings through existing workflow helpers and publish repository changes through an authorized, reviewed initialization PR.

## Out of scope

Standalone implementation belongs to Feature 30. Bot integrations, new model providers and changes to existing mission history are outside this feature.

## Build loop

Review the feature as a whole. Keep each step working, run its focused checks, and leave checkpoint commits disabled. Run the repository Verify gate before feature review. The completion workflow creates the final feature commit.

## Build steps

1. [x] Extend registered-project inspection to recognize equivalent documentation by content. Cover purpose, users, scope, stack, data model, architecture, conventions, constraints, roadmap, build, tests and CI. Classify each area as ready, incomplete, missing or conflicting and cite supporting paths. **Done when** registration tests exercise new, partial, complete and conflicting projects, repeated inspection leaves their files and settings unchanged, and each readiness dimension reports its own evidence and gaps.
2. [x] Expose operator-scoped `initialize_project` through the existing service and client routing. Resume saved answers, surface conflicts for resolution and present missing questions. For new projects reuse Blueprint templates and workflow installation helpers for overview, feature acceptance criteria, rules, architecture, verification and agent instructions. Complete projects proceed directly to runtime confirmation. **Done when** an interrupted setup resumes after restart at the first unanswered question, another project cannot access the answers, and a mature-project preview preserves existing content except for explicitly approved improvements.
3. [x] Preview the complete proposed diff and destination. Bind operator approval to the registered project, exact proposal revision and digest. Publish only the approved proposal through an authorized initialization branch and reviewed PR. For an empty repository, describe the initial base operation and obtain explicit authorization before bootstrap. **Done when** service tests show that changed proposals require fresh approval, revoked or cross-project decisions fail, and retries, including after interrupted publication, recover the existing branch and PR without duplication.
4. [x] Run first-time Initiate and confirm the runtime, authentication, permissions, models, delivery and regression settings through existing helpers. Preserve configured choices and report precise corrections. **Done when** a missing prerequisite, altered pin, unavailable model, unverified authentication, incomplete delivery configuration or missing recipe produces a specific readiness gap, and correcting it clears only the affected gaps.
5. [x] Apply readiness at mission admission and resume. Permit explicitly authorized read-only investigation or planning while delivery preparation is pending. Require material scope and verification questions, destination, models, regression recipe and permissions to be settled before implementation. **Done when** integration tests cover a waiting mission resuming under its original ID, a read-only plan with delivery pending, denied mutation and compatibility with existing projects, registrations and mission history. Run the full Verify gate.

6. [x] Repair independent review findings F-43 through F-45. Planning reads project documents through the recorded Git archive. Preserve an accepted roadmap alongside an existing custom backlog. Clear corrected preparation blockers before a pending manual approval. **Done when** the mixed-plan regression, registration and service suites, and repository Verify pass.

7. [x] Repair F-46 and F-47. Record confirmed conflicts in the supplemental decisions document and evaluate mission knowledge from regular files in the worker’s Git archive. **Done when** the mixed-plan fixture resolves its conflict and admission waits until the project knowledge reaches the verified base.

8. [x] Repair F-48. Bind each decision to its declaration and observed alternatives. **Done when** the registration regression shows a runtime decision leaves a later database conflict blocking readiness and changed alternatives require fresh confirmation.

9. [x] Repair F-49. Keep direct Pi planning requests waiting while automatic plan approval is enabled. Recheck the current permission when capturing mission grants. **Done when** registration and service tests show that switching to manual approval resumes planning under the original request and mission IDs, a concurrent permission change cannot admit a mission with an incompatible grant, and `bash .github/scripts/engineering-verify` passes.

10. [x] Repair F-50. Recover the existing branch and PR when retrying an interrupted publication. If previously merged project documentation is later removed from the default branch, use the applicable saved answers to preview the missing changes against the current base. **Done when** service tests show that the retry creates no duplicate branch or PR, the removal produces a fresh diff, the old approval cannot publish it, and approving the new revision and digest publishes the replacement. Run `bash .github/scripts/engineering-verify`.

11. [x] Repair F-51 and F-52. Use the shared model candidate resolver during registered-builder inspection and reconcile published initialization receipts with the current PR state. **Done when** registration tests cover fallback-only and ineligible catalogs, closed PR recovery, reopening and merged status without duplicate publication, and Verify passes.

12. [x] Repair F-53. Run registered-builder Pi version and model discovery in the configured reader. **Done when** inspection follows the reader with conflicting host results in both directions, direct Docker Pi coverage passes, and Verify passes.

13. [x] Repair F-54. Skip preparation on idle approval ticks. **Done when** repeated idle ticks leave the worker checkpoint untouched, a current blocker is rechecked, human approval still enforces readiness, and Verify passes.

14. [x] Repair F-55. Suppress sensitive conflict values before formatting inspection results. **Done when** read-only inspection, initialization questions and persisted preparation diagnostics omit synthetic credentials, changed alternatives invalidate prior decisions, and Verify passes.

15. [x] Repair reopened F-55. Omit every raw alternative from public conflict reports and diagnostics while preserving paths and decision IDs. **Done when** generic header alternatives stay private across inspection, initialization and worker diagnostics, and Verify passes.

16. [x] Repair F-56. Reject HTTP authorization headers before preview or publication. **Done when** generated overview tests reject credential-bearing local plan edits without disclosing or saving the values.

17. [x] Repair F-57. Check worker pauses before preparation. **Done when** paused ticks skip preparation, retry grants trigger readiness before dispatch, blocker recovery still works and Verify passes.

## Files / areas

- Extend the inspection and regression coverage in `engineering-workflows/mission/project-registration.mjs` and `engineering-workflows/mission/project-registration.test.mjs`.
- Wire service behavior through `engineering-workflows/mission/service.mjs` and `engineering-workflows/mission/client-access.mjs`. Document the operator flow in `engineering-workflows/mission/README.md`.
- Reuse installation, setup and readiness mechanisms in `engineering-workflows/install.mjs`, `engineering-workflows/setup.mjs` and `engineering-workflows/readiness.mjs`, plus existing project approval, model, delivery and regression helpers.

## Data / contracts

- Resolve identity and authority server-side from the trusted registration and configured operator permissions. Keep answers and proposal progress scoped to the immutable repository identity outside the checkout. Existing registrations without initialization state remain readable. Preserve existing mission records and checkout-local configuration.
- Persist each accepted answer before acknowledging it. Use the existing service revision and decision conventions. Compute the proposal digest server-side over the exact reviewed changes and their publication target and base. Revalidate the revision, digest, base and current authority before publication. Reject stale decisions with a recovery action to inspect the current preview. Persist enough publication identity to reconcile concurrent retries and remote success followed by local interruption.
- The client displays questions, evidence, diff, pending decisions and the resulting PR. The service verifies approvals and grants, enforces permitted operations and returns actionable failures. Keep credentials, private Git metadata and authentication material out of previews, commits and receipts.
- Validate the operator-selected release and source revision, installed versions, role definitions and prerequisites, binaries, provider access, Git identity and baseline commands. Use Pi first and retain qualified adapter overrides, existing model preferences and fallback order. Distinguish local model discovery from authenticated role smoke evidence. Preserve installation conflicts for resolution and require explicit migration for incompatible versions.
- Confirm delivery account, repository, base, connection, permitted operations, CI names and modes, review policy and merge method. Confirm the versioned regression recipe covers runtime, dependencies, build, environment, readiness, fixtures, cleanup, CI equivalence and uniquely identified checks with expected outcomes. Record inapplicable steps explicitly.

## Testing

Use the existing project service and registration test harness for PRD acceptance cases AT-03, AT-04 and AT-07. Exercise the normal client path, restart and retry boundaries, including partial publication, changed proposals, separate projects and revoked grants. Assert that inspection, denied operations and read-only planning leave protected state unchanged. Verify compatibility using pre-feature registrations and mission history.

Baseline verification passed before drafting: `bash .github/scripts/engineering-verify` exited 0. Repeat after implementation. The baseline establishes repository health only.

## Notes for the AI

Use the W2/W3 requirements in `docs/ai_workflow_autonomous_runner_prd.md`, particularly FR-02 and FR-03. Extend existing settings and authorization mechanisms. Check existing persistence and publication helpers before choosing where to store initialization progress or how to reconcile a PR. Use repository fixtures for offline checks and identify live evidence separately.

Template provenance is recorded in `engineering-workflows/mission/blueprint-template/source.json`. The packaged 1.17.0 overview convention and fingerprint match the installed 1.16.1 version. Initialization uses local template assets and preserves authored project files.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":11913,"specSha256":"8848a0c771deeed16c058b95e637c0ea7412af63f6c05e805fc110b031a7b087","branch":"refs/heads/feature/project-initialization","head":"d8853c63dd1940fca8c6953e8d342380fc61cb72","baseRef":"refs/heads/main","baseCommit":"507fef5558243bd920481edff6639cf31f298b94","sourceTree":"300be0491397feec1431bbe33ea62bad4e5b3e52","landing":"local-merge","absentOptional":[]} -->

## Findings

### 29/F-43 [P1] closed - Planning sends working-tree documentation outside the pinned mission snapshot

**File:** engineering-workflows/mission/pi-planning.mjs:68
**Found:** 2026-12-13 by /audit independent current (security, quality, tests)
**Why it matters:** Knowledge inspection recursively includes untracked and ignored Markdown and text files. The planning prompt reads each matching file in full from the current checkout and sends it to the provider. A local-only notebook containing a recognized project heading therefore enters the prompt, even though the role's workspace is an archive of the approved base that excludes that notebook. Changes to tracked notes after preparation can also change the evidence for the same mission.
**Suggested fix:** Derive the planning context and its contents from the recorded base tree. Test that ignored and untracked notes and post-preparation edits do not appear in the model request.
**Resolution:** Removed working-tree evidence from the provider prompt. Both roles inspect documents through the workspace archive built from the stored base commit.

### 29/F-44 [P1] closed - A mixed existing-plan checkout loses the approved roadmap answer

**File:** engineering-workflows/mission/project-initialization.mjs:92
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** If blueprint/build-plan.md exists with an authored title such as “Backlog” and no recognized roadmap heading, and project-plan.md is absent, initialization asks for the roadmap. The document generator writes that answer only when the build plan is absent. Its supplemental decisions branch runs only when the project plan already existed. The generated overview reads the old build file. The operator's accepted roadmap and acceptance criteria are absent from the entire diff, and merging it leaves roadmap readiness unresolved.
**Suggested fix:** Include accepted decisions that could not be represented in existing documents in the supplemental proposal. Cover both asymmetric plan-file cases and re-inspect after applying the preview.
**Resolution:** The generated project plan records the accepted roadmap when an existing build plan is preserved. The mixed-plan regression applies the proposal and checks roadmap readiness.

### 29/F-45 [P2] closed - A corrected readiness blocker persists while a mission awaits manual plan approval

**File:** engineering-workflows/mission/service.mjs:357
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** The worker records preparationBlocker at the current mission revision when a readiness check fails. After correction, manual approval still makes runnable return false. The worker exits without updating the checkpoint, so mission_status keeps replacing the next action with the obsolete preparation error at that same revision.
**Suggested fix:** Clear the recorded preparation blocker when the same revision passes readiness, including when the remaining action belongs to the operator. Test status before and after the correction while manual approval remains pending.
**Resolution:** A successful readiness recheck removes the saved preparation blocker before dispatch evaluates whether manual approval is pending.

### 29/F-46 [P1] closed - A mixed-plan proposal leaves an operator-resolved stack conflict active

**File:** engineering-workflows/mission/project-initialization.mjs:106
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** With an authored build plan, a missing project plan, and two existing guides declaring different runtimes, initialization accepts the operator's stack decision and generates a project plan. Re-inspection after applying every proposed file still reports a conflicting stack. Knowledge inspection recognizes conflict resolutions only in the decisions document, which this branch omits. The project cannot clear its readiness gate through this approved proposal.
**Suggested fix:** Include the accepted conflict resolution in the recognized decisions document regardless of which plan files exist. Apply the preview and assert that the stack is ready while both original guides remain intact.
**Resolution:** Conflicting areas with accepted answers now produce supplemental decisions when generating the missing project plan. The integration fixture applies the proposal and confirms stack readiness. Independent re-review at de1c5ec: The applied mixed-plan fixture passed and inspection recognized the recorded stack decision.

### 29/F-47 [P1] closed - Mission admission accepts knowledge absent from the worker's pinned repository

**File:** engineering-workflows/mission/service.mjs:178
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** Mission preparation obtains knowledge from the live checkout. The registration suite demonstrates admission using a guide that the fixture never commits. The planning worker subsequently archives only its pinned starting commit. An untracked guide, local-only branch or pending initialization change can therefore satisfy the scope and verification checks even when those documents are absent from the worker's input.
**Suggested fix:** Evaluate mission knowledge against the same base tree used by the mission. Retain checkout-local inspection for initialization proposals and runtime settings. Exercise an untracked-only guide, the published version, and resuming the original mission ID.
**Resolution:** Admission checks the registered base archive. Later readiness checks use the saved starting commit. The fixture confirms an untracked guide cannot admit the mission and the committed guide on the verified base can. Independent re-review at de1c5ec: The admission fixture passed with the untracked guide blocked and the committed guide admitted under the original mission ID.

### 29/F-48 [P1] closed - A previous stack decision suppresses unrelated contradictory requirements

**File:** engineering-workflows/mission/project-knowledge.mjs:107
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** With a confirmed Stack decision of “Runtime = Node”, adding conflicting “Database = PostgreSQL” and “Database = SQLite” declarations in two project guides returns ready for Stack. Removing the unrelated runtime decision returns conflicting. Mission admission uses the same inspector on the pinned archive and can proceed without an operator decision on the database.
**Suggested fix:** Bind each confirmation to the declarations it resolves. Surface new or materially changed conflicts for a fresh decision, preserve earlier decisions when updating the supplemental document, and test the full sequence through re-inspection.
**Resolution:** Confirmations bind the area, declaration key and sorted conflicting values. The registration regression verifies that a new database conflict blocks readiness after a runtime decision, a separate database confirmation preserves the earlier decision, and changed alternatives reopen the question. Independent review confirmed all three transitions in the passing registration regression at ac3f731.

### 29/F-49 [P1] closed - Direct Pi admission captures an incompatible automatic plan grant

**File:** engineering-workflows/mission/initialization-runtime.mjs:102
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** Read-only Pi planning requires manual plan approval. Its preparation check skips the project’s plan permission, so intake starts a mission even when automatic plan approval is enabled. The controller captures that grant in the mission. The planning worker subsequently rejects the captured grant at every attempt, including after the operator changes the project to manual approval.
**Suggested fix:** Keep the reservation waiting until the read-only adapter can start under manual plan approval. Check the permission when capturing the mission’s grants so a concurrent change cannot create an incompatible mission. Exercise correction and resumption under the original request and mission IDs.
**Resolution:** Readiness requires manual plan approval for direct Pi. Intake rechecks under the project approval lock and holds it through grant capture. The registration regression covers a permission change during intake and resumption under the original reservation. Independent review at 6987b00 confirmed the permission check and mission grant capture share the project approval lock.

### 29/F-50 [P1] closed - An earlier publication prevents a fresh initialization preview when knowledge is lost

**File:** engineering-workflows/mission/project-initialization.mjs:160
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** After an initialization PR has supplied the accepted answers, a later removal of those documents blocks mission admission. The saved answers satisfy the question filter, and the previous publication receipt returns the old PR before the service can calculate a new preview. A service fixture with the stored receipt and previously applied decision document returned runtime while the document existed, then returned the same PR with zero questions and no proposal after its removal.
**Suggested fix:** Distinguish retrying an existing publication from preparing a fresh proposal against a changed default branch. Exercise both interruption recovery and removal of previously merged knowledge. Require a fresh preview approval before publishing the replacement.
**Resolution:** For missing knowledge the service recomputes the proposal identity before reusing a publication receipt. The service regression covers lost local receipt recovery, removal of merged decisions, rejection of the old approval and publication with fresh approval. Independent review at 50b311f confirmed the interrupted retry, merged-document removal, stale approval rejection and replacement publication in the passing registration suite.

### 29/F-51 [P2] closed - Registered-builder inspection rejects an eligible fallback

**File:** engineering-workflows/mission/project-inspection.mjs:113
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** For a registered builder, execution confirmation requires offline discovery of each preferred model. If only an eligible fallback is present, initialization blocks before the authenticated smoke can select it. With gpt-6.2-sol preferred and only gpt-6.1-terra available, the shared plan resolver selected gpt-6.1-terra and the registered-builder inspection predicate returned no candidates.
**Suggested fix:** Use the shared candidate resolver for registered builders that run Pi and add the fallback-only catalog case to registration coverage.
**Resolution:** Registered-builder inspection uses the shared candidate resolver. Focused catalog tests pass for local and Docker Pi. Independent review at ff5267a confirmed both paths call candidatesFor with the discovered catalog.

### 29/F-52 [P2] closed - Initialization reports a closed unmerged PR as awaiting review

**File:** engineering-workflows/mission/initialization-publication.mjs:94
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** Publication recovery searches PRs in all states and accepts a matching head and base regardless of whether the operator closed the PR without merging. Subsequent inspection returns the same saved receipt with stage review. The operator must open the GitHub link to discover that review has stopped.
**Suggested fix:** Surface the closed outcome and the available operator action when reconciling that PR. Preserve the existing protection against duplicate publication.
**Resolution:** Recovery and saved-receipt inspection read the current PR state. Regression coverage verifies closed, reopened and merged outcomes and one branch and PR. Independent review at ff5267a traced both receipt recovery paths through publicationStatus and verified the corresponding fixture assertions.

### 29/F-53 [P1] closed - Registered-builder confirmation checks Pi in the control environment

**File:** engineering-workflows/mission/project-inspection.mjs:91
**Found:** 2026-12-13 by /audit independent current (quality, tests)
**Why it matters:** Registered-builder inspection runs the Pi version and model catalog commands in the control process. The authenticated smoke runs Pi through Docker in the configured reader. A reader with the approved models cannot reach that smoke when the control environment lacks Pi or lists a different catalog. The execution readiness guard in initialization-runtime.mjs rejects confirmation first. The operator guide explicitly chooses models in the reader.
**Suggested fix:** Route the registered builder's Pi version and discovery probes through its configured reader. Cover a working reader alongside a missing or ineligible control-host Pi, and a failing reader alongside a healthy control-host Pi.
**Resolution:** Registered-builder version and model discovery run Pi in the configured reader. Registration tests cover both host/reader disagreements. Repository Verify passed. Independent review at 9bf214a confirmed the registered version and catalog probes use the configured reader and both host/reader disagreement cases passed.

### 29/F-54 [P2] closed - Idle manual approval repeats full project preparation on each worker tick

**File:** engineering-workflows/mission/service.mjs:347
**Found:** 2026-12-13 by /audit independent current (performance)
**Why it matters:** The registered worker schedules a tick every five seconds. In manual approval it runs checkMissionPreparation before testing whether dispatch is possible. Even when there is no stored preparation blocker to clear, that call archives the pinned repository, probes Pi and queries GitHub for identity and delivery. An operator leaving an otherwise ready plan pending incurs repeated local work and remote requests for the duration of the wait.
**Suggested fix:** At manual approval, run this check when clearing an existing preparation blocker or processing a decision. Retain the readiness checks before mutation and at resumable work stages.
**Resolution:** Idle approval ticks skip preparation unless the current revision has a preparation blocker. Decision processing still checks readiness. The three approval regression cases and repository Verify passed. Independent review at b355a681 confirmed the idle branch precedes preparation and the registration and service suites passed.

### 29/F-55 [P1] closed - Project inspection discloses credential values in conflicting declarations

**File:** engineering-workflows/mission/project-knowledge.mjs:124
**Found:** 2026-12-13 by /audit independent current (security, tests)
**Why it matters:** Two project documents can declare different credentials under the same key in a recognized section. Inspection copies both raw values into the structured conflict options and its corrective action. A client with read permission can retrieve both via inspect_project, including from untracked documents. Mission preparation also includes the action in its persisted intake diagnostic for a conflict on the registered base. The credential check in project-initialization.mjs runs later and covers proposed files and operator answers only.
**Suggested fix:** Detect sensitive declaration keys and credential-shaped values before constructing public conflict options or actions. Retain safe paths and a change-sensitive decision identifier. Cover read-only inspection, initialization questions, and persisted preparation errors with synthetic markers and verify that none contain the markers.
**Resolution:** Sensitive alternatives are suppressed when knowledge conflicts are constructed. The registration suite covers read-only inspection, initialization questions, changed decision IDs and persisted intake errors. All 18 registration tests and repository Verify passed.

Independent review at ff6982b confirmed suppression for the covered password and endpoint cases. A generic HTTP header declaration carrying Basic authentication still takes the verbatim options branch at project-knowledge.mjs:125. Both read-only inspection and persisted preparation diagnostics consume those options. Omit raw alternatives from public conflicts and diagnostics, identify the affected documents, and keep the existing change-sensitive decision digest. Add a synthetic generic-header regression across the same surfaces.

Follow-up repair omits every raw alternative from conflict objects and action text. The generic-header regression passed across inspection, initialization, admission and persisted worker diagnostics. All 18 registration tests and repository Verify passed.

Independent review at dea436fc confirmed that inspection, initialization questions and stored preparation diagnostics receive paths and decision identifiers. The public conflict object has an empty options array and the action contains no alternative values.

### 29/F-56 [P1] closed - Generating a missing overview can publish authentication headers from local plans

**File:** engineering-workflows/mission/project-initialization.mjs:47
**Found:** 2026-12-13 by /audit independent current (security, tests)
**Why it matters:** Initialization reads the working copy of an authored project plan and copies its section bodies into a missing overview. An HTTP Authorization header in a deployment section therefore enters the proposed overview. The publication check at line 169 accepts Basic authentication headers because its credential patterns omit HTTP authorization. The service persists and returns the complete proposal and can publish those bytes to GitHub after approval. The source plan can contain edits that were never published to GitHub. The existing header regression exercises conflict reports and diagnostics, while the overview test exercises ordinary plan text.
**Suggested fix:** Before persisting or returning a proposal, reject authentication headers containing credentials in the complete proposed content and original diff text, with a diagnostic that omits the value. Cover generated overviews from authored plans with synthetic header fixtures.
**Resolution:** The publication guard rejects authorization headers in proposed and original content. Generated overview tests cover preview, approval, diagnostics and stored previews.

Independent review at d8853c63 confirmed both preview and approval reject Basic and proxy Bearer header fixtures before storing generated overview bytes. The diagnostic omits their values.

### 29/F-57 [P2] closed - Paused implementation jobs repeat full preparation during worker polling

**File:** engineering-workflows/mission/service.mjs:352
**Found:** 2026-12-13 by /audit independent current (performance)
**Why it matters:** An implementation job whose worker has exhausted its retries still enters checkMissionPreparation on every tick. The exhausted-failure check and retry-grant check occur after preparation. The worker repeatedly archives the repository, probes model availability and contacts GitHub while waiting for a human retry.
**Suggested fix:** Check the existing failure pause and retry grant before running preparation for implementation and repair work. Keep preparation immediately before a permitted dispatch and preserve recovery for preparation blockers.
**Resolution:** Worker polling checks pause and grant state before preparation, retaining recovery of current preparation blockers. Implementation and repair regression cases, both suites and Verify passed.

Independent review at d8853c63 confirmed paused implementation and repair ticks leave checkpoints unchanged. A retry grant triggers preparation before dispatch and the worker rechecks current preparation blockers.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** d8853c63dd1940fca8c6953e8d342380fc61cb72
**Base commit:** 507fef5558243bd920481edff6639cf31f298b94
**Base ref:** main
**Spec hash:** 8848a0c771deeed16c058b95e637c0ea7412af63f6c05e805fc110b031a7b087
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-13T11:47:08.815351+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-13T11:49:49.348408+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git diff --check main...HEAD`: pass
- `EW_VERIFY_BASE=$(git merge-base main HEAD) bash .github/scripts/engineering-verify`: pass
- `node --test engineering-workflows/mission/{project-registration,service}.test.mjs`: pass

## Evidence

- Reviewed all 26 changed files from 507fef55 through d8853c63 against the verified spec, coding standards and FR-02 and FR-03. The review covered the packaged templates, knowledge inspection, publication, runtime settings, admission, planning, worker retries, documentation and tests. The review and findings files were excluded.
- The recorded base, target and spec digest matched. Verify passed and all 45 focused tests passed with zero skips or placeholders.
- Header fixtures were rejected without copying their values into previews or errors. Paused worker checkpoints remained unchanged until a retry triggered readiness checks.

## Findings

- F-56 closed
- F-57 closed
- No new findings

## Remaining risk

- Live GitHub publication and authenticated provider behavior were assessed through code inspection and offline fixtures only. Credential detection depends on the recognized formats.
