# Feature: Reliable remote OpenHands execution and MCP status

**From build-plan:** feature 23
**Build attempt:** 1
**Branch:** feature/reliable-remote-openhands-execution-and-mcp-status
**Status:** verified

## Goal

Verify that an operator can approve a plan, disconnect, and reconnect to the same OpenHands mission through MCP to see its progress, evidence, and next decision. Account for every finding from F-27 through F-37 using the merged implementation, retained server evidence, and focused checks where the record has gaps.

## In scope

Reconcile the eleven findings with the existing OpenHands runs for issues #7 and #9. Exercise uncovered behavior through its normal entry point. Repair a demonstrated defect at the responsible component and verify the affected path again.

## Out of scope

New transports, approval modes, retry policies, timing statistics, bot integrations, and a new test harness.

## Build loop

Review the feature as a whole. Checkpoint commits are disabled. Preserve the evidence from each step for feature review. After approval and final gates, `/complete` creates the final feature commit.

## Build steps

1. [x] Map every finding to its expected behavior, existing evidence and any missing check in the Feature 23 acceptance section of [findings.md](findings.md). Start with jobs `1464359380-7-1` and `1464359380-9-16`. Distinguish retained server observations, focused negative tests, and fresh observations. **Done when** each of the eleven IDs points to a checkable record or names the exact observation still needed.
2. [x] Verify project preparation and role inputs (F-27–F-31). Check explicit pack installation, upgrade and reuse, selected harness and saved choices, acceptance of an investigation with a heading before its findings, rejection of missing findings or evidence, and bounded recovery with the rejected artifact preserved. Trace the saved brief, original proposal and matching approval receipt into implementation and repair, and the plan pair into review. Verify executable scratch in the restricted role environment and distinguish a scratch preflight failure from a candidate command returning 126. **Done when** the OpenHands preparation, approval-to-candidate and isolated verification records identify the relevant pin, revision or session, and focused checks demonstrate the rejection paths.
3. [x] Verify server ownership and the operator interface (F-32–F-33). Trace duplicate submission, approval, client disconnect, controller restart, reconnect, automatic progress through CI, and notification of a pending decision or merge readiness. Use project-scoped MCP status to read the same job while running and waiting. Check that a stale decision or a request for another project's job cannot advance it. **Done when** the evidence connects one job identity from submission through a delivered PR, shows its active role or wait reason, revision, evidence and applicable PR link, and demonstrates that reconnecting or reading status never dispatches a duplicate.
4. [x] Verify partial work and review routing (F-34–F-35). Trace issue #9's partial commit to the fresh Developer session, descendant candidate and independent review. Check clean branch, expected head and ancestry before continuation. Exercise decorated verdicts, a confirmed defect accompanied by missing evidence, an evidence-only blocker, and a malformed handoff. **Done when** only a complete candidate enters review, confirmed changes route to repair, an evidence blocker requests evidence, and invalid output consumes only the existing bounded retry allowance.
5. [x] Verify independent regression and delivery (F-36–F-37). Check command, excerpt, exit and execution-identity mismatches. Trace the retained rejected receipt, actionable diagnostic and fresh independent attempt. Check both literal output and genuinely silent success against trusted execution. Repair only demonstrated gaps and rerun the affected checks. **Done when** each finding has a supported disposition, failed or missing corroboration cannot pass, delivered status identifies the validated PR head and pending decision, and repository Verify passes. Record an unavailable observation as a blocker until evidence is obtained.

## Files / areas

- [Finding resolutions and retained server evidence](findings.md) hold the acceptance record.
- `engineering-workflows/builder/` owns preparation, role inputs, dispatch, handoff validation, and continuation. Start with `stage.mjs`, `mission-role.mjs`, `handoff.mjs`, and `drive.mjs` for a demonstrated gap.
- `engineering-workflows/mission/` owns project-scoped tools, status, transitions, and regression corroboration. Use the adjacent existing behavioral tests for the affected contract.

## Data / contracts

The authenticated client selects the registered project and reads or submits decisions. The server owns durable job identity, scheduling, retries, evidence and delivery. Reconcile persisted state after a transport timeout before retrying. Apply configured role deadlines separately. Manual decisions bind plan approval to the current revision and merge approval to the reviewed PR head. Preserve the configured autonomous mode. An explicit retry of an exhausted recoverable worker failure must match its recorded revision and failure identifier.

Keep role isolation intact, including executable scratch, restricted capabilities and separation from host credentials and Docker control. Record only the identifiers and observations needed to correlate a finding with its job, role session, pack or candidate SHA. A changed candidate requires fresh exact-head evidence.

## Testing

Reuse traceable OpenHands observations for the behavior they demonstrate. Supplement missing observations with focused OpenHands checks. Use the existing builder and mission tests for invalid handoffs, stale decisions, scratch failures and receipt mismatches. Distinguish local fixtures from live server results in the record. Run `bash .github/scripts/engineering-verify` from the repository root for the final whitespace and helper syntax gate.

## Notes for the AI

PR #11 contains the remote execution changes. PR #12 contains the partial-commit acceptance exercise. Read each finding's resolution and subsequent re-review together before deciding whether any repair is needed. A finding marked fixed or closed is a starting point for locating its evidence. Use the registered workflow interface for live checks and preserve the project's configured human decisions.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":6526,"specSha256":"defb974c00734741adb0345ce96e0b7da9ce222abbf5b37165c213a7dc499dc0","branch":"refs/heads/feature/reliable-remote-openhands-execution-and-mcp-status","head":"e1b19fc72933fdfbac42c58e1eddbd2682634944","baseRef":"refs/heads/main","baseCommit":"e1b19fc72933fdfbac42c58e1eddbd2682634944","sourceTree":"614d30255bcfcbacde246fa02ae3a31a33415c43","landing":"local-merge","absentOptional":[]} -->

## Findings

### 23/F-30 [P1] closed - Approved original plan is omitted from the Developer handoff

**File:** engineering-workflows/builder/mission-role.mjs:23-30
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, revision 27)
**Why it matters:** After human approval at revision 26, the Developer received the approved copy but not the original pending plan identified by its approval metadata. It stopped before editing because it could not verify the exact approved revision. The temporary launcher supplied both artifacts and the investigation brief; the next session explicitly confirmed approval.
**Suggested fix:** Supply the original plan, approved copy and investigation evidence in the normal Developer and repair handoffs. Add a real approval-to-candidate test that requires no operator intervention for these existing artifacts.
**Resolution:** Implementation and repair receive the original proposal, approval receipt and investigation brief. Review receives both versions and their relationship. The controller tests reject a different or ambiguous approved-plan reference. Audit on 7b5c5c6 traced the inputs through missionPacket and roleInputs into the role prompt. The current-revision approval and changed-head review test passed. The retained issue #7 run reached candidate bb40b796 after approval at revision 5.

### 23/F-31 [P1] closed - Restricted role environment prevents executable test fixtures from running

**File:** engineering-workflows/builder/drive.mjs:36-38; engineering-workflows/builder/drive.test.mjs; engineering-workflows/builder/delivery.test.mjs
**Found:** 2026-12-02 during the first self-hosted OpenHands mission (GitHub issue #4, revision 27)
**Why it matters:** The Developer reproduced 34 passing and eight failing baseline tests, then stopped with no candidate. The actual isolated role container mounts /tmp with noexec; a harmless executable fixture was refused with exit 126. Tests use executable GitHub and Docker stubs there. The identical 42-test baseline passed on the actual OpenHands writer. The system did not distinguish the runner constraint from a product defect or arrange a compatible verification environment.
**Suggested fix:** Provide a disposable verification environment compatible with the project's actual regression recipe, without exposing host credentials or Docker control to developer code. Classify infrastructure constraints separately from product failures and exercise a fixture that needs executable temporary files.
**Resolution:** The disposable workspace uses executable scratch. The isolated Node suite passed on OpenHands, including executable test fixtures. The role container retains its read-only root, restricted capabilities and checkout-only bind mount. Before dispatch, the builder now executes a harmless temporary script in the role container. Failure is recorded as verification environment unavailable, not a candidate check result. The same probe returned 0 in executable /tmp and 126 (Permission denied) in the repair workspace's noexec /dev/shm. The focused test verifies the durable failure reason and confirms that a later command failure with exit 126 is not classified as an environment restriction. Audit on 7b5c5c6 confirmed the restricted workspace flags and the pre-dispatch probe. The scratch preflight test passed both failure classifications. The retained deployment evidence for pack 03ecf707 records successful remote fixture execution and the passing 67-test suite.
