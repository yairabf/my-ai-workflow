# Feature: Durable intake and client access

**From build-plan:** feature 28
**Build attempt:** 1
**Status:** verified
**Branch:** feature/durable-intake-and-client-access

## Goal

A client can submit an existing issue or a plain-language task, receive a durable mission ID and disconnect. After a service restart, a fresh authorized client can find the mission, read its evidence and act on its current decision. Acknowledgement transfers responsibility for the accepted request to the supervised service.

## In scope

Extend the registered MCP service with durable admission, replay, mission lookup and listing, mission-bound artifact reads and scoped decisions. Support existing histories and clients. Preserve one active mission per project, including the interval between acknowledgement and ticket association. Exercise AT-06 and AT-07 using the existing file-backed store and a copy of Feature 27 state.

## Out of scope

Feature 33 owns multiple active missions and overlapping execution. Feature 34 owns general worker crash recovery beyond the intake and decision consistency required here. Project initialization, new delivery authority, changes to the original pilot state, deployment and release are separate work.

## Build loop

Use feature-level review and disabled checkpoint commits. Run focused checks after each step. Run repository Verify and independent review of the persisted-data and authorization changes before completion. The work-level commit belongs to /complete.

## Build steps

- [x] **Reserve and acknowledge admission.** Reuse the existing request fingerprint, admission and atomic publication helpers. Validate caller, project, input and admission eligibility before accepting. Persist the immutable normalized request, its scoped key, assigned mission ID and recoverable initial state before acknowledging or contacting GitHub or Pi. Resolve a matching replay before treating the occupied slot as a conflict. **Done when** two independent submitting processes racing with the same key and payload receive one mission identity; changed content conflicts, and another ticket receives the existing active_mission response. Hold the tracker unavailable and demonstrate that an admitted client can still receive its acknowledgement and exit.
- [x] **Resume accepted intake on the builder.** The supervisor must discover an acknowledged reservation even before a legacy job exists. Verify an existing issue belongs to the registered repository. For an authorized plain-language request, reuse the issue-creation intent, correlation marker and reconciliation path. Persist the verified issue and legacy job association before advancing. **Done when** restart tests interrupt immediately after acknowledgement, after GitHub accepts creation but before the local receipt, and after association but before the next tick. Each resumes the same mission without client resubmission, produces one job and creates at most one issue. Existing-issue intake creates zero issues. An uncertain result that cannot be reconciled remains visibly blocked.
- [x] **Expose scoped status and listing, including legacy missions.** Extend mission_status and add list_missions to the advertised service schema. Resolve the authenticated project's registration before interpreting selectors. Expose stage and update-time filtering, a stable ID for each mission and the known issue/job association. Preserve repository/issue queries and unambiguous legacy requests. Require an explicit selector for ambiguous singleton lookup. **Done when** separate client processes can discover and read accepted, waiting and historical missions before and after restart, see an empty list where appropriate, and cannot select a mission in another project. A copied legacy mission returns the same mission ID on each read and retains its pending plan, revision and job ID.
- [x] **Read mission artifacts by identity.** Add get_mission_artifact for authorized plan, brief, handoff, test, review and delivery evidence. Prove that the requested artifact belongs to an authorized revision of the selected mission before resolving its content-addressed file. Return the artifact identity, revision, digest and verified content. **Done when** a client verifies the returned plan digest and can read authorized historical evidence; an unrelated mission's valid artifact ID, an arbitrary path, a missing artifact and a corrupt artifact all fail without returning bytes. Apply the same authorization to embedded status evidence and mission resource updates.
- [x] **Apply decisions exactly once under current authority.** Preserve the contracts of approve_plan, approve_merge, retry_mission, continue_repair and resolve_advisory. Resolve the selected mission and recheck caller permission, applicable project grant, current revision and the operation's plan, head, failure or evidence identity at the transition. Preserve adapter restrictions, manual gates and prior dispositions. **Done when** concurrent or repeated decisions yield at most one authorized effect, stale inputs return a scoped conflict with the current revision, and revoked, read-only, submit-only or cross-project callers cannot change state. Exercise manual approval and advance grants, including revocation between submission and decision.
- [x] **Prove reconnect and compatibility through MCP.** Close the submitting stdio client, restart the service at the intake boundaries above, reconnect independently, list the mission, retrieve status and evidence, and exercise permitted and denied decisions. Include polling and mission-scoped resource updates where supported. **Done when** AT-06/07 pass, legacy tools and local --state callers retain their existing behavior, the copied Feature 27 pending decision is retrievable, the original state is intact, and repository Verify passes.

- [x] **Repair audit findings F-43 through F-46.** Reserve existing tickets until the supervisor verifies them. Preserve the active-slot response after an uncertain tracker POST. Return scoped stale conflicts for superseded retry, repair and advisory evidence. Build a shared polling catalog and check current permission before each notification. Verify rejected-ticket release, outage recovery, stale and malformed decisions, competing submission after response loss and catalog reads per cycle.

- [x] **Repair audit findings F-47 and F-48.** Verify that a connected MCP client receives structured denial for revoked operations and a protocol error for unknown names. Interrupt catalog and artifact reads on an active subscription and observe subsequent updates on the same connection after both recover.

- [x] **Repair audit findings F-49 and F-50.** Interrupt the registered tracker before the first POST, restore it, and verify one issue and job on the original mission. Generate a worker filesystem error and verify that tool and resource status retain the failure ID and revision while the raw path is available only in operator storage.

- [x] **Repair F-51.** Observe exact merge approval from a fresh client and an existing subscription before any supervisor tick. Include the decision time in filtered listing and prompt again for changed evidence.

- [x] **Repair F-52.** Match admissions by starting revision and submission digest during catalog traversal. Verify one starting-revision metadata read when listing a mission with a later revision.

## Files / areas

- engineering-workflows/mission-mcp.mjs owns MCP schemas on the wire, authenticated endpoint selection, resources and notifications. engineering-workflows/mission/service.mjs owns registered tool dispatch, status, decisions and supervised ticks; engineering-workflows/mission-service.mjs runs supervision.
- engineering-workflows/mission/start-issue.mjs and store.mjs own request replay, tracker reconciliation and durable storage. Reuse controller.mjs, transitions.mjs, approval-settings.mjs and tools.mjs for existing revision, decision and compatibility behavior.
- Extend the existing mission service and MCP tests and the registered-service contract in engineering-workflows/mission/README.md. Keep changes to the registered service reachable through its normal entry point.

## Data / contracts

- Scope the idempotency key to the immutable registered project ID and requestId. Compare the normalized issue selection, Markdown, optional conversationId and any supported execution overrides. Persist a service-generated opaque mission ID as a nonempty string, unique within its authorized project, independently of ticket creation and legacy job allocation. Bind the ID to the request once using atomic file-backed writes. Acknowledgement returns missionId, requestId, current state and known associations; an association still being established must be distinguishable from failure. Preserve existing response fields and their established meanings.
- A replay returns the original identity and submission association. Current status may have advanced. A different request cannot take an occupied admission slot or create a second active job for the same ticket. Reject conflicting selectors. Surface denied, invalid, stale, missing and unexpected-error outcomes through the existing MCP result conventions without disclosing foreign records or host paths.
- Derive legacy identity from durable registration and mission identity or persist a race-safe mapping. Never allocate a fresh ID merely because the service restarted. Historical revisions may share an issue; bind identity to the particular mission. Keep approval files, revision history and artifact bytes intact.
- Derive capabilities from the trusted connection and registration. Distinguish read, submit, decision and operator authority. Revalidate every status, list, artifact, subscription and decision operation, including access after a grant changes. Request text, possession of an ID and a previous successful lookup confer no authority.
- Status distinguishes admitted work, observed worker activity, role verdict, pending decision, blocker, next action and verification. Preserve branch, candidate, PR, CI, review, regression, delivery and merge evidence when known. Report known update and heartbeat times accurately and identify unavailable worker evidence. Clients can recover through polling after missing notifications.

## Testing

Use disposable state, controlled GitHub responses, independent MCP processes and deterministic interruption points. Count tracker creates, jobs and decision transitions as well as checking returned IDs. Exercise negative authorization with two projects and with distinct missions in one project. Use a separate copy of Feature 27 mission and approval state; compare its legacy job ID, pending decision revision, plan bytes and digest across reads and restarts. Keep the original pilot disconnected from test writes. Run focused Node tests plus bash .github/scripts/engineering-verify. Planning baseline Verify passed.

## Notes for the AI

The current submission path already fingerprints requests and reconciles uncertain issue creation. Its acknowledgement follows ticket and job creation. Move the acknowledgement boundary while retaining the existing recovery evidence. Use the tracked runner PRD in docs/ai_workflow_autonomous_runner_prd.md, especially FR-04, FR-08 and AT-06/07. Do not open a live pilot issue or approve its plan to demonstrate this feature.


## Acceptance evidence

- Two independent MCP processes raced the same plain-language request. Both received one mission ID, exactly one acknowledgement was new, and the competing task received `active_mission`.
- The submitting process exited before tracker contact. A fresh supervisor tick encountered a lost response after the fixture tracker created issue 19. A second process reconciled the marker. Fresh clients recovered job `42-19-1` with one recorded POST.
- Existing-issue intake retains its mission ID across a tracker outage. It acknowledges with a null job ID, and the supervisor allocates the job after ticket verification. Definitive rejection releases the slot. Historical and current missions sharing a ticket remained separately addressable.
- Read, subscription and decision requests from an already-connected client failed after registration revocation. After an advance grant was revoked, two authorized clients raced the exact human plan decision on disposable state. One revision advanced and the stale replay reported the current revision.
- Artifact tests covered foreign mission and revision, invalid paths, corrupted content and SHA-256. The Windows pilot state was transferred read-only to a private local copy. Separate MCP processes recovered legacy job `1469162222-6-1`, mission `m-1d7c8b53942e5406d5682e87049e47d3337701b338493dcd9e193bfdd272828b`, revision 4 and its pending plan. The returned Markdown hashed to `521ddd9d3556dea53382a5cb6e82467c5f96bb968ef3be25db0ed186eed5f546`. No decision was sent to the pilot.

Repository Verify passed. The focused service and MCP run passed 32 tests, the additional separate-supervisor recovery test passed, and the opt-in Docker integration passed all 10 tests.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":13135,"specSha256":"d4c806b4596e82ca1b76112b47af2da55ccf407041fb43d7f7c35d5e523cdb02","branch":"refs/heads/feature/durable-intake-and-client-access","head":"7054c67e41d120f1fedb346b520b546847b4d77a","baseRef":"refs/heads/main","baseCommit":"ef93d52be1dd4b858b35279279e760ddfc8d6ede","sourceTree":"3fd018c7a4ca46f2fee20b10f37d857645a5ee9b","landing":"local-merge","absentOptional":[]} -->

## Findings

### 28/F-43 [P1] closed - Existing issues receive a job before the builder verifies the ticket

**File:** engineering-workflows/mission/client-access.mjs:148
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Submitting an existing issue calls startMission immediately and returns its job ID. The worker checks the tracker later in preparation. The new service test confirms a failed verification leaves an active preparation job. A nonexistent issue or PR can therefore occupy the registered project's sole job and enter normal worker retries. The spec requires the supervisor to establish the verified issue association before advancing.
**Suggested fix:** Keep the durable reservation through verification. Associate the job once the supervisor confirms the issue, and preserve the request identity on replay. Test a definitively invalid issue, tracker unavailability and recovery through the registered MCP endpoint.
**Resolution:** Registered submission now returns the reservation. Supervisor verification precedes job allocation, a rejected issue releases admission, and a tracker outage preserves the original mission for recovery. Exercised through MCP and independent supervisor processes. Verified supervisor verification before allocation, outage recovery and release after rejection.

### 28/F-44 [P1] closed - Several superseded decisions report an input error instead of a stale decision

**File:** engineering-workflows/mission/client-access.mjs:208
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** A worker can acquire a new failure ID at the same mission revision. A reconnecting client's previous failure ID passes the revision check and then receives invalid_input from retry_mission. The adapter translates only the merge diagnostic. Superseded repair or advisory evidence also takes an invalid_input path. Clients relying on the specified scoped stale conflict cannot distinguish obsolete evidence from malformed arguments.
**Suggested fix:** Distinguish stale decision identity at each decision handler from malformed payloads, return stale_revision with the selected mission's revision, and cover same-revision changes of failure and decision evidence.
**Resolution:** The decision handlers distinguish obsolete evidence from malformed arguments. Registered MCP tests assert stale_revision and currentRevision for all three operations and invalid_input for malformed requests. Verified stale failure, repair and advisory responses include the selected revision.

### 28/F-45 [P2] closed - Each resource subscription reparses the entire mission history on every poll

**File:** engineering-workflows/mission-mcp.mjs:43
**Found:** 2026-12-12 by /audit (scope: current; lens: performance)
**Why it matters:** Every two seconds each subscribed resource calls clientCall, which synchronously reads the admissions and parses every revision in catalog. Subscribing to multiple advertised historical missions repeats the same filesystem work even when none has changed. The synchronous timer shares the stdio request loop.
**Suggested fix:** Resolve the authenticated registration and build one catalog per polling cycle, then evaluate its subscribed records. Recheck permission before delivering notifications.
**Resolution:** A polling cycle shares one catalog among subscriptions and checks current read authority before each notification. The focused filesystem-read test observed one admission read for two selectors. Verified a polling cycle shares one catalog and rechecks the read capability before sending.

### 28/F-46 [P1] closed - The occupied-slot response changes after tracker creation starts

**File:** engineering-workflows/mission/start-issue.mjs:149
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** After the tracker loses the creation response, its persisted intent makes a competing registered submit return admission_pending rather than the promised active_mission. A disposable reservation, failed tracker call and second request reproduced this before any job existed. The competing-client test covers only the interval before tracker contact.
**Suggested fix:** Return the registered active_mission conflict consistently while the admitted request owns the slot. Keep legacy diagnostics for legacy callers and test the interval after the creation intent appears.
**Resolution:** Occupied reservations and outstanding issue intents now report active_mission to competing registered clients. The lost-response MCP test submits the competing request between supervisor ticks. Verified a competing request receives active_mission between the uncertain POST and reconciliation.

### 28/F-47 [P1] closed - A revoked tool capability is reported as an unknown tool

**File:** engineering-workflows/mission-mcp.mjs:103
**Found:** 2026-12-13 by /audit independent current (lenses: quality, security, tests)
**Why it matters:** A registered submit-only client calling mission_status and the same client calling a nonexistent tool both receive JSON-RPC -32602, Unknown tool. The filtered discovery lookup runs before the tool handler can return its scoped denied outcome. Clients that lose permission cannot distinguish a revoked capability from a malformed call, contrary to the specified MCP error contract. Authorization still prevents the read.
**Suggested fix:** Retain filtered discovery and route calls to known registered operations through the capability check. Return a structured denied error for revoked access and keep the protocol error for unknown names. Assert both responses on the wire.
**Resolution:** Dispatch recognizes registered operations before applying the current capability check. The wire test distinguishes structured denied from JSON-RPC -32602 Unknown tool on the same connection. Discovery remains permission-filtered.

### 28/F-48 [P2] closed - Subscriptions silently disappear after transient status-read failures

**File:** engineering-workflows/mission-mcp.mjs:45
**Found:** 2026-12-13 by /audit independent current (lenses: quality, tests)
**Why it matters:** A failed catalog read clears all subscriptions. A failed status read deletes its subscription. A connected client that subscribed successfully receives no notification when a temporary filesystem read problem resolves and the mission subsequently advances. The server gives the client no indication that it must subscribe again.
**Suggested fix:** Remove subscriptions upon confirmed revocation, explicit unsubscription or an invalid binding. Skip the current notification on temporary errors and retry at the next poll with fresh authorization. Cover a successful subscription, transient read failure, recovery and subsequent notification on the same connection.
**Resolution:** Polling retains subscriptions and their last delivered revision after transient failures. A connected client observed the next update after both catalog corruption and a temporary unreadable artifact without resubscribing. Polling revalidates authority before delivery and removes subscriptions on confirmed denial.

### 28/F-49 [P1] closed - A temporary tracker outage permanently rejects an acknowledged task

**File:** engineering-workflows/mission/service.mjs:303 and engineering-workflows/mission/start-issue.mjs:53
**Found:** 2026-12-13 by /audit independent current (lenses: quality, tests)
**Why it matters:** A failed repository GET before the first issue POST becomes IssueCreationRejected. The persisted rejection excludes the acknowledged reservation from every later supervisor tick. With a disposable tracker unavailable for the first tick and available for the next, the mission stayed blocked with no job and instructed its client to submit a new request ID. The client may already have disconnected.
**Suggested fix:** Verify repository availability before publishing the creation intent for a supervised plain-language request. Preserve definitive identity rejection and uncertain POST reconciliation. Exercise a transient preflight outage followed by recovery on the original mission with one POST and one job.
**Resolution:** Repository verification now precedes durable creation intent. The supervisor regression exercised a failed GET, a successful next tick and a client replay. It observed one POST and one job on the original mission.

### 28/F-50 [P1] closed - Registered mission status returns unsanitized worker diagnostics

**File:** engineering-workflows/mission/service.mjs:255 and engineering-workflows/mission/service.mjs:335
**Found:** 2026-12-13 by /audit independent current (lenses: security, quality, tests)
**Why it matters:** The registered status response includes the entire job checkpoint. On worker failure the checkpoint stores raw child stderr or the exception message, including absolute host paths in ordinary filesystem errors. The response can also carry the same text through blocker, pendingNotification, or lastFailure. This violates the active spec’s host-path disclosure boundary for client outcomes.
**Suggested fix:** Keep raw diagnostics in the operator-owned store. Project safe failure information, revision and failure ID into the registered status fields and resource response. Cover a worker filesystem error containing a fixture-only absolute path across returning fields.
**Resolution:** Registered status projects worker fields and uses a client-safe description for failure text, blocker, notification and lastFailure. Tool and resource tests retained the failure ID and revision and found the fixture path only in operator diagnostics.

### 28/F-51 [P1] closed - Reconnecting clients see an already approved merge as pending

**File:** engineering-workflows/mission/service.mjs:217 and engineering-workflows/mission/client-access.mjs:82
**Found:** 2026-12-13 by /audit independent current (lenses: quality, tests)
**Why it matters:** Approval persists an evidence-specific disposition without advancing the mission revision. Until the supervisor completes the merge, every reconnect recomputes the same merge summary and publishes it as a pending human decision. A second client is prompted to authorize a decision already taken. The list update timestamp uses only mission and job checkpoint modification times, so a client filtering for updates can also miss that decision. The existing manual merge test confirms that the disposition is immediately readable by the builder and that changed policy invalidates it. It does not check the client status between approval and the next tick.
**Suggested fix:** Use the existing exact-evidence manual merge disposition to distinguish an approved merge awaiting the builder from a pending decision. Include the disposition time in the mission update and test status, subscription and filtered listing from a fresh client after approval and before the next tick, including changed evidence that requires a new decision.
**Resolution:** Registered status checks the saved decision against the current evidence and revision. The approval clears the human prompt and contributes its timestamp to mission updates. A wire test verified reconnect, an existing subscription and updatedSince filtering before any supervisor tick. An identical replay preserved the timestamp, and a policy change prompted a new decision at the same revision. Independent review confirmed exact-evidence lookup and the passing pre-dispatch MCP subscription, reconnect and filtered-list test.

### 28/F-52 [P3] closed - Catalog reads each associated starting revision twice

**File:** engineering-workflows/mission/client-access.mjs:73
**Found:** 2026-12-13 by /audit independent current (lens: performance)
**Why it matters:** Every catalog refresh linearly searches the revision array and reads the starting revision for each associated admission, then reads that same metadata again in the revision loop. Subscribers repeat this work every two seconds.
**Suggested fix:** Group admission attempts by starting revision, then match the submission digest during the existing revision traversal. Keep the match per admission so rejected requests remain separately visible.
**Resolution:** The catalog indexes admission attempts by starting revision and submission digest and matches them while reading the revision history. A filesystem-read counter observed one read of the starting revision and the expected identity at revision 2. Large-history latency was not measured. Independent review confirmed the digest match in the single revision traversal and reran the passing metadata-read counter test.

## Independent review

**Status:** passed
**Target commit:** 7054c67e41d120f1fedb346b520b546847b4d77a
**Base commit:** ef93d52be1dd4b858b35279279e760ddfc8d6ede
**Base ref:** main
**Spec hash:** d4c806b4596e82ca1b76112b47af2da55ccf407041fb43d7f7c35d5e523cdb02
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-12T22:39:26.212630+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-12T22:45:31.622806+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git diff --check main...HEAD` passed.
- `node --test engineering-workflows/mission/mission-mcp.test.mjs engineering-workflows/mission/service.test.mjs` passed all 39 tests.
- `EW_VERIFY_BASE=ef93d52be1dd4b858b35279279e760ddfc8d6ede bash .github/scripts/engineering-verify` passed.

## Evidence

- Verified the local main merge base, target SHA and tracked spec hash. Reviewed the complete committed feature delta, including the MCP transport, registration, client access, intake, store, merge decisions, docs and tests.
- The catalog matches the admission digest at its starting revision during the descending metadata traversal. The read counter and mission identity assertions both passed with a newer revision present.
- Disposable tests exercised independent clients, interrupted intake, tracker response loss, historical evidence checks, permission changes, concurrent decisions, subscription recovery and merge approval before supervisor dispatch.
- Local review followed the project standards for persisted records, documented commands and normal entry points. The focused run had zero skips or placeholders.

## Findings

- F-52 closed. No new findings.

## Remaining risk

- Large-history latency was not measured. The opt-in Docker run and copied pilot verification are builder evidence from the spec. This review used local fixtures and offline acceptance.

## Try it now

On a Feature 28 registered endpoint pointed at the Feature 27 state copy, call `mission_status` for repository `yairabf/engineering-workflows-pilot` and issue 6. Use its mission ID in a fresh client to retrieve the same pending plan at revision 4.
