# Feature: Concurrent missions

**From build-plan:** feature 33
**Build attempt:** 1
**Branch:** feature/concurrent-missions
**Status:** verified

## Goal

Run two independent tickets from the same verified repository base concurrently on the registered Windows Docker builder. An operator can disconnect, reconnect and act on either mission without affecting its sibling. Accept excess work in durable FIFO order and keep repository-wide authority effective across all missions.

## In scope

- Registered direct Docker private runner, from issue admission through completion. Preserve existing client, historical record and single-mission behavior.
- Configurable execution capacity, fair resumption, normal service restarts, mission-specific ownership, status and evidence.
- Private Git stores, overlapping edits, shared approval revocation and serialized merges with fresh evidence. Demonstrate AT-10 on Windows Docker.

## Out of scope

Linked worktrees, a general scheduler or fleet service, automatic recovery of interrupted workers or uncertain effects (34), automatic CI repair (35), conflict resolution, automatic branch updates, and the full release exercise (36). Preserve existing explicit retries and reconciliation safeguards. No new approval grants or live publication authority.

## Build loop

Review the whole feature after implementation. Check each step locally and keep the checkout working. Checkpoint commits are disabled. Run the final verification and review gates before /complete creates the feature commit.

## Build steps

- [x] 1. Make admission and revision selection mission-specific. Trace all current/latest lookups, start reservations, job mappings, controller writes and historical reads. Reuse durable identity and existing revision files. Serialize short shared allocations and recheck the selected mission under lock. Keep concurrent dispatch disabled until ownership is enforced.
  **Done when** focused store, controller and intake tests interleave two tickets, replay duplicate requests, race same-ticket starts, reject stale writes and read pre-feature records without migration or identity changes.

- [x] 2. Add durable scheduling and status selection. Validate the registered capacity, persist queue order before acknowledging intake, and derive status from trusted records. Update MCP schemas, permission checks and decision, retry and evidence routing together. Exercise scheduling independently before enabling parallel execution.
  **Done when** deterministic service and MCP tests cover capacity one, default two and a higher configured limit, invalid configuration, FIFO ties, repeated arrivals and resumptions, normal restart, every list field, ambiguous mutations, denied access and unchanged single-mission responses.

- [x] 3. Isolate execution and enable concurrency. Replace the blocking direct-runner tick with short atomic claims and independently running workers. Check supervisor, manual tick and role entry points for bypasses. Scope checkpoints, failure paths, handoffs, Docker resources and write access to the selected mission and attempt. Preserve shared approval checks. Keep merge effects serialized throughout rollout, landing the merge guard before enabling concurrent merge calls.
  **Done when** a barrier-based service test holds two distinct workers inside execution simultaneously, a third waits, competing ticks cannot double-claim, and a blocked or failed worker leaves its sibling able to advance. Prove wait, resume, revocation, stale-owner rejection, and separate candidate contents after both workers edit the same file. Check cleanup leaves sibling resources intact.

- [x] 4. Exercise the repository merge guard end to end. Refresh live evidence inside the guard, enforce current authority and preserve the existing merge journal and post-merge checks. Enable concurrent missions through delivery only after these checks pass.
  **Done when** two ready PRs contend for one repository. Instrumented GitHub fixtures prove only one merge effect at a time, the second reads the updated destination, intervening edits survive, and conflict, stale approval, moved head, revoked grant or unavailable evidence causes no unsafe merge. Verify unrelated work progresses during the wait.

- [x] 5. Document configuration, queue behavior, status selection and the Windows acceptance procedure. Run the offline suite and the real overlap exercise below. Keep sanitized evidence tied to the tested revision.
  **Done when** Verify passes and Windows Docker evidence proves actual overlap, isolation, independent progress and durable queue order. Report any missing integration evidence as pending and keep acceptance open.

- [x] 6. Repair independent-review findings F-53 and F-54. Record newly eligible admissions and decisions in the shared durable queue before acknowledging them. Fail closed on an unreadable per-mission checkpoint without blocking unrelated scheduling or surrendering a live claim.
  **Done when** focused tests show that an earlier authorized retry stays ahead of a later admission after restart, and that one malformed checkpoint leaves its own mission blocked while a healthy sibling dispatches.

- [x] 7. Preserve the FIFO position of a retry accepted before the prior claim is released (F-53). Record one durable successor position when the exact retry is acknowledged, even if the finished attempt still owns the mission claim. Keep that claim charged against capacity until its owner releases it. On release, make the successor eligible at its saved position. Replaying the same retry must preserve that position, and a delayed release from the old owner must leave any newer claim intact.
  **Done when** a capacity-one registered-service test retains the failed attempt's claim, acknowledges its retry, accepts a later ticket, reopens the store, and releases the old claim. The retry runs first and only once. Check that capacity stays occupied before release and that replay and stale release cannot create or remove a turn incorrectly.

- [x] 8. Validate private job checkpoints before applying scheduling and retry decisions (F-55). Check the structure and types of fields used to establish revision, ownership, retry authority and timing. Preserve valid historical records and distinguish a missing checkpoint for a new job from a damaged saved record. Report a mission-specific blocker for invalid fields, preserve any existing claim and checkpoint bytes, and allow eligible siblings to continue. Preserve the malformed-JSON isolation verified in F-54.
  **Done when** registered-service tests cover valid JSON with an invalid revision, owner, or retry field. Status identifies the affected mission. Neither normal dispatch nor retry starts it, its checkpoint and any claim remain intact, and a healthy sibling dispatches. Valid checkpoints and exact retries still work. Run the focused concurrent-missions tests and repository Verify, then obtain fresh independent review of both findings.

- [x] 9. Retain unresolved worker claims when checkpoint ownership is lost (F-56). Record when the claim starts and bind running and finished checkpoints to its owner and revision. Release a started claim only after its matching completion is saved. A missing checkpoint before first dispatch is normal. A missing or conflicting checkpoint after start blocks that mission and keeps its slot reserved.
  **Done when** registered-service regressions remove a running checkpoint or replace its owner or revision. Status reports a mission-specific blocker, completion cannot release the damaged claim, and a healthy sibling still uses its free slot. Normal and failed attempts with matching completion evidence release capacity, including when a failure has an authorized retry.

- [x] 10. Keep private stages that require operator action out of the dispatch queue (F-57). Use one adapter-specific stage check for queue admission, worker dispatch, and status. Keep paused repairs and changed delivery heads visible with their existing next actions. Preserve existing ownership reservations and the legacy runner's automatic stages.
  **Done when** at capacity one, a paused repair or changed delivery head has no queue position, and the first tick processes a later eligible intake. Repeated ticks must skip the paused records. A private review that needs supplemental evidence remains eligible.

- [x] 11. Save the FIFO position of an approved continuation while the prior revision still owns a claim (F-58). Keep completion and any recorded delay on the revision the worker produced. Preserve the earlier claim's capacity and the exact-retry safeguards.
  **Done when** at capacity one, a plan approved while its planning claim is held runs exactly once ahead of a later intake after the store reopens and the planning claim releases.

- [x] 12. Count only scheduler-eligible turns in the active mission queue (F-59). Keep worker claims and mission blockers visible in status.
  **Done when** a checkpoint damaged after enqueue leaves its mission visible without a queue position. The sibling moves to position one and the next tick runs it.

- [x] 13. Keep MCP project status subscriptions current as missions arrive and advance (F-60). Share status selection between direct reads and subscription polling, and compare overview rows to detect changes. Preserve project authorization and detailed single-mission status.
  **Done when** a registered MCP subscriber receives an update when a second mission arrives and another update when queue positions change. A resource read returns the current overview, and an explicitly selected mission still returns its detailed record.

## Files / areas

Paths below are relative to engineering-workflows/.

- mission/store.mjs, mission/controller.mjs, mission/start-issue.mjs, mission/lifecycle.mjs and mission/transitions.mjs for admission, identity and durable state.
- mission-service.mjs and mission/service.mjs for configuration, serve, tick, checkpoints and dispatch. Inspect builder/stage.mjs for shared run-lock reachability. Preserve legacy runner behavior.
- mission-mcp.mjs, mission/client-access.mjs, mission/tools.mjs and mission/status.mjs for authorized selection and responses.
- mission/pi-planning.mjs, mission/private-stage.mjs, mission/private-role.mjs and mission/private-workspace.mjs for sessions and isolated storage.
- mission/approval-settings.mjs, mission/merge-decision.mjs, mission/private-delivery.mjs, mission/private-regression.mjs and mission/private-completion.mjs for shared authority, evidence and GitHub effects.
- Adjacent Node tests, mission/fixtures/ and mission/README.md for executable examples and acceptance.

## Data / contracts

### Identity and admission

The trusted service resolves the registered numeric project, verified repository and caller capabilities. Preserve the current durable mission ID, request fingerprint, issue/job mapping and started revision across reconnects. Never use a display title, queue index, client path or globally latest record as identity. Keep one active mission per repository ticket, including queued and blocked work. Same request and payload return the original mapping. Reject conflicting replay and prevent duplicate issue creation. A distinct ticket can enter while another runs.

Keep immutable revision and digest-verified artifact formats readable. Allocate unique revisions under short store coordination. Compare expected revision to the latest revision of the selected mission, even when another mission has newer records. Resolve artifacts, failure IDs, retries, decisions and completion through that mission. Do not let historical attempts become active again. Fail closed on missing, inconsistent or unreadable ownership records and identify the affected mission without exposing private data.

### Queue and ownership

Use optional trusted registration JSON field `maxConcurrentExecutions`, a positive safe integer defaulting to 2 when absent. Reject invalid values at configuration load. Apply one limit across all workers serving the same registered project, including simultaneous ticks. Do not expose a per-request override. Lowering capacity does not terminate existing work. Wait for room before claiming more.

Use the existing file-backed state and atomic publication pattern. Persist each runnable turn with mission identity, expected revision, a unique monotonically increasing positive safe integer FIFO sequence, state and UTC update time. Persist the claim with its unique attempt owner before launching. Serialize enqueue, eligibility, capacity accounting and claim transitions briefly, with one current turn per mission. Derive order from durable sequence, never clock ties or directory enumeration. An acknowledged request must be discoverable on restart even if its first stage has not run. Reuse durable admissions to reconcile pending enqueue idempotently. Preserve queue order and identities across graceful stop, drain and restart.

Claim oldest eligible first. Skip ineligible work without head-of-line blocking. End a turn after one bounded stage or check. Release capacity on completion, failure, approval, CI, human or other external wait. A newly eligible continuation, authorized retry or resumed mission joins the tail once and obeys the same limit. Schedule due checks fairly alongside new admissions. Repeated arrivals cannot pass an already eligible turn. Terminal missions leave the queue. Never silently discard queued work on a launch error. Record the affected blocker and next action using existing failure rules.

Allow one live owner per mission attempt. Validate mission, revision and owner at commit and before external effects, including planning, late callbacks, failure writes and delivery. Release only the matching claim after execution ends. Never infer abandoned ownership from age alone. Leave uncertain ownership blocked for existing operator handling. Hold shared locks only for the relevant registry, Git administration, conflicting ref or authority operation. Never hold the scheduler lock across role execution, network waits or CI.

### Operator responses

Preserve the existing detailed result for an explicitly selected mission and existing unambiguous single-mission and empty behavior. For ambiguous status return an authorized active-mission list. Each entry includes mission ID, issue, title, stage, status, blocker, next action, queue position and last update. Use existing wire names and types where present. Use a one-based position among queued eligible turns and null outside the queue, null for absent blockers, and a persisted UTC ISO 8601 timestamp for last update. Source titles from trusted intake records, render issue text as plain data and tolerate unavailable legacy titles. Distinguish queued, running, waiting and blocked work from workflow stage. Retain access to terminal outcomes by identity.

Require explicit mission identity for ambiguous mission mutations. Preserve existing unambiguous selectors and reject missing, contradictory, stale or unauthorized targets before changing state. Return actionable selection guidance only within caller scope. Keep existing revision, failure, plan and candidate checks. Do not leak another project's missions, secrets, raw worker errors or handoffs.

### Workspace and merge safety

Provision a self-contained private Git store from the verified base per mission. Record private mode and isolation reason. Separate branch, working files, session, scratch, tests, locks, checkpoints, evidence and disposable resources. Keep canonical checkout read-only, trusted state, credentials and Docker socket outside role tools. Validate mount paths and permissions, restrict writes to the current implementation or repair owner and revoke before independent review. Preserve clean handoffs and exact candidate binding.

Keep approval settings and revocation shared by repository. Recheck effective authority under existing approval coordination before protected effects. Serialize merge operations by verified repository across workers. After acquiring the guard, reload mission ownership, destination branch and tip, PR identity, live head, candidate review, required checks, regression evidence, policy and applicable approval. Re-evaluate integration against the current destination. Reject stale or unverifiable evidence, conflicts and superseded decisions with a specific next action. Require fresh applicable evidence and authority before proceeding. Never transfer approval to another candidate or overwrite intervening changes.

Retain the expected-head GitHub merge request, durable intent, outcome reconciliation and actual merged-parent/tree verification. Do not force-update refs or blindly repeat uncertain operations. A local lock cannot exclude external writers. Recheck live state before submission and reconcile the actual result before declaring success. Release shared coordination promptly and keep post-merge testing mission-specific.

## Testing

- Baseline `bash .github/scripts/engineering-verify` passed before drafting. Repeat from repository root after implementation. Exercise changed helpers through normal entry points and check changed Markdown paths and commands.
- Run focused Node tests with `node --test` and the affected test files, including mission service, controller, MCP, approval settings, private workspace and completion fixtures. Use controlled clocks and synchronization barriers for fairness and race tests. Exercise competing processes against the same persistent state. Keep ordinary offline checks runnable without Docker.
- On a disposable registered Windows Docker project, submit SF-002 and SF-003 from the same base through the registered client. Use distinct edits to overlapping files. Capture mission and session IDs, container IDs, verified base, branches, mount/access evidence, candidate contents and trusted start/end times. Demonstrate both executing at once with a shared observation while both are live and intersecting execution intervals. Sequential completions or overlapping queue lifetimes fail this check.
- Queue additional work at capacity, disconnect, reconnect and verify list and selection. Hold one mission for approval while another progresses. Demonstrate blocked or failed work cannot stall an eligible sibling. Verify FIFO across a normal service restart with queued work and confirm resumption respects capacity. Use disposable fixtures for conflicting merges and revoked authority. No live merge is authorized by this spec.

## Notes for the AI

Follow blueprint/build-plan.md item 33, the confirmed operator decisions and docs/ai_workflow_autonomous_runner_prd.md FR-07 and AT-10. The confirmed private-only scope defers linked mode. Use Node.js 22+, existing file-backed helpers and Docker tooling. Keep the change confined to registered mission concurrency. No new scheduling service, dependency or dashboard. The Windows run is required evidence and has not been performed during planning.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":19025,"specSha256":"f6fc80480cc283884084c7f12dd3bfc7f9289f084df5a15de0faeaad0b1438dc","branch":"refs/heads/feature/concurrent-missions","head":"59759777e8f8688093da8c148a285896b37c0799","baseRef":"refs/heads/main","baseCommit":"72dc6702e23e7f1869d8ed4c6f323576a3120b27","sourceTree":"3b8a510fa21423821ecc0fa25f338fa37ded9800","landing":"local-merge","absentOptional":[]} -->

## Findings

### 33/F-53 [P1] closed - Later admissions overtake eligible retries

**File:** engineering-workflows/mission/execution-queue.mjs:41, engineering-workflows/mission/service.mjs:405,549
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A worker can publish its failure checkpoint before releasing its claim. During that interval, the client acknowledges an exact retry, but queue reconciliation skips the retry because the old claim still occupies the mission key. A later admission receives a durable sequence and dispatches first after the old claim releases. A capacity-one registered-client fixture reproduced `intake 2` before `worker 1` after reopening the store and releasing the finished worker's claim.
**Suggested fix:** Record the retry's FIFO order when acknowledging the decision, including when the finished attempt still has a claim. Assert that a later admission stays behind the retry after release and store reopen.
**Resolution:** A queued retry now retains its own durable sequence while the prior owner still holds the claim. Independent re-review on cb21f9d confirmed FIFO after reopen, capacity accounting, replay and stale release in the registered-service regression.

Previous review evidence: The first repair passed the existing retry-before-intake regression for an already released claim. The independent fixture confirmed the same ordering defect while a finished claim remains present.

### 33/F-54 [P1] closed - An unreadable job checkpoint blocks sibling dispatch

**File:** engineering-workflows/mission/service.mjs:146,405,421
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Eligibility parses every active job checkpoint before claiming any turn. With two implementation missions and capacity two, a malformed checkpoint for issue 1 threw a raw SyntaxError and left the entire execution queue empty. The healthy issue 2 never reached dispatch. The spec requires the affected mission to fail closed and identify its blocker while an eligible sibling can progress.
**Suggested fix:** Block and identify the mission with the unreadable checkpoint while continuing eligibility checks for its siblings. Retain any existing owner and capacity reservation until ownership can be reconciled. Cover one unreadable checkpoint alongside one runnable sibling.
**Resolution:** The Windows fixture and an independent local exercise confirmed that malformed JSON blocks the affected mission, keeps its existing claim and lets a healthy sibling dispatch. F-55 records a separate defect in the validation of parseable checkpoints.

### 33/F-55 [P1] closed - Invalid checkpoint fields bypass the retry requirement

**File:** engineering-workflows/mission/service.mjs:146,435,494
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: security, quality, tests)
**Why it matters:** The checkpoint reader treats any JSON object as valid. A checkpoint containing `roleBlocked: true`, a failure ID and a string revision reports no blocker. Both eligibility and the worker skip the blocked-state check because the saved revision has the wrong type. A private worker dispatched without a retry decision and overwrote the damaged checkpoint in a local registered-service fixture.
**Suggested fix:** Validate the persisted fields used for ownership and retry decisions before treating a checkpoint as readable. Keep valid historical checkpoints usable and isolate a structurally invalid checkpoint to its own mission. Cover valid JSON with invalid ownership or retry fields, with a healthy sibling eligible.
**Resolution:** Private checkpoint readers validate the data and its revision against the selected job before status, retries or scheduling proceed. Independent re-review on cb21f9d confirmed that invalid revision, owner shape, retry and timing fields leave the affected checkpoint and claim intact and let a healthy sibling run. F-56 records a separate gap in reconciling a checkpoint with a live claim.

### 33/F-56 [P1] closed - A missing or mismatched checkpoint can release an unresolved claim

**File:** engineering-workflows/mission/service.mjs:166-177,495-499,590-600
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, security, tests)
**Why it matters:** The worker stops committing when the running checkpoint disappears or names a different owner. Its finalizer still releases the claim because a missing file is treated as a new checkpoint and a different valid UUID passes validation. In an independent registered-service fixture, deleting the checkpoint after the role started left issue 1 running with no blocker. Issue 2 dispatched, then issue 1's claim was removed and a later tick dispatched issue 1 again without reconciliation. Replacing the running owner with a different valid UUID also released the original claim and caused a second dispatch. Either case discards the durable capacity reservation while the previous attempt's outcome remains uncertain.
**Suggested fix:** Once a worker records an owner, require evidence that the same attempt completed before releasing its claim. Report missing or conflicting ownership as a mission-specific blocker while keeping the claim charged against capacity. Cover both cases after a role starts and verify that a sibling can use a free slot while the affected mission stays blocked.
**Resolution:** The queue records when the claim starts. Only a finished checkpoint tied to the same owner and revision permits release thereafter. Independent re-review on 66afd11 confirmed that a missing checkpoint, a conflicting running owner or revision, and a conflicting completion owner each preserve the original claim and leave a free slot available to a healthy sibling. Matching normal and failed completions release capacity, and an exact retry starts with a fresh owner.

### 33/F-57 [P1] closed - Paused private missions claim capacity ahead of eligible work

**File:** engineering-workflows/mission/service.mjs:238-244,467-485,532-538
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, performance, tests)
**Why it matters:** Eligibility accepts `repair-paused` missions flagged for automatic diagnosis through the shared runnable predicate. The private worker rejects that stage immediately, leaving the same mission eligible for the next queue reconciliation. The shared predicate also admits `delivery-head-changed`, which the private worker declines. In a capacity-one registered-service fixture, a paused private mission was listed as blocked at queue position 1 and a later eligible intake at position 2. The first tick took and returned the paused claim without doing work. Only the second tick started the intake. Each skipped private mission can take another supervisor poll and displace positions reserved for runnable work.
**Suggested fix:** Use the private dispatch stage eligibility predicate both when constructing the queue and when starting a worker. Exercise the repair pause and changed delivery head beside an eligible mission at capacity one, asserting the paused rows have null queue positions and the first tick dispatches the eligible work.
**Resolution:** Independent re-review at `86af2de` confirmed the shared private stage check against queue admission, worker dispatch and status. Both capacity-one regressions passed, including status and sibling dispatch with an old pending turn for the paused stage. The supplemental review evidence case also dispatched. F-59 covers a separate status discrepancy for supported stages with invalid checkpoints.

### 33/F-58 [P1] closed - Later admissions overtake newly approved private work

**File:** engineering-workflows/mission/execution-queue.mjs:20,47-61, engineering-workflows/mission/service.mjs:464,575-581,607-610
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The planning worker publishes the pending plan before recording completion and releasing its claim. If the plan is approved during that interval, the implementation revision becomes eligible. Reconciliation reserves a successor behind an active owner only for retries, so a later intake can take the earlier durable sequence. A capacity-one registered-service fixture acknowledged the approval, admitted issue 2, reopened the store and released the matching planning claim. The first tick processed intake for issue 2 and the second started implementation for issue 1, violating FIFO for approved continuations.
**Suggested fix:** Persist the eligible successor revision when acknowledging the approval while the previous claim still occupies capacity. Keep the planning completion and its delay tied to the planning result, preserve exact retry and release safeguards, and verify approval-before-intake order after reopening the store.
**Resolution:** Independent re-review at `1d6183d99fac8b024f6ed2bfb3514946807bb10c` verified that eligibility reserves a successor sequence while the earlier owner retains capacity. The worker completion uses the saved result revision, and the capacity-one regression passed across reopen, including stale-release rejection and one implementation dispatch before intake.

### 33/F-59 [P2] closed - Status counts blocked turns whose stages still support dispatch

**File:** engineering-workflows/mission/client-access.mjs:218-222,268-287, engineering-workflows/mission/service.mjs:474-481
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The overview filters persisted turns by stage and revision. It still assigns a queue position when the checkpoint turns unreadable between reconciliation and status. In a registered-service fixture, status showed a blocked implementation at position 1 and a healthy intake at position 2. The first tick correctly ran the healthy intake. The displayed positions diverged from the actual order until reconciliation.
**Suggested fix:** Filter pending positions using the scheduler's current eligibility checks while preserving visible claims and blockers. Cover a checkpoint that becomes unreadable after the queue is populated and verify that the first eligible sibling is shown at position 1.
**Resolution:** Independent re-review at `1d6183d99fac8b024f6ed2bfb3514946807bb10c` verified that pending overview positions use the scheduler's eligibility and turn matching. The damaged-checkpoint regression passed. It confirms that the affected mission stays visible with its blocker and no position, the healthy sibling moves to position one, and the next tick dispatches that sibling.

### 33/F-60 [P1] closed - Project status subscriptions stop updating when a second mission arrives

**File:** engineering-workflows/mission/client-access.mjs:303, engineering-workflows/mission-mcp.mjs:49
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A registered client can read and subscribe to the project status resource. A direct read returns the active overview, but the polling snapshot passes the empty selector to the legacy single-record resolver, which throws when two missions match. The timer suppresses the exception. In an offline JSON-RPC fixture, the subscriber received its first notification with one mission, then received no update through two polls after the second admission, even though a fresh read returned both missions. The timer's current change key uses singleton fields and would also miss changes within an overview.
**Suggested fix:** Resolve project status through the same overview logic for reads and subscription snapshots, and include the overview rows in change detection. Add a registered MCP regression for the transition from one mission to two and a subsequent overview change.
**Resolution:** Independent re-review at `59759777e8f8688093da8c148a285896b37c0799` verified that direct reads and subscription polling share status selection and the change key includes the visible overview rows. The registered JSON-RPC regression passed independently. It observed notifications after a second admission and a queue-position change, returned the updated overview, and read detailed status by mission ID.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 59759777e8f8688093da8c148a285896b37c0799
**Base commit:** 72dc6702e23e7f1869d8ed4c6f323576a3120b27
**Base ref:** main
**Spec hash:** f6fc80480cc283884084c7f12dd3bfc7f9289f084df5a15de0faeaad0b1438dc
**Prepared by:** codex
**Builder model:** gpt-6.2-sol
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-14T09:37:55Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-sol
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-14T09:40:48Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD HEAD^{tree}`, `git merge-base main HEAD`, `git status --short` and `shasum -a 256 blueprint/context/current-feature.md` passed. Target, tree, base and spec matched. Only the two permitted evidence paths differed.
- `git diff --check 72dc6702..HEAD` passed.
- `EW_VERIFY_BASE=72dc6702e23e7f1869d8ed4c6f323576a3120b27 bash .github/scripts/engineering-verify` passed.
- `node --test --test-name-pattern='a private project status subscription follows changes to the active mission overview' engineering-workflows/mission/mission-mcp.test.mjs` passed with one test and zero skips.
- `node --input-type=module` with a temporary registered-status fixture measured median read times of 38, 114 and 474 milliseconds for 20, 40 and 80 queued admissions respectively.

## Evidence

- Reviewed all 20 paths in the base-to-target range, including admission, revision ownership, durable queue transitions, scoped readers and writes, status selection, Docker resource isolation and the guarded merge. Reviewed adjacent store, approval, role, delivery and lifecycle contracts.
- The F-60 fixture exercised the registered MCP connection and observed notifications on second admission and queue-position change, along with overview and detailed resource reads. Authorization checks continue to apply to the shared poll and direct read selector.
- The retained exact-candidate focused log at `/tmp/ew-f33-f60-checks.vXpRAM1L/focused.log` recorded 76 passing tests and zero skips. Its retained Verify log was empty as expected for a successful silent run. The independent Verify run also exited successfully.
- Retained earlier Windows evidence recorded actual overlap and separate same-file edits by authenticated writers. Disposable fixtures recorded overlap, third-slot dispatch and queue order across supervisor restart. The Windows fixture logs recorded 10 passes on the original candidate and 12 after earlier repairs. Evidence is in the `ew-f33-at10-5frwj2vz-evidence` and `ew-f33-at10-lp2rby6j-evidence` directories.

## Findings

- F-60 closed after independent verification of the subscription repair.
- F-61 [P2] open. The active overview rereads intake history for every row.

## Remaining risk

- Windows Docker and authenticated AT-10 were inspected through retained evidence from earlier revisions. The exact target was verified locally. The ordinary local Verify suite conditionally skips the Windows Docker overlap and supervisor restart fixtures unless enabled.
- No separate security scanner is configured. The security lens used source inspection and the existing offline fixtures.
