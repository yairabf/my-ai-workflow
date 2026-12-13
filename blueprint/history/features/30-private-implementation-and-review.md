# Feature: Private implementation and review

**From build-plan:** feature 30
**Build attempt:** 1
**Branch:** feature/private-implementation-and-review
**Status:** verified

## Goal

After a human approves an exact plan, the registered Windows builder can take one direct Docker Pi mission through private implementation, verified recovery and independent review while the client is disconnected. Reconnecting shows the same mission, evidence and next action. Stop at the reviewed delivery handoff or a precise blocker.

## In scope

- Extend supervised dispatch for an authorized implementation-capable registration. Preserve planning-only registrations, the Feature 27 acceptance records and the authoritative checkout.
- Grant temporary source writes to the active implementer or repairer only. Use a dedicated branch and private Git store per mission. A linked worktree is acceptable only with evidence of equivalent isolation including Git metadata. Use the private store for this build.
- Require a clean verified candidate, actual local verification results and a recoverable checkpoint for every revision. Preserve incomplete work separately.
- Run fresh read-only review, evidence collection when blocked and bounded pre-publication repair. Include live Windows acceptance with approved Pi authentication.

## Out of scope

GitHub publication, pushes, PRs, CI, formal regression, merge, concurrent missions, general worker recovery orchestration and post-publication repair stay in later features. No changes to production registrations, pilot history, authentication setup or the installed supervisor from candidate code.

## Build loop

Review the whole feature after implementation. Check each step locally with checkpoint commits disabled. Use the configured Check and Audit gates before Complete creates the final feature commit. Keep Windows test builds separate from the live installation and record their exact source and artifact digests.

## Build steps

- [x] 1. Bind dispatch to approval. Extend the registered service's supervised stage selection using the current scoped decision, plan artifacts and trusted runtime settings. Keep existing planning-only paths closed to implementation. Revalidate the approval and owner before granting writes and accepting results. Return an actionable status for missing or invalid authority.
  - **Done when** service tests show an approved disconnected mission becomes eligible once, and absent, stale, replaced, altered or cross-mission approvals grant no writes. Existing planning-only and failed-readiness tests still pass.
- [x] 2. Provision a private workspace from the verified base. Check repository identity and the pinned commit. Give a fresh Pi session only verified instructions, handoffs and the restricted tool interface. Verify effective paths, process identity, mount modes, scoped Git trust, network restrictions and actual access. End the writer and verify revocation on success, failure and cancellation before inspecting the result for review. Block on uncertain teardown.
  - **Done when** workspace tests show the active writer can edit and commit only in its own workspace. Attempts through links, traversal, Git metadata, shell hooks and host file previews cannot reach protected data or write elsewhere. A stale writer cannot change the result. Failed revocation prevents review.
- [x] 3. Validate and checkpoint the result. Compare the handoff with actual Git state. Capture verification commands and outcomes against the exact commit in a clean environment with disposable scratch. Save and restore a verified Git bundle or equivalent snapshot outside the role. Persist evidence before advancing. Retain partial work and explain the next action on failure.
  - **Done when** candidate tests restore the exact clean SHA and ancestry after container disposal. Missing, dirty, unrelated, mismatched or corrupt results, failed required checks and interrupted saves cannot enter review. Replaying a completed handoff cannot duplicate a candidate or erase partial work.
- [x] 4. Dispatch independent review after revocation. Mount the verified candidate read-only and provide the factual inputs below. Validate the review through existing transitions. For changes requested, dispatch a fresh repair on the same private branch and workspace, repeat steps 2 and 3 and review the new SHA in a new session. Stop direct dispatch at delivery.
  - **Done when** controller and service tests prove read-only inspection, reject stale verdicts and demonstrate Pass, Blocked with missing evidence, successful repair and a human pause after two unsuccessful repairs. Reconnect returns the correct evidence and no publication runs.
- [x] 5. Document and execute the Windows acceptance procedure below. Preserve redacted evidence outside the pack and verify cleanup.
  - **Done when** the live test demonstrates approved Pi implementation, a restorable verified commit, revoked writer and independent read-only verdict on that SHA. Before and after checks prove the authoritative checkout and Feature 27 evidence are unchanged. Record any missing live proof as pending and keep acceptance open.

- [x] 6. Repair F-43, F-44 and F-45. Reject failed Git status reads, deliver oversized diffs in ordered pages and report safe operation-specific failures.
  - **Done when** a corrupt index blocks export and preserves edits, a missing review page blocks a verdict, failed checks retain their command digest and exit, teardown errors identify the volume, and a private repair receives fresh verification and review.

- [x] 7. Repair F-46 by reporting provider removal failures separately from workspace teardown.
  - **Done when** a simulated provider removal failure identifies the provider, gives cleanup guidance, omits raw diagnostics and records workspace revocation in the private role test.

- [x] 8. Repair F-47 by showing the human decision required when private repair pauses.
  - **Done when** a private mission with automatic diagnosis enabled names the exhausted budget and `continue_repair` after two unsuccessful repairs, with no dispatched role.

## Files / areas

Under [engineering-workflows](../../engineering-workflows/):

- Mission dispatch and access in `mission/service.mjs`, `mission/pi-planning.mjs`, `mission/pi-runtime.mjs`, `mission/client-access.mjs` and `mission/status.mjs`.
- Reuse `mission/store.mjs`, `mission/controller.mjs` and `mission/transitions.mjs` for revision checks, artifacts, candidate validation and repair accounting.
- Reuse applicable role inputs, session controls and verification in `builder/mission-role.mjs`, `builder/role-session.mjs`, `builder/pi-session.mjs`, `builder/workspace-tool.mjs` and `builder/verification.mjs`. Keep direct Docker workspace and checkpoint helpers beside the mission service.
- Extend `mission/service.test.mjs`, `mission/mission-controller.test.mjs` and direct Docker tests under `mission/`. Document operator checks in [mission/README.md](../../engineering-workflows/mission/README.md).

## Data / contracts

- The client supplies an existing mission and scoped decision. The supervisor resolves trusted project, repository, mission, actor authority, runtime pins, settings and base. Validate the expected pending workflow revision at approval. Persist that approval identity separately from the advancing workflow revision. Match the latest plan.file to the approved artifact's Approved revision and verify both immutable artifacts using the store's SHA-256 hex digest over their exact saved bytes. Bind the approved digest and original plan identity to every attempt. A replacement requires new approval.
- Use the existing file-backed store and revision-checked atomic updates. Retain project and mission IDs, prior stage and revision, role, attempt, owner, session, times, workspace, base SHA, dedicated branch, plan identity, settings revisions, candidate when present, outstanding work, failure and next action. Reuse durable operation identity for replay. Reject stale ownership or mismatched output. Preserve earlier evidence and failures.
- Keep trusted settings, registration, receipts, Docker socket, provider credentials and GitHub credentials outside role tools. Only the approved Pi process may use provider authentication. Restrict extensions and tool environment. Treat workspace contents as untrusted. Keep secrets out of handoffs, logs, status and recovery artifacts. Use verified teardown or record a cleanup blocker.
- Validate repository, absolute dedicated workspace, branch, actual full Git HEAD, clean tree, ancestry from the recorded base and correspondence to the reviewed changes. Record producer, time, subject SHA, digest and actual verification results. Check the snapshot's integrity and restore into a clean directory before reuse. Retain each accepted snapshot independently of containers. Never reset away partial edits or accept a session exit as verification.
- Give the reviewer the mission and criteria, approved plan, relevant investigation evidence, base-to-candidate diff, actual candidate files and tests, verification evidence and applicable prior findings. Exclude developer conversation and self-assessment. Require inspection evidence tied to the current SHA. Reject malformed, missing or stale reviews without advancing.
- Pass enters delivery and stops. Blocked identifies missing evidence and uses the existing bounded evidence path, with fresh review of the same verified SHA. Changes requested identifies the criterion or file and required change. Link repairs to the requesting review and previous SHA. Require a new commit and fresh test evidence. Count only completed unsuccessful repairs under the existing shared policy. At two, enter repair-paused for human input. Never reset the count on reconnect.
- Preserve existing scoped MCP status and artifact readers. Expose the latest durable stage, safe failure reason and next action. Expired authentication requires owner renewal and revalidation. Never bypass a missing prerequisite.

## Testing

Run focused tests from the repository root with `node --test engineering-workflows/mission/service.test.mjs engineering-workflows/mission/mission-controller.test.mjs engineering-workflows/mission/direct-docker-planning.test.mjs` and include the new candidate and workspace cases. Use real disposable Git repositories and exercise actual Docker access for isolation claims. Run `bash .github/scripts/engineering-verify` for the final repository gate.

### Live Windows acceptance

1. Use a separate pinned test installation, registration, state root, workspace and process on Windows Docker Desktop with Linux containers. Record the authoritative checkout identity, HEAD, refs, status and existing changed-file digests, plus Feature 27 evidence paths and digests. Keep these sources read-only. Verify approved Pi authentication and role readiness without exposing credentials.
2. Use an authorized existing benign pilot documentation issue in a new test mission through the registered workflow. Retrieve and approve its exact pending plan revision and digest through the human gate. Disconnect the client. Let the supervisor run the roles without manual stage changes.
3. Reconnect to the same mission. Check distinct session identities, scoped writer access, actual documentation diff, verification output, checkpoint restore in a clean directory, observed writer teardown before review, denied reviewer writes and independent inspection of the exact SHA. Require a passing reviewed handoff for the successful run. Exercise bounded repair separately in controlled tests.
4. Verify no publication or delivery effects. Compare protected checkout and Feature 27 records to the baseline. Retain redacted receipts and snapshot, clean up only disposable test resources and report any discrepancy. Missing authorization, unavailable Windows access or skipped Docker execution leaves live acceptance pending.

## Notes for the AI

Follow the [runner requirements](../../docs/ai_workflow_autonomous_runner_prd.md) for W4 and W5. Preserve existing legacy and planning-only behavior. Confirm the implementation-capable registration path and verify its separation from planning-only dispatch before enabling writes. Reuse existing helpers and Node.js, Git and Docker primitives. Baseline repository verification passed during planning. Focused implementation checks passed with 60 local passes and four opt-in skips. The three private workspace tests passed on Windows Docker with a disposable Git repository and scripted roles, including restore, revocation, replay and read-only review. Live Windows acceptance passed on 2026-12-13 in the disposable pilot registration for issue 6. The approved revision 4 plan produced one README-only candidate. The disconnected supervisor reached revision 7 after a fresh independent Pass on the restored SHA. Both the reviewer and a separate clean restore observed 11 passing tests and zero failures. Two role handoff failures required runner fixes and scoped retries, with no requested candidate repairs. All five protected baseline measurements matched. The pilot stopped before publication. The separate Blueprint review of the runner requires its own checkpoint.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":13241,"specSha256":"6f02141ce305e488f4cdf68d2522590d947831f22d7a462a1248eb2f8d6cb2e2","branch":"refs/heads/feature/private-implementation-and-review","head":"01f70455d40342db7472df47fb08b6d9d90ff319","baseRef":"refs/heads/main","baseCommit":"b1db355e10112a37c8900189c0564273edab248c","sourceTree":"90fe4ec3acb43a3b28d11b9da5fa64d95cb6c9b0","landing":"local-merge","absentOptional":[]} -->

## Findings

### 30/F-43 [P1] closed - A failed Git status check can discard incomplete work

**File:** engineering-workflows/mission/private-workspace.mjs:68
**Found:** 2026-12-13 by /audit (scope: current, lenses: quality, security, tests)
**Why it matters:** The export guard checks only the length of Git's stdout. With a damaged index simulated by GIT_INDEX_FILE=/dev/null, Git returned 128 and the guard returned 0. HEAD, branch, commit ancestry and packing can still succeed without the index. After verifying the committed tree the runner removes the volume, losing uncommitted edits it never successfully checked.
**Suggested fix:** Require Git status to succeed before checking its output. Test an unreadable index and verify that no result is published and partial work survives.
**Resolution:** Export requires successful Git status and empty output. The Windows damaged-index test observed rejection and retained partial edits. Confirmed at cda6860 that a nonzero status exits before packing. The Windows recheck retained the partial README after export failed.

### 30/F-44 [P1] closed - Complete reviews stall when the diff exceeds the tool output limit

**File:** engineering-workflows/mission/private-role.mjs:33-36 and engineering-workflows/builder/role-session.mjs:39-46
**Found:** 2026-12-13 by /audit (scope: current, lenses: quality, performance, tests)
**Why it matters:** Review requires a single observation containing the entire diff. The session retains only the final 24,000 characters. A local probe of inspectedDiff accepted a full long diff and rejected the same successful command's truncated observation. Even a complete review using multiple pages fails this check.
**Suggested fix:** Provide bounded, ordered inspection of the complete diff and verify the pages against the current SHA. Test a diff longer than 24,000 characters and a missing page.
**Resolution:** The reviewer can request ordered pages from the frozen candidate diff. The regression checks a skipped page, rejected truncation and exact reconstruction. Rechecked the tool routing and passed the local three-page test at cda6860. An omitted middle page blocked verification.

### 30/F-45 [P1] closed - Failed private attempts lose their cause and verification evidence

**File:** engineering-workflows/mission/private-role.mjs:84-89,162-165
**Found:** 2026-12-13 by /audit (scope: current, lenses: quality, tests)
**Why it matters:** A nonzero check throws before recording its result. The catch discards the error and saves only attempt metadata and a timestamp. Status gives the same advice for a failed check, missing provider access, invalid review and failed teardown. The operator cannot identify the failed operation, recover the check outcome or tell whether cleanup needs attention.
**Suggested fix:** Record a safe operation and reason, the failed check identifier and exit outcome when applicable, and verified cleanup status. Give specific recovery guidance without exposing raw exceptions. Exercise failed checks, failed teardown and invalid handoffs through the service.
**Resolution:** Failure receipts now distinguish operations, record verification command digests and exit outcomes, and identify teardown failures. Windows tests cover cancellation, invalid JSON, failed verification and teardown. Confirmed at cda6860 that the failed command and workspace revocation paths retain safe evidence and stop dispatch. Windows recheck passed the exit 9, invalid handoff, cancellation and volume cleanup assertions.

### 30/F-46 [P2] closed - Provider removal errors look like session failures

**File:** engineering-workflows/mission/private-role.mjs:54
**Found:** 2026-12-13 by /audit (scope: current, lenses: quality, tests)
**Why it matters:** If removing the Pi provider container fails, the role stops safely. Its receipt still names the session operation and directs the operator to the workspace. The operator needs to check the separate provider container as well.
**Suggested fix:** Identify failed provider removal with its safe container name and cleanup guidance. Exercise that branch separately from failed workspace revocation.
**Resolution:** Provider removal records the affected container and cleanup action. The regression confirms that workspace revocation still runs and raw errors stay private. Rechecked at bc3f0b0. The injected provider failure identified the provider, omitted its raw diagnostic and recorded workspace revocation in both local and Windows tests.

### 30/F-47 [P3] closed - Private repair pause retains the generic investigation prompt

**File:** engineering-workflows/mission/service.mjs:249-251 and engineering-workflows/mission/status.mjs:129-130
**Found:** 2026-12-13 by /audit (scope: current, lenses: quality, tests)
**Why it matters:** A new manual-gate mission can have automaticRepairDiagnosis enabled. After two failed repairs, nextAction asks for investigation in a fresh session. The private service stops dispatch and exposes the correct continue_repair decision, but the blocker text omits the human decision and exhausted budget.
**Suggested fix:** Set the private paused next action from the existing pause diagnosis and name the human continuation decision. Assert the message with automaticRepairDiagnosis enabled.
**Resolution:** Private status names the pause reason and human continuation decision. Reproduced the misleading prompt before the fix and passed the private and legacy budget tests after it. Rechecked at 01f70455. Private status now names the exhausted budget and continue_repair, reports no active role and rejects stale decisions. Both private and legacy controller cases passed.

## Independent review

**Status:** passed
**Target commit:** 01f70455d40342db7472df47fb08b6d9d90ff319
**Base commit:** b1db355e10112a37c8900189c0564273edab248c
**Base ref:** refs/heads/main
**Spec hash:** 6f02141ce305e488f4cdf68d2522590d947831f22d7a462a1248eb2f8d6cb2e2
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-13T15:36:08Z
**Workflow:** regular
**Check required:** yes
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-13T15:38:57Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** passed

## Commands

- `EW_VERIFY_BASE=b1db355 bash .github/scripts/engineering-verify` passed including offline acceptance.
- `node --test engineering-workflows/mission/{service,mission-controller,direct-docker-planning,private-workspace}.test.mjs` passed 65 with four opt-in skips.
- `git diff --check main...HEAD` and `cmp /private/tmp/ew30-live/baseline /private/tmp/ew30-live/after` passed.

## Evidence

- Reviewed the complete 19-file delta against project standards, including spec, operator procedure, package version, service, mission modules, role session and tests. Followed approval, status, role input and transition contracts. Excluded review records and generated dependencies.
- Controller and service cases verified scoped human approval, changed artifacts, readiness failures, planning restrictions, blocked evidence, stale reviews and both repair budgets. Private status showed the exhausted budget, human action and no running role before scoped continuation.
- In /private/tmp/ew30-live, windows-01f7045.log showed seven passes, zero skips. Cases covered writer revocation, denied writes, corrupt index retention, failed checks, provider cleanup, restore, replay, ordered diff pages and a fresh review after repair.
- Pilot receipts, plan, approval and verdict hashes matched. The writer ended before the separate read-only review in mounts.jsonl. Verified restored 45c98fe8 ancestry and README-only diff. review.md recorded Pass and restore.log recorded 11 passes. All five protected measurements matched.

## Findings

- F-47 closed. F-43 through F-46 remain closed. No new findings.

## Remaining risk

- The authenticated pilot preceded the final repairs. Reviewed retained evidence without repeating external actions. Windows covered both private cases skipped locally. Two opt-in planning fixtures remained unrun locally. No focused or placeholder tests found in the delta.

## Try it now

In the retained pilot evidence directory, run `git bundle list-heads pilot-6.bundle HEAD`.

Expect `45c98fe8a98a40841d476a216646c27926a0bd52 HEAD`. This confirms the bundle points to the independently reviewed README commit.
