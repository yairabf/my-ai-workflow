# Feature: Automatic recovery

**From build-plan:** feature 34
**Build attempt:** 1
**Branch:** feature/automatic-recovery
**Status:** verified

## Goal

After an interruption, the trusted supervisor resumes each registered mission from its last validated durable checkpoint without client coordination, duplicate work or lost edits. A reconnecting operator can see what happened and what still requires intervention.

## In scope

- Extend the existing file-backed service, queue, direct Docker roles and trusted delivery paths from features 32 and 33. Cover W6 and the recovery portions of AT-11 and AT-14 in the [runner PRD](../../docs/ai_workflow_autonomous_runner_prd.md).
- Recover interrupted intake, role sessions, candidate snapshots, external operations and post-merge verification. Preserve approvals, valid results, immutable evidence and failure history across restarts.
- Add trusted retry settings, independent budgets, mission-scoped MCP status, deterministic failure injection and real process termination and restart tests in disposable Docker environments.

## Out of scope

- CI-specific code repair and re-verification belong to feature 35. Live Windows reboot, unattended qualification, deployment, release archive rollback and promotion belong to feature 36.
- No new publishing actions, approval grants, scheduler service, storage backend or automatic migration of incompatible history. Preserve manual and legacy OpenHands flows.

## Build loop

Review the whole feature after the ordered steps. Checkpoint commits are disabled. Run the relevant checks at each step, then /check and /audit current. /complete creates the final feature commit. Start implementation only after spec approval.

## Build steps

1. [x] **Persist recovery evidence and retry policy.** Trace the existing checkpoint, admission, registration settings and receipt readers. Extend them compatibly using the contracts below. Add deterministic clock and provider fixtures. Validate trusted overrides before dispatch.
   **Done when** focused Node tests round-trip a restart with the same policy, failure history and eligibility time, read earlier histories without changing them, and reject malformed settings and corrupt state without dispatch.
2. [x] **Recover queue ownership.** Reconcile pending and started turns on startup and subsequent ticks. Fence stale attempts across checkpoint publication, role execution and delivery. Preserve pending order and capacity when reclaiming a proven orphan or releasing a waiting slot.
   **Done when** concurrent mission tests race two supervisors, return a superseded worker and interrupt a claim before and after start. Only one owner can advance or deliver, unrelated eligible missions progress in order and active executions never exceed the configured limit.
3. [x] **Resume validated role work.** Reconcile recorded sessions, outputs and actual workspaces before launching another role. Recover verified candidate snapshots, isolate incomplete edits and reuse valid handoffs once. Keep approval, isolation and credential checks in the resume path.
   **Done when** role and workspace tests cover a complete unrecorded handoff, interrupted implementation with tracked and untracked edits, missing or corrupt snapshot, changed approval and expired credentials. Valid work survives, invalid evidence cannot advance and unresolved work remains accessible with a safe next action.
4. [x] **Schedule bounded external retries.** Apply the trusted policy to registered GitHub calls through the existing dispatch path. Persist the next eligible time before releasing capacity. Recheck due work without a connected client. Keep uncertain writes on the reconciliation path.
   **Done when** fake-clock tests show two transient failures followed by success at the default deadlines, longer provider waits, trusted overrides, immediate permanent failure and exhaustion across restart. Waiting consumes no execution slot, worker failure or repair attempt. Stale or repeated retry grants fail.
5. [x] **Reconcile external effects.** Audit every reachable issue, ref, PR, comment and merge mutation. Reuse existing intent and receipt paths. Close interruption windows before sending, after acceptance and before local advancement. Resume confirmed merges at verification only.
   **Done when** provider fixtures lose each response separately and prove one authorized effect and one accepted result after replay. Test missing, conflicting and multiple matches, stale owners, revoked authority and changed heads. A failed post-merge check retains the merge receipt and never repeats the merge.
6. [x] **Expose recovery through MCP.** Extend authorized mission status and existing retry handling. Document the settings, waiting states, evidence, credential renewal, safe retry and recovery checks in the mission guide.
   **Done when** service and MCP tests reconnect with a fresh client during backoff, after exhaustion and after success. They show the correct mission's deadlines, reasons, history and intervention, reject unauthorized access and leak no synthetic secrets.
7. [x] **Prove restart behavior in Docker.** Run the failure matrix below with disposable state and real process termination. Record commands, outcomes, effect counts and remaining qualification in the acceptance evidence. Run the repository gate.
   **Done when** the Docker run demonstrates independent recovery and artifact integrity across actual restarts, focused tests pass and `bash .github/scripts/engineering-verify` succeeds. A skipped Docker run leaves acceptance pending.

8. [x] **Repair independent review findings F-62 through F-66.** Replay a verified implementation checkpoint and completed regression session, journal preparation and merged-commit reads, bind planning replay to the prior owner and current runtime, and bound journal reads during repeated polling.
   **Done when** Docker checkpoint replay, external backoff, planning receipt identity, temporary ticket and merge fetch failures, and indexed polling pass alongside repository verification.

9. [x] **Repair F-67 through F-70.** Restore ticket opening, schedule readiness reads, recover a revoked role output across transient guard failures and validate journal continuity.
   **Done when** the local ticket fixture opens through the builder CLI, preparation exhausts its budget and releases capacity, a completed Docker writer resumes without relaunch, and an incomplete journal prevents provider calls on restart.

10. [x] **Repair F-71 through F-73.** Permit one authorized retry after GitHub access is restored, reject duplicate external grants, and keep dispatch reads bounded across fresh supervisor ticks.
    **Done when** intake and running-stage tests prove access denial pauses until an exact retry, duplicate grants yield stale_revision, and alternating operations reopen without replaying the full journal while missing events still prevent dispatch.

11. [x] **Repair F-73 through F-76.** Share polling validation across a supervisor’s tick processes, keep submission replay inside the admission budget, clean up interrupted candidate checks and retain revoked read-only outputs.
    **Done when** child ticks read bounded history, resubmission makes no provider calls, interrupted Docker verifiers are removed before replacement and a completed review survives a failed guard without relaunch.

12. [x] **Repair F-77 and F-78.** Recognize transient CLI transport failures and recover validated PR and Complete summaries before repeating chargeable work.
    **Done when** local CLI failures respect retry deadlines across restart, permission failures stay blocked, and an outage after either summary preserves one session for unchanged evidence while live authorization and subject checks still run.

13. [x] **Repair F-79 and F-80.** Preserve locally validated regression evidence before the live provider guard and avoid replaying successful polling history for mission status.
    **Done when** PR and post-merge tests recover after an outage at the first guard following cleanup without relaunch, status reads stay bounded across processes and prior failures remain visible after recovery.

14. [x] **Repair F-81 and F-82.** Validate indexed recovery events during restart and grant replay. Restrict retry hints to valid delay seconds and HTTP dates.
    **Done when** changed deadlines block dispatch, valid appends beyond a stale cursor recover, invalid hints cannot turn a denial into throttling, and authorized retries respect provider deadlines without claiming capacity early.

15. [x] **Repair F-83 through F-88.** Keep execution inspection inside the external budget, verify renewed Pi access, reconcile uncertain publications, retain disposable owners, restore journaled waits before reclaim and identify operations in MCP.
    **Done when** service tests cover failed cleanup and credential renewal, lost responses recover on disconnected ticks, a killed owner cannot bypass a durable wait, and fresh MCP sessions distinguish failure, intervention and recovery.

16. [x] **Repair F-90.** Respect provider deadlines on paginated GitHub reads.
    **Done when** first and later page throttles preserve their own headers across restart, no request runs early and successful pages retain their JSON shape.

## Files / areas

Paths below are relative to `engineering-workflows/mission/` unless stated.

- `service.mjs`, `execution-queue.mjs`, `store.mjs`, `controller.mjs`, `project-registration.mjs` and existing trusted settings readers.
- `private-stage.mjs`, `private-role.mjs`, `private-workspace.mjs`, `pi-planning.mjs`, `pi-runtime.mjs` and the direct Docker launcher.
- `start-issue.mjs`, `private-delivery.mjs`, `private-regression.mjs`, `private-completion.mjs` and their trusted GitHub callers.
- `status.mjs`, `tools.mjs`, `../mission-mcp.mjs`, `../mission-service.mjs`, `README.md`, adjacent Node tests and `fixtures/` including the local GitHub and direct Docker fixtures.

## Data / contracts

### Durable state and ownership

- Resolve the verified repository and registered project before mission, request and job lookup. Preserve the original request fingerprint and associations across interrupted admission. Reuse the existing identifiers and revision checks. Scope each recovery record to the mission, revision, stage, operation and attempt. Persist the unique owner and session identity before execution. Use the existing unique ID generator or Node crypto.randomUUID for new opaque IDs. Keep the same operation ID through retries and restarts.
- Use atomic file publication and serialized compare-and-update against the current revision and owner. Persist append-only events keyed by attempt and operation with time, outcome, sanitized reason and relevant evidence references. Derive current status from durable records. Replay incomplete transitions idempotently. Never overwrite historical failures, superseded results or approvals. Read earlier valid records with existing readers. Missing recovery metadata cannot prove a prior effect failed. Block incompatible or contradictory records with a diagnosis.
- Check actual supervisor, session, container and workspace ownership before reclaiming. Elapsed time alone cannot prove abandonment. Reattach to or observe a verified live attempt without launching a duplicate. Fence a proven orphan before replacement. If exclusivity or teardown cannot be established, isolate the affected work and surface a cleanup blocker. Reject late results, writes, releases and delivery requests. Serialize authority checks and effect dispatch against revocation and ownership changes. Reconcile any in-flight effect before another send.
- Retain queue position for pending work and existing limits for active work. Skip ineligible turns without starving eligible peers. Release capacity during backoff, decision waits and CI waits. Recheck eligibility on wake and restart. Keep repository-wide revocation effective for every mission.

### Checkpoints and authorization

- Validate pinned versions, project, workspace, base, branch, candidate, plan digest, settings and evidence subject against the last durable checkpoint. Match session ID, producer, output digest and actual files before accepting a completed handoff exactly once. Reuse matching approved plans, candidate commits, successful verdicts and receipts. Missing output, session exit and partial commits cannot establish success.
- Preserve partial work separately before any replacement. Restore a verified bundle or equivalent snapshot to a clean isolated directory and check integrity, ancestry and exact commit. Resume recoverable edits only with proven provenance, matching base and exclusive access. Otherwise retain them and report how to inspect or resolve them. Never reset, overwrite or silently discard edits. A replacement role receives a fresh isolated session and only verified scoped inputs.
- Before consequential work revalidate current permissions, applicable grants, exact decision revision, plan, candidate, PR head and evidence. Honor revocation even after re-enabling a grant. Invalidate stale candidate passes and merge authority on head changes. Stop chargeable work on uncertainty, missing authority, isolation failure or exhaustion. For expired credentials identify the trusted owner, require supported renewal, refresh replaced mounts as needed and verify authentication before resuming.

### External retry policy

- Use a trusted, versioned settings override for the ordered delay sequence in seconds. Default to [10, 30]. One initial attempt plus one per delay gives three total by default. Accept only finite arrays of positive safe integer delays representable as deadlines, with an empty sequence meaning one attempt. Derive the limit from the sequence to prevent contradictory settings. Pin the resolved policy to the operation. No client, role or repository input can override it.
- Count external attempts per logical operation independently of worker failures and product repairs. Persist the attempt before dispatch, its outcome, failure classification, reason and next eligible UTC time in epoch milliseconds using the existing checkpoint convention. Never reset counters on restart or multiply them through nested retry loops. Reconcile an interrupted attempt before proceeding.
- Retry temporary network failures, timeouts, transient server errors and confirmed throttling. Treat invalid requests and definitive permission failures as intervention cases. Distinguish rate-limited responses from access denial. Honor the latest applicable deadline from local backoff, valid Retry-After seconds or HTTP date, and applicable GitHub rate-limit reset epoch seconds. Ignore malformed provider hints and never retry early.
- Preserve three failed worker attempts per revision and the existing two unsuccessful product repair limit. Exhausted external retries expose a retryable blocker with the failed operation, diagnosis and safe next action. Require authorized one-use retry tied to the current mission, revision and failure ID. Preserve prior history and all unrelated counters. Revalidate before retrying.

### External effects and status

- Persist intent and exact authorized subject before any mutation. After an uncertain result, read authoritative provider state first. Reuse one verified match and reconstruct its receipt. Retry a mutation only with positive proof it did not take effect and remains safe and authorized. Missing visibility, ambiguity or conflicting results block further writes. Bound reconciliation reads as well.
- Preserve the existing issue creation marker and non-PR repository match, including its zero-or-multiple-match stop. Check branch identity and expected SHA with existing ref leases, PR repository/base/head and recorded identity, comment target and stable operation identity, and merged PR identity, approved head and resulting commit. Never identify an effect by title or body text alone. Do not introduce comment posting where none exists.
- Preserve merged_pending_verification and merged_verification_failed. Verify the actual merged commit in a fresh clean environment. Retry verification alone until the configured verification succeeds.
- Extend mission_status additively using existing authorized project and mission lookup. Expose current recovery state, stage, ordered attempt history, budget category, attempt count, sanitized failure reason, next retry time when scheduled and required intervention when blocked. Show waiting_for_external_service during backoff and retain prior failures after success. Keep legacy fields readable. Expose only scoped evidence and safe summaries. Keep credentials, provider stores, Docker socket and trusted state outside role tools.

## Testing

- Use adjacent Node tests via `node --test` with explicit test paths, deterministic time, synthetic credentials and controlled provider failures. Exercise existing service, concurrency, private workspace, delivery, regression and MCP suites. Check changed helpers with `node --check`.
- In disposable Docker environments terminate the actual role process and supervisor at controlled boundaries, then restart against the same persistent state with the client disconnected. Include two overlapping same-repository missions, an interrupted partial edit, a completed handoff before receipt, and a stale worker returning. Verify owner counts, queue order, isolation, preserved file contents and exact candidate restoration.
- Run separate lost-response cases for issue creation, PR creation and merge, plus branch and reachable comment effects. Count provider effects independently of local receipts. Restart during backoff and persistent outage, verify the retained budget and intervention, then reconnect through MCP. Verify cleanup or record a blocker.
- Baseline and implementation verification passed. See [Feature 34 recovery evidence](../../docs/feature-34-acceptance.md) for the Docker and simulated provider cases. Windows qualification remains in Feature 36.

## Notes for the AI

Keep the existing supervisor responsible for recovery. Reuse the file store, queue, approval checks and provider reconciliation. Inspect concrete settings and mutation callers before extending them. Keep test fault injection outside production controls. Review package impact under the existing release policy without deploying or publishing.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":18431,"specSha256":"51af822ccf1a1e1e88d7adb7f6eeec54c78873a6c22482d6850dff59c53f2c4f","branch":"refs/heads/feature/automatic-recovery","head":"b8c22382b355b1f84a53ff95c78b114e6c3884a7","baseRef":"refs/heads/main","baseCommit":"6890fcab10a4613cc9e48e8bc9d73647d3053814","sourceTree":"850e119062624acb5a88e650c59275a861cadda6","landing":"local-merge","absentOptional":[]} -->

## Findings

### 34/F-62 [P1] closed - An interrupted candidate publication cannot replay the verified commit

**File:** engineering-workflows/mission/private-role.mjs:181,281-291
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The role writes the verified snapshot and its receipt before publishing the stage result. If the supervisor exits between those writes, reclaim selects the retained workspace and the replacement launches implementation again. Returning the existing commit then reaches the immutable checkpoint writer, which rejects an already recorded candidate. A disposable reproduction confirmed that a saved snapshot read back intact and a repeat with the same SHA, bytes and metadata failed with "Candidate already checkpointed."
**Suggested fix:** Resume the stage result from a complete matching candidate receipt after revalidating its subject, snapshot, checks and authority. Exercise termination after the candidate receipt and before stage-result publication, and require the same commit to advance without launching implementation again.
**Resolution:** Re-reviewed checkpoint replay. The supervisor validates the pinned candidate receipt and snapshot, rebuilds the missing stage result, and publishes the same candidate without opening a role. The Docker workspace case asserts that implementation is called once.

### 34/F-63 [P1] closed - External backoff discards a completed regression session

**File:** engineering-workflows/mission/service.mjs:704-713
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, performance, tests)
**Why it matters:** Delivery saves the measured regression session before refreshing live evidence in `private-completion.mjs:52-54`. When that refresh encounters a transient provider error, the service publishes the wait without retaining either the completed owner or the existing recovery owners. The resumed attempt receives no eligible session, so `runRegression` runs the checks and launches the role again for the same subject.
**Suggested fix:** Preserve the completed session through an external wait and revalidate it against the refreshed delivery before consuming it. Inject a temporary read failure after regression and assert that the retry refreshes delivery while regression runs once.
**Resolution:** Re-reviewed regression replay. The external wait preserves the previous owner, and regression checks its saved session against the current revision, candidate, pack, recipe and settings before reuse. The service test verifies the retained owner and worker count.

### 34/F-64 [P1] closed - Preparation and post-merge retrieval bypass the durable external retry policy

**File:** engineering-workflows/mission/pi-planning.mjs:24-27,53-55
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Preparation reads the registered ticket again through `resolveTicket` without the external-read runner. Post-merge verification also fetches the integrated commit through a direct `git fetch` in `private-completion.mjs:184-185`. The executor wraps `git ls-remote` only. A transient provider failure on either path enters the worker failure or verification failure path and skips the pinned external policy, scheduled wait and independent retry budget.
**Suggested fix:** Route those reads through the registered operation journal and preserve the known merge receipt when retrieval waits. Inject transient failures at ticket capture and merged-commit fetch and verify the external deadlines and unchanged worker counter.
**Resolution:** Re-reviewed the ticket capture and integrated-commit fetch identified here. Both use the registered read executor, and post-merge verification propagates external waits with the confirmed merge preserved. F-68 covers separate readiness lookups.

### 34/F-65 [P1] closed - Planning replay can accept a handoff produced under superseded model settings

**File:** engineering-workflows/mission/pi-planning.mjs:60-90
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Planning loads the current role choice and a stored receipt containing model evidence. Its replay predicate compares the base, workflow pin, role, issue snapshot, document digest and brief, but it never compares the stored session to a reclaimed owner or its recorded model choice to the current settings. If the operator changes an otherwise valid role choice after a crash, the replacement can publish the result produced under the previous choice. The spec requires settings and producer identity to match before advancing.
**Suggested fix:** Bind the planning result to the proven prior owner and recorded execution settings, including the role choice. Verify those against the replay context before returning the handoff. Cover an unchanged receipt, a prior session mismatch and a changed role choice.
**Resolution:** Re-reviewed the saved planning path. Replay checks the reclaimed session, current model choice, runtime digest, workflow pin, base and issue and handoff evidence. Focused cases verify matching and mismatched sessions and model choices.

### 34/F-66 [P2] closed - Successful polling grows the retry journal and slows subsequent reads

**File:** engineering-workflows/mission/recovery-state.mjs:41-61,119-152
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: performance, tests)
**Why it matters:** An unchanged delivery keeps polling at the same revision. Each successful provider read writes two event files and repeatedly scans and parses the entire operation history before returning. A disposable run generated 200 journal files from 100 unchanged reads of one operation. Cumulative synchronous work grows quadratically across polling on a stable revision, and every scan also enumerates the shared state directory.
**Suggested fix:** Use an atomically published latest-state index to bound dispatch reads and retain immutable attempt evidence for history. Exercise a long unchanged polling sequence and verify late dispatch does bounded work while earlier failures remain visible. No current requirement would be lost.
**Resolution:** The cursor eliminates repeated scans and parsing for dispatch of the same unchanged operation. The 100-poll test verifies two file reads for the next dispatch and preserves the event history. F-70 tracks the cursor validation defect.

### 34/F-67 [P1] closed - Opening a ticket throws before the GitHub lookup

**File:** engineering-workflows/builder-project.mjs:108
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The existing builder CLI and stage callers invoke `openTicket`. It now passes an undeclared `execute` to `resolveTicket`. Calling the exported function throws `ReferenceError: execute is not defined` before it can open the issue.
**Suggested fix:** Preserve the default executor for `openTicket` and verify the normal builder entry point with a local tracker fixture.
**Resolution:** Restored the default ticket resolver. A builder CLI test opens the registered checkout with a local GitHub fixture. Independent re-review confirmed the repair. The CLI now uses the default executor, and the fixture exercises ticket opening through the normal entry point.

### 34/F-68 [P1] closed - Registered readiness lookups bypass the external retry budget

**File:** engineering-workflows/mission/service.mjs:294,625,659
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A normal registered submission records `requiresPreparation`. Its supervisor checks preparation before the journaled issue verification, and checks it again before resuming implementation, repair or delivery. These checks call `inspectProject` without the recovery executor. A temporary repository metadata failure becomes an ordinary readiness error, and each failed preflight sets another fixed ten-second delay. It never creates an external attempt or reaches the configured exhaustion and retry controls.
**Suggested fix:** Route background registered preparation reads through the existing durable dispatcher. Test a transient outage in that preflight using an actual preparation-required admission, including the stored deadline and that no extra request occurs after exhaustion.
**Resolution:** Background intake and stage readiness use journaled reads. The registered fixture confirms the deadline, exhaustion without further calls and one authorized retry. Independent re-review confirmed the repair. The registered background readiness paths now pass the recovery executor. The fixture checks the deadline, exhaustion and grant.

### 34/F-69 [P1] closed - A transient runtime guard failure strands a completed implementation workspace

**File:** engineering-workflows/mission/private-role.mjs:312,325
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** After the provider has returned and writer access is revoked, the role revalidates settings using a guard that can report `ExternalRecovery`. Its generic catch replaces that error with an ordinary role failure. The supervisor counts a worker failure and, for a first attempt, does not retain that attempt as `resumeFrom`. Once the operator or retry path resumes, implementation can launch in a fresh workspace while the completed commit stays in the detached original volume.
**Suggested fix:** Propagate the scheduled wait and retain the validated private attempt reference before releasing the slot. Exercise a temporary repository lookup failure after the role returns and verify that the same work is recovered without another implementation run.
**Resolution:** Persisted the revoked implementation output and propagated the original owner with the external wait. The Docker test recovers the same commit and rejects any repeated implementation launch. Independent re-review confirmed the repair. The writer saves its output and the external wait retains the owner. The documented Docker exercise reuses the original commit with a callback that fails on relaunch.

### 34/F-70 [P1] closed - The recovery cursor dispatches with a missing earlier journal event

**File:** engineering-workflows/mission/recovery-state.mjs:83
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Dispatch begins at the cursor's latest event and establishes no continuity with the history before that record. In a disposable journal, deleting the initial event while retaining the waiting event and cursor made `readRecovery` return `invalid_recovery`. At the same deadline, `runExternalRead` still called its provider callback. This violates the spec's requirement to block contradictory recovery records before dispatch.
**Suggested fix:** Establish a validated journal baseline when opening persisted state, and maintain the bounded cursor for subsequent reads. Add a restart case proving incomplete history produces a diagnostic with zero provider callbacks.
**Resolution:** Validated the chain on reopen and after directory changes. Deleting the first event prevents dispatch both immediately and after restart. Consecutive polling on an unchanged store retains the bounded read path. Independent re-review confirmed the repair. The cursor now validates the event chain on reopen and after a directory change. The missing-event test checks zero dispatches in both cases.

### 34/F-71 [P1] closed - Renewing GitHub access cannot resume the blocked mission

**File:** engineering-workflows/mission/recovery-state.mjs:173,189-196, engineering-workflows/mission/client-access.mjs:258-270, engineering-workflows/mission/service.mjs:644-649
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** An offline intake probe received HTTP 401 and persisted access_denied with retryable false. After restoring access, a tick made zero provider calls, retry_mission with the current revision and failure ID returned stale_revision, and resubmission returned active_mission. The same classification omits the stage checkpoint failure ID. An operator cannot resume the mission after credential renewal.
**Suggested fix:** Keep automatic retries disabled for denied access. Allow an authorized one-use recovery after correction, retain the failure ID and history, and revalidate access and subject before advancing. Cover intake and a running mission with denied access followed by renewal.
**Resolution:** Denied GitHub reads now block until an operator grants one recheck with the current revision and failure ID. Intake and stage tests cover renewal and preserved evidence. Legacy denied journals remain actionable. Independent review verified the denial classification, scoped authorization checks, grant journal and recheck tests.

### 34/F-72 [P1] closed - Repeated external retry grants succeed before a stage resumes

**File:** engineering-workflows/mission/service.mjs:511-515
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** With an exhausted external operation in implementation, two consecutive authorized retry_mission calls for the same revision and failure ID both returned success before the next tick. The marker prevents a second queue entry, but the caller receives a second successful grant contrary to the external retry contract.
**Suggested fix:** Reject an existing marker for an external failure as stale while preserving the existing worker retry replay behavior. Test both calls before the next tick and assert one queued retry.
**Resolution:** Exclusive creation of the stage retry marker now rejects repeated external grants with stale_revision while preserving worker replay. Tested duplicate requests before dispatch and a single resumed read. Independent review verified exclusive creation rejects repeated external grants in the same revision before dispatch.

### 34/F-73 [P2] closed - The polling optimization misses regular supervisor ticks

**File:** engineering-workflows/mission/recovery-state.mjs:86-115, engineering-workflows/mission/service.mjs:595-599,654
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: performance, tests)
**Why it matters:** The cache retains one operation per store object. Each tick opens a fresh store and delivery alternates operations with guard reads. After 100 successful reads, the next read with a fresh store object for the same directory made 201 file reads. The two-read test reuses one object and one operation. Regular polling still does increasing synchronous work.
**Suggested fix:** Retain validated progress per operation across ticks in the existing supervisor, while preserving restart and missing-event validation. Exercise alternating operations over multiple ticks and count reads.
**Resolution:** New journals isolate each operation and validate its latest record against a cursor scoped to the supervisor process and directory version. Alternating fresh stores after 100 ticks required two reads per operation. A restarted process rejects damaged earlier events. Existing flat journals retain full validation. Independent review reopened this finding. The private serve loop in engineering-workflows/mission-service.mjs:23-26 spawns a new Node tick process on each iteration. The per-process UUID in recovery-state.mjs:78-82 changes each time, so lines 139-152 replay the chain on every tick. A new Node process read 201 files after 100 successful polls. Exercise the child-process boundary and retain a validation identity across ticks within one supervisor lifetime. After reopening, the private supervisor now supplies one validation identity to its tick children. Two new processes each read four files across two operations after 100 polls. A new supervisor still validates the chain. Independent review at 4e00cb4. Confirmed the serve loop shares a validation ID with its children and the cross-process fixture counts bounded reads.

### 34/F-74 [P1] closed - Retransmitting a submitted request bypasses readiness backoff

**File:** engineering-workflows/mission/client-access.mjs:217-229
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** When an admission is still pending, submit_mission calls checkMissionPreparation without the supervisor's recovery executor even for replay. In a local registered project fixture, a 504 scheduled a retry 10 seconds later. Replaying the same request at the same time increased the provider call count from one to two while status still showed one attempt and 10 seconds left. This can also bypass an exhausted budget.
**Suggested fix:** Return the persisted admission state for private submissions and let the supervisor own readiness reads. Exercise repeated submissions during backoff and after exhaustion, including the initial submission in the provider count.
**Resolution:** Private submissions return the persisted admission. The registered 504 test counts zero initial calls, one call during the first wait and two total after exhaustion even when the client replays its request. Independent review at 4e00cb4. Confirmed private admission replay skips readiness and the registered outage fixture counts scheduled calls only.

### 34/F-75 [P1] closed - An interrupted candidate check leaves its Docker workspace running

**File:** engineering-workflows/mission/private-role.mjs:144-170, engineering-workflows/mission/service.mjs:581-589
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, security, tests)
**Why it matters:** Candidate verification creates a second random volume and starts a detached sleep container with no owner label. Killing the supervisor while a test runs skips both finally blocks. Recovery only has the writer volume and cannot locate or fence that verifier. It can launch a second verification while the old test is still running and leave the detached container and volume indefinitely.
**Suggested fix:** Use the existing disposable owner label for candidate verification. Include the interrupted verifier owner in cleanup before resuming the saved output, including a second interruption during replay. Kill a verifier mid-command in Docker and assert that the replacement starts after cleanup.
**Resolution:** Candidate checks use the current execution owner for disposable labels. Recovery carries prior owners through repeated interruptions and cleans up before role replay. The Docker fixture killed two successive verifier controllers during a command and confirmed removal of each container and volume while retaining the writer output. Independent review at 4e00cb4. Confirmed verification resources carry the active owner label and replay cleans prior owners before dispatch, including repeated interruptions.

### 34/F-76 [P1] closed - A temporary guard failure discards a completed review

**File:** engineering-workflows/mission/private-role.mjs:297-307,324-349
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A completed review or evidence role returns its output and revokes workspace access. Only writers persist that output before the GitHub-backed guard at line 335. If that read times out, the next turn has resumeFrom but neither a saved result nor a pending output, so it launches another chargeable session for the same handoff.
**Suggested fix:** Persist the revoked read-only output and digest before the guard. Validate the retained session, approved subject, candidate, output and transition after recovery. Add a transient guard case that fails on a second review launch.
**Resolution:** Persisted revoked review and evidence output before the guard. Replay validates the session, subject, approval, runtime, digest, snapshot and transition. The Docker review completed after a temporary guard failure with no second launch. Independent review at 4e00cb4. Confirmed saved review output is published before the guard and replay checks identity, digest and transition before returning.

### 34/F-77 [P1] closed - Git and gh connection failures can permanently block a mission

**File:** engineering-workflows/mission/recovery-state.mjs:190-212
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The registered dispatcher executes CLI processes. A child exiting on a network failure can report a numeric exit status and a diagnostic on stderr. An offline runExternalRead probe with each of "Could not resolve host: github.com", "error connecting to api.github.com" and "Connection timed out" recorded blocked, read_failed and retryable false on the first attempt. There is no automatic deadline and canGrantRetry rejects the failure even after connectivity returns.
**Suggested fix:** Recognize the CLI transport diagnostics for the registered Git and gh reads while retaining HTTP permission and validation handling. Test a failing local executable through the dispatcher, deadline and recovery after restart.
**Resolution:** Recognized CLI DNS and connection failures without overriding explicit HTTP errors. The local subprocess test reopens the journal in a new process, verifies the deadline and retains HTTP 403 intervention. Independent review at a6ce8ac confirmed transport diagnostics now schedule a retry and explicit HTTP denials remain blocked.

### 34/F-78 [P1] closed - Rechecking delivery after an outage repeats completed PR and Complete sessions

**File:** engineering-workflows/mission/private-delivery.mjs:246-261, engineering-workflows/mission/private-completion.mjs:43-49, engineering-workflows/mission/private-role.mjs:377-401
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, performance, tests)
**Why it matters:** The PR role saves its validated document, then authorize and other provider reads run before the controller receives it. A timeout leaves the delivery revision unchanged. On retry the prior delivery lacks this observation, so the code creates a new receipt and launches the role again. Complete likewise runs before a guard and final refresh, with no recovery lookup until a merge intent exists. An unchanged subject can therefore incur another chargeable session after backoff or process loss.
**Suggested fix:** Persist a discoverable handoff for each role and reuse it after checking the previous owner, runtime, approved subject and unchanged evidence. Keep the final live checks and merge authorization. Inject a timeout immediately after each summary and assert one role call across recovery.
**Resolution:** Published the validated summary before provider teardown. Reuse checks the original session, receipt, output digest, approval, runtime and live subject. PR and Complete guard failures each preserved one session. Reopening after teardown rejected corrupted output and distinguished a revised approval. Independent review at a6ce8ac confirmed the PR and Complete summaries survive the subsequent guard and refresh. The reuse predicate includes the approval, role settings and observed evidence.

### 34/F-79 [P1] closed - A transient guard failure repeats a completed regression session

**File:** engineering-workflows/mission/private-regression.mjs:124-145,158-168
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, performance, tests)
**Why it matters:** The regression role returns a passing result and its workspace is cleaned. The next GitHub-backed guard can raise ExternalRecovery before local validation and publication of the sanitized handoff. The finally block leaves a session without privateValidated or a file. Replay skips it even with the prior owner and identical subject. An offline probe with the existing passing fixture reproduced another launch for both PR and post-merge regression. This happens earlier than the refresh covered by F-63.
**Suggested fix:** Validate the measured result locally and persist the sanitized handoff before the fallible provider check. Keep live authorization and subject checks before returning or advancing. Exercise both passing fixtures with a transient outage at this boundary and fail the test on a second launch.
**Resolution:** The trusted runner validates and publishes the sanitized regression session before the first provider check after cleanup. PR and post-merge tests inject an outage at that check and again on replay. Both return the original session after authorization succeeds without another launch. Independent review at 1308c6c confirmed the sanitized receipt is durable before the guard and replay still requires live authorization.

### 34/F-80 [P2] closed - Mission status rereads every successful polling event

**File:** engineering-workflows/mission/recovery-state.mjs:304-329, engineering-workflows/mission/service.mjs:469-471
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: performance, tests)
**Why it matters:** The status path synchronously loads every event for each external operation before deciding whether the history has failures worth displaying. A local probe after 100 successful reads of one operation observed 201 file reads to return an empty array. This cost grows across repeated delivery polling even though the dispatch cursor is bounded.
**Suggested fix:** Record whether an operation has failures in its atomic cursor and skip clean histories on status when the cursor is valid. Fall back to the full reader for older or uncertain records. Test read counts for successful polling and retained failure visibility after recovery.
**Resolution:** The indexed event retains a cumulative failure flag protected by its digest. Status in another process read three files per clean operation after 100 polls. Historical failures remained visible with valid, corrupt and missing cursors. Dispatch still revalidates history after supervisor restart. Independent review at 1308c6c confirmed the clean status path checks the cursor and indexed record, and the fallback retains failure history.

### 34/F-81 [P1] closed - Restart accepts a changed indexed retry deadline

**File:** engineering-workflows/mission/recovery-state.mjs:141-160
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The fast path validates the indexed event digest. A new supervisor takes the full-history path, which compares only the cursor index to the event count. In a disposable journal, a timeout at 1000 scheduled a retry at 11000. Changing just the waiting event deadline to 2000 left the cursor untouched. Reopening the module with a fresh supervisor identity dispatched the provider at 2000 despite contradictory durable evidence.
**Suggested fix:** Verify the digest of the event referenced by an existing cursor during full replay too. Preserve recovery of valid events appended beyond an older cursor. Test a restart with a syntactically valid changed event and assert invalid_recovery with zero provider calls.
**Resolution:** Full replay checks the indexed bytes against the recorded digest before dispatch or retry authorization. A fresh supervisor rejected the changed deadline without a call. A lagging cursor accepted valid later events and rejected an altered indexed prefix. Independent review at 3059247 confirmed digest validation on grant and dispatch, including a stale cursor with a valid suffix.

### 34/F-82 [P1] closed - Malformed Retry-After values trigger automatic retries on forbidden reads

**File:** engineering-workflows/mission/recovery-state.mjs:210-217
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The fallback date parser accepts values outside HTTP date syntax. Offline HTTP 403 responses with only Retry-After set to -1 or 1.5 both produced rate_limited and an automatic retry after ten seconds. The malformed value 2099-01-01 scheduled a wait until 2099. The recovery contract requires ignoring malformed hints and blocking access denials without confirmed throttling.
**Suggested fix:** Accept unsigned decimal seconds and validated HTTP dates only. Cover malformed hints on both 403 and 429 responses, a valid HTTP date and an independent rate-limit reset.
**Resolution:** Retry-After accepts unsigned seconds and round-trip validated HTTP dates. Malformed hints preserve 403 denial or the 429 local delay. Tests cover independent reset information, deadline precedence, a grant during throttling, MCP status and queue eligibility. Independent review at 3059247 confirmed the malformed-hint and valid HTTP date paths, including independent throttling evidence.

### 34/F-83 [P1] closed - Delivery probes inside registered inspection still bypass external backoff

**File:** engineering-workflows/mission/project-inspection.mjs:128-136, engineering-workflows/.agents/skills/workflow-initiate/scripts/delivery-settings.mjs:47-53,86-90
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, performance, tests)
**Why it matters:** With an initialized private checkout and CLI delivery settings, let the initial journaled registration lookup succeed. The delivery dimension then repeats repository lookup without the injected executor and checks user, repository, rules and protection through direct commands. A 429 on user lookup becomes a missing delivery item. Private readiness ignores those items and the next runtime guard repeats the same call before the deadline, even with a zero-retry policy. This reaches intake, planning and post-plan guards, bypassing both external limits and history.
**Suggested fix:** Skip unused delivery probes for execution-only checks or route required probes through the same recovery boundary and propagate scheduled waits. Exercise an initialized fixture where the first lookup succeeds and a later one is throttled.
**Resolution:** Execution-only private inspections skip the unused live delivery probes. The initialized checkout test verifies only the injected registration lookup runs. Independent review at c7f77df confirmed the repair. The execution-only fixture confirmed that only the journaled repository lookup runs.

### 34/F-84 [P1] closed - Expired Pi credentials lose the renewal blocker at mission level

**File:** engineering-workflows/builder/pi-model.mjs:68-69, engineering-workflows/mission/private-role.mjs:350-365, engineering-workflows/mission/private-stage.mjs:61-63, engineering-workflows/mission/service.mjs:447-449,755-768
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, security, tests)
**Why it matters:** The Pi fixture confirms that an expired token emits the owner-renewal error. A planning session propagates it as an ordinary worker failure, so the service retries automatically and hides the diagnostic. Implementation, repair and review replace it with generic workspace advice. PR, Complete and regression also replace it with operation-level advice. GitHub access-denial tests do not cover this independent credential. Existing execution confirmation is keyed by configuration and volume name, so a retry can reuse the old smoke receipt without verifying renewed credentials.
**Suggested fix:** Carry a sanitized provider-expiry classification through the session and all role wrappers. Pause for the trusted Pi owner, verify the renewed mount and login before resuming, and test mission status and retry with the existing expired-provider fixture.
**Resolution:** Pi expiry now reaches the mission blocker with safe renewal instructions. A fresh authenticated check must succeed before the exact retry grant. The expired-provider and service fixtures exercise failure and renewal. Independent review at c7f77df confirmed the repair. The Pi model and service fixtures confirmed a sanitized blocker and successful fresh login check before retry.

### 34/F-85 [P1] closed - Lost push and PR creation replies stop automatic reconciliation

**File:** engineering-workflows/builder/delivery.mjs:95-111,162-201, engineering-workflows/mission/private-stage.mjs:61-63, engineering-workflows/mission/service.mjs:558-565
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Let the provider apply a push or PR creation and drop the reply while the supervisor remains alive. The mutation throws, privateStage sets roleBlocked and eligibleTurns skips the mission indefinitely without a client grant. The test at private-delivery.test.mjs:292-297 explicitly calls the helper again after each rejection, bypassing that scheduler. The supervisor never reads the now-visible, unambiguous match on its own, contrary to the automatic recovery goal.
**Suggested fix:** Schedule bounded read-only reconciliation of the saved intent on uncertain transport outcomes. Adopt a single exact match, retain the lease and ambiguity protections, and test disconnected ticks through the real error wrapper with effect counts.
**Resolution:** Uncertain push and PR responses schedule scoped reconciliation through the external budget. Four disconnected ticks produced one branch and one PR with no worker failures or client retries. Independent review at c7f77df confirmed the repair. The disconnected delivery fixture exercised lost push and PR replies through the scheduler with one accepted branch and PR.

### 34/F-86 [P1] closed - A failed teardown loses the owner needed to resume a saved role

**File:** engineering-workflows/mission/pi-planning.mjs:90-101,139-146, engineering-workflows/mission/service.mjs:744-775, engineering-workflows/mission/private-role.mjs:391-416
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, security, tests)
**Why it matters:** Let planning publish the validated result and then let Docker removal fail once. The ordinary failure path retains only earlier cleanupOwners, excluding the producer. The next tick rejects the saved planning session because its owner is absent. Even manual retry cannot fix that mismatch. For PR and Complete, the same failure can leave the credential-bearing provider running while a subsequent retry reuses the saved summary without attempting that owner's cleanup. Regression cleanup failures likewise omit the failed disposable owner.
**Suggested fix:** Persist the current disposable owner on teardown failure and require successful cleanup before replay or replacement. Exercise ordinary cleanup exceptions as well as process death, including a saved planning handoff and delivery summary.
**Resolution:** Failure checkpoints retain the disposable producer and cleanup precedes replay. The authorized retry fixture checks saved summary reuse and planning owner identity. Independent review at c7f77df confirmed the repair. The teardown test retained the producer and replayed the saved summary. Both planning and delivery clean up the prior owner before replay.

### 34/F-87 [P1] closed - An interrupted wait can reclaim a slot before its persisted deadline

**File:** engineering-workflows/mission/recovery-state.mjs:269-291, engineering-workflows/mission/service.mjs:556-565,588-608,744-752
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Stop a delivery tick after a waiting or exhausted read event and cursor are durable but before failed() copies the outcome to the job. Reclaim copies the running job with no externalOperation or deadline. Eligibility consults only that job, immediately claims capacity and replays readiness and earlier delivery calls. Only reaching the original read again reveals the wait or blocker. For a later PR lookup this means real earlier provider calls during backoff and potentially repeated work before a stored intervention. A disconnected restart must recover the wait before dispatch.
**Suggested fix:** Associate the in-flight read with the owned job before dispatch or reconcile outstanding events for the revision during reclaim. Restore the wait or blocker before selecting work. Kill a child after the second operation journals a wait and assert no claim or earlier calls until due.
**Resolution:** Reclaim restores outstanding waits and blockers for the exact stage and revision before queue selection. Both SIGKILL cases leave the slot available. Independent review at c7f77df confirmed the repair. The killed worker tests covered waiting, blocked and preflight outcomes with an empty queue until eligibility.

### 34/F-88 [P1] closed - External recovery status omits which operation failed

**File:** engineering-workflows/mission/service.mjs:176-188,443-451, engineering-workflows/mission/client-access.mjs:66-88, engineering-workflows/mission/recovery-state.mjs:374-390
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** Exhaust a PR lookup or a branch lookup in delivery with the same HTTP 504. Neither the recovery projection nor its history includes an operation identifier or description, and the worker allowlist discards externalOperation. Both show the same generic intervention. Intake also combines readiness and issue events without identifying their scopes. The contract requires exposing the failed operation for an informed retry.
**Suggested fix:** Return a safe operation label with each failure and its historical scope, keeping raw command arguments private. Verify distinct reads in one stage through a fresh MCP client during wait, exhaustion and recovery.
**Resolution:** Fresh MCP clients receive safe operation labels and scoped identifiers during backoff, exhaustion and recovery. Intake labels distinguish readiness and issue checks. Independent review at c7f77df confirmed the repair. The fresh MCP client test distinguished PR and branch operations and retained both histories after recovery.

### 34/F-89 [P2] closed - A maximum-sized delay passes validation but cannot produce a deadline

**File:** engineering-workflows/mission/recovery-state.mjs:10-15,269-275
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** A local Node probe accepted 8640000000000 seconds. Adding the current epoch produced Invalid Date. The next failure would block immediately despite one delay remaining. This requires an extreme trusted override.
**Suggested fix:** Check representability relative to the scheduling epoch before dispatch and cover the boundary with a fixed clock.
**Resolution:** Trusted delays are validated against the scheduling epoch. The fixed clock test covers the largest valid deadline and the next second. Independent review at c7f77df confirmed the repair. The boundary test accepted the largest representable deadline and rejected the next second.

### 34/F-90 [P1] closed - Paginated GitHub reads lose provider retry deadlines

**File:** engineering-workflows/mission/recovery-state.mjs:242-255,329-333 and engineering-workflows/mission/private-delivery.mjs:219-223
**Found:** 2026-12-14 by /audit independent current (scope: current, lenses: quality, tests)
**Why it matters:** The PR list, branch rules and advisory history use gh api --paginate --slurp. The executor suppresses --include for every such call. The classifier can then see only the status in stderr. In an offline CLI fixture at 1000 ms with Retry-After of 60 seconds, the PR list scheduled a 429 retry at 11000 ms instead of 61000 ms. A 403 with the same throttle hint became access_denied. The same executor and classifier honored 61000 ms on the nonpaginated call. This violates the provider deadline and confirmed throttling requirements during publication and reconciliation.
**Suggested fix:** Capture the failing page's headers while preserving the successful slurped JSON shape. Exercise a first and later page failure with 403, 429 and a reset deadline. Verify no early dispatch after restart.
**Resolution:** Paginated reads include headers and strip them from successful page arrays. First and later page failures use their own throttle and reset headers. Restart tests block early dispatch. The installed gh CLI reproduced both successful pagination and throttled second pages against a local HTTPS fixture. Independent review at b8c2238 confirmed that the failing page determines the deadline, successful arrays retain their JSON shape and the restarted process makes no early request.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** b8c22382b355b1f84a53ff95c78b114e6c3884a7
**Base commit:** 6890fcab10a4613cc9e48e8bc9d73647d3053814
**Base ref:** main
**Spec hash:** 51af822ccf1a1e1e88d7adb7f6eeec54c78873a6c22482d6850dff59c53f2c4f
**Prepared by:** codex
**Builder model:** gpt-6.3-astra
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-14T18:21:23.150443+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.3-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-14T18:24:17.459Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git diff --check main...HEAD` passed.
- `EW_VERIFY_BASE=6890fcab bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/mission/{recovery-state,process-lock,mission-mcp,project-registration}.test.mjs` passed all 56 tests with zero skips.

## Evidence

- Verified the target, main merge base, raw spec digest and worktree. Reviewed all 37 changed paths across the 16 steps, including builder helpers, mission service, role recovery, delivery, tests and documentation. Excluded the two review records from code scope.
- Traced ownership and approval checks, retained workspaces and outputs, external effects and retry budgets, authorized MCP status and polling costs. Read the disposable Docker and provider evidence in docs/feature-34-acceptance.md.
- First and later page 403 and 429 fixtures preserved the failing response's delay and reset, rejected dispatch one millisecond early across process restart and parsed both successful pages.

## Findings

- F-90 closed. No new findings or outstanding P0 or P1 issues.
- F-91 and F-92 remain open at P2.

## Remaining risk

- Project overview queue positions can include waiting intake. After a failure, status can reread all later successful polls.
- The offline gate leaves opt-in Docker and supervisor qualification to the recorded acceptance runs. This review did not repeat them or use live GitHub or Windows. Windows restart qualification belongs to feature 36.
