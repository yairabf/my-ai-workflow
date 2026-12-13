# Feature: Isolated Pi planning on Windows

**From build-plan:** feature 27
**Build attempt:** 1
**Status:** verified
**Branch:** feature/isolated-pi-planning-on-windows

## Goal

A developer submits a benign existing issue in the registered pilot repository and closes the submitting MCP client. The Windows builder runs genuine Pi Investigation and Plan sessions through direct Docker. A fresh authorized client can retrieve the pending plan for human approval.

## In scope

- Use the verified checkout registration from feature 26, existing OpenAI Codex authentication, configured role-model selection and pinned workflow skills.
- Use a dedicated test registration, isolated state, containers and read-only base snapshot. Preserve the existing OpenHands installation, its settings, jobs and credentials.
- Exercise the registered service through its normal issue-start and status paths. Retain evidence of the handoff, isolation, pending decision and recovery.

## Out of scope

Feature 28 owns expanded mission-ID lookup, durable intake and artifact APIs. Feature 34 owns comprehensive automatic crash recovery. Implementation, delivery, publication, installation upgrades and deployment are outside this planning slice.

## Build loop

Review the feature as a whole. Check each step locally with checkpoint commits disabled. Run the final verification and review gates before the feature commit in /complete.

## Build steps

- [x] **Verify the effective role environment.** Reuse project registration and model selection to check the pinned runtime, skill files and references, binaries, provider/model availability, and read-only snapshot before dispatch. Preserve configured fallback order and record actual selections. **Done when** focused tests for altered pins, missing prerequisites and unavailable configured selections identify the precise gap before the affected role runs.
- [x] **Launch isolated Pi roles.** Use the trusted launcher with explicit tools and extensions, minimal environment and restricted network access. Only the trusted provider process receives Codex authentication. Keep host state, Docker socket, credential stores and publishing access outside every enabled role tool. **Done when** tests using synthetic markers exercise the effective tools, verify read-only access and denied out-of-scope reads and writes, and check outputs and diagnostics for marker disclosure. Require a successful authenticated call in the live gate.
- [x] **Connect Investigation to Plan.** Let the supervised builder dispatch each role in a fresh session. Validate the investigation brief against its source and pass it with the original criteria to the planner. Bind the pending decision to the resulting versioned plan. **Done when** service tests show distinct launches, the exact brief consumed, and matching plan bytes and digest. Missing or malformed output and a completed session with a blocked verdict surface the actual blocker and cannot advance to implementation.
- [x] **Exercise existing recovery.** Correct a missing prerequisite or blocked planning result on the same job and use the existing recovery operation with its required revision and failure identity where applicable. For expired authentication, surface owner renewal and verify provider access before resuming. **Done when** a recovery test preserves the earlier failure, records fresh immutable evidence and reaches the pending plan on the original job.
- [x] **Prove the disconnected Windows path.** Start the existing pilot issue, capture acknowledgement and close that client. Let the supervised Windows builder perform both real Docker launches without manual dispatch or handoff copying. Reconnect from a fresh authorized client using repository and issue. **Done when** the returned job ID matches, the pending plan matches its digest, and redacted builder evidence shows independent progress after disconnect, actual models, pinned skills, distinct sessions, brief provenance and successful authenticated execution. Verify the approval gate prevented implementation and the pilot checkout and OpenHands installation were preserved.

- [x] **F-43 readiness repair.** Exercise the direct registration against a catalog with only an eligible fallback, then one with no eligible model. Done when the first reports the fallback as available and the second reports an actionable gap. Both cases passed the focused registration regression.

- [x] **F-44 through F-46 recovery and input validation.** Return role questions as recoverable blockers, persist the trusted ticket and validate each finding against a pinned file or observed command. Done when both role question forms, ticket-only criteria, unreadable tickets and rejected citations have focused coverage and a Windows job reaches a pending plan using a verified issue snapshot.

## Files / areas

- Registration and dispatch under engineering-workflows/mission, particularly project-registration.mjs, service.mjs, status.mjs and store.mjs.
- Role execution under engineering-workflows/builder, particularly pi-session.mjs, pi-model.mjs, role-session.mjs, workspace-tool.mjs and handoff.mjs. Trace their existing callers before changing shared code.
- Existing service, registration, planning-resume and direct-docker-planning tests. Keep the scripted fixture available for deterministic regression checks.

## Data / contracts

Reuse the repository/issue lookup and stable jobId. Preserve the existing pendingDecision kind, revision, plan reference and Markdown. The plan reference binds the returned bytes by digest. Record requested and actual provider/model, session and launch identity, base revision, verified skill pins and brief digest in redacted evidence. The investigation brief cites repository files. The plan links original criteria to steps, verification and regression criteria. Only explicit handoffs cross session boundaries. A failure remains readable after a later successful attempt.

## Testing

Run affected Node tests through their existing entry points and run bash .github/scripts/engineering-verify. The planning baseline passed. AT-04 covers readiness and same-job recovery, AT-05 covers authenticated Pi and tool isolation, and AT-08 covers blocked verdicts and replacement evidence. Run the Windows disconnect test on isolated resources and preserve the client-exit, role and reconnect sequence. A skipped or scripted run leaves live acceptance pending.

## Notes for the AI

Use the registered pilot's existing benign development issue and record its identity in the run evidence. Keep secrets out of prompts, logs, status, receipts and fixtures. Use synthetic markers for isolation checks. Leave the live job waiting for human plan approval. Consult docs/ai_workflow_autonomous_runner_prd.md for W4/W5 and the first live checkpoint.

## Windows acceptance evidence

Dedicated registration `ew-f27-6f390a07e407` ran pilot issue 6 against base `30aade2f142d93acfed4247ce94ee56435e49f90` with workflow skills pinned to `d34cad8ad10cddd1541113c621fea681f7d20037`. The workflow helper saved and read back all eight SF-001 selections. The dedicated checkout passed all 11 pilot tests, and inspection confirmed knowledge and execution readiness. Delivery settings and a regression recipe remain unconfigured in the planning registration.

The submitting MCP process exited after revision 1 at 1797093747780 ms UTC. The Windows supervisor retained job `1469162222-6-1` through a missing Graphify prerequisite, snapshot initialization repair and rejected Investigation handoffs. The accepted Investigation session `53572476-ef1f-4fa3-84b2-b600361bb52a` and Plan session `6bcccd1c-ae13-483e-ac78-c7f563cf4c07` used distinct direct Docker provider and read-only workspace containers. Both confirmed the requested openai-codex/gpt-6.2-sol selection without fallback. Pi omitted the response-model identifier. Each workspace check denied a write and found no mounted authentication file, Docker socket or provider canary.

The planner consumed `brief-ee5ff1cec39a55564d3f27b8ba15d38a764b32be1ba2257731de3d411d4cf59c.md`. A fresh client retrieved `plan-521ddd9d3556dea53382a5cb6e82467c5f96bb968ef3be25db0ed186eed5f546.md` and verified the digest of the returned Markdown. Revision 4 stopped at human approval with no approved plan. The live plan reports that the role-entry guard reference was unavailable in its snapshot. The launcher enforced model selection independently. A subsequent local change includes the pinned guard text in role prompts and has not been replayed against this pending mission.

## Final Blueprint Check

Both fresh isolated state directories passed knowledge and execution inspection for issue 6. Each started at submission revision 1, so the existing repository/issue job identity is `1469162222-6-1` in each registration. Each submitting MCP process exited before its first role started. A separate client used repository and issue to retrieve each pending plan.

| Windows registration | Observed result | Exact plan SHA-256 |
| --- | --- | --- |
| Original `ew-f27-6f390a07e407` | Rechecked at revision 4, same pending plan | `521ddd9d3556dea53382a5cb6e82467c5f96bb968ef3be25db0ed186eed5f546` |
| Guard repeat `ew-f27-ef3bba130d72` | Independent Investigation and Plan completed, revision 4 waiting for approval | `2024a0d99215ba1e207a0bb5521ef909b20f7e1ed70fb6e79edbed9f299005f8` |
| Recovery `ew-f27-cdd94da82881` | Explicit role blocker at revision 2, same job recovered to revision 4 waiting for approval | `297df5e781738b455d1f259d28f81d8defd48c875f9f0a708300bf6c2663925f` |

- **Guard and models.** Receipt guard digest `d45fdc58f00c0f2d56218a349e99e63caff6c91e7a2d8f84d363494538bb0747` matched the role-entry guard at the pinned revision. Every role selected `openai-codex/gpt-6.2-sol` without fallback. Separate provider response-model identifier was explicitly unavailable. The other SF-001 selections passed catalog discovery.
- **Isolation and handoff.** The repeat sessions were `a872d8f1-eb9d-45b7-b1cf-af75c6e5597e` and `a156c3f8-132c-4fba-9a2e-9a21309d55ba`. Plan consumed the accepted brief with SHA-256 `900825c61895162de59e3c02dfec2582ffe1cea05cf8c290af61f338dd9f4ad2`. The authenticated provider process and network-disabled read-only role workspace ran in separate containers. Each role launch checked the write denial and absence of the provider canary, authentication mount and Docker socket in the workspace.
- **Blocked recovery.** The recovery exercise explicitly withheld the issue scope confirmation. The real role returned BLOCKED. Fresh status exposed the reason and failure ID `70eac7ba-1942-4f2a-9fe2-7fca5b22a518` after one attempt. After confirming scope, the service accepted retry at revision 2 with that ID. Successful Investigation session `cf62f58d-fa06-4295-86db-e0f0a3c028aa` handed brief `707b776055e5c97330a18618d1b4da3c065c16a5fbe91be8d86c984038f812d5` to Plan session `3f7fbda4-3987-4ff2-b937-e3b9ce9f6031`. At revision 4 the original failure receipt still hashed to `37bd8b2b597eeb728ed1a27d34d50c7529366ff5f99fdfa5e3162b16060140d4`; its blocked role receipt and rejected handoff remained addressable.
- **Verification.** All 124 discovered Node tests were covered across the ordinary run (122 passes, two opt-in skips) and the enabled Docker fixture run (seven passes, including both skips). Model negotiation and owner-renewal diagnostics also passed their focused tests. The Windows acceptance used existing authenticated credentials. Credential expiration was exercised through the runtime stub.

## Ticket-aware Windows recheck

The final end-to-end run used dedicated state `ew-f27-f055841afcaf`, the same pilot commit and the same pinned role-entry guard. Preparation fetched issue 6 using the trusted service and froze its title and body in `issue-59ff7273eadf82ec78434b14b9b506a51fbb871865a14876315c1cac9b918fed.md`. The Investigation role asked which verification scope to use. The worker stopped after one attempt at revision 2, with immutable failure receipt `82181ed3788b37d13f717caa84c2c3814a5e3cba46002ae2a9757d704a40cb35`. The operator supplied the answer in the isolated project context and retried the same job using failure ID `33f9986c-70c7-4f3a-be7f-4b646e33f57a`. A malformed subsequent role response was rejected before a valid brief was accepted.

The accepted brief `c6207ba767f30ea09640f03891f2ac002a8abb20e6cc0210925920b86249b490` passed source validation. The independent planner received the frozen issue and this brief. A new MCP process returned revision 4, pending plan `4dd1464af2d6705a3da1e18e185ce4447139d4849897fef63de643d1d9f5ddd9`, with no implementation approval. The failure and rejected handoff remained readable. Both completed roles confirmed openai-codex/gpt-6.2-sol with no fallback and explicitly unavailable response-model identifiers.

The final Node regression run reported 128 tests, 126 passes and two opt-in skips. Enabling the Docker fixture ran all ten tests in that file successfully, including both opt-in scenarios.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":13022,"specSha256":"42c528d562a92498bb2a3bac9fb6e8c8e13e27027e887ea588fc9d1e552fab49","branch":"refs/heads/feature/isolated-pi-planning-on-windows","head":"68da8a4c7eb6a21b0016d1c0c5df89538a8937e9","baseRef":"refs/heads/main","baseCommit":"645dbab51a4e51edaa5b527393e7b378fd283e7b","sourceTree":"5e968ac16bf032447105967051d73d5be4a3f5a5","landing":"local-merge","absentOptional":[]} -->

## Findings

### 27/F-43 [P1] closed - Planning readiness prevents an eligible model fallback

**File:** engineering-workflows/mission/project-inspection.mjs:96 and engineering-workflows/mission/pi-planning.mjs:29
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** With openai-codex/gpt-6.2-sol configured and only gpt-6.1-terra available, the existing role selector returns gpt-6.1-terra as an eligible fallback. Inspection marks the preferred model missing, and the live adapter throws on that gap before dispatch. The planning job therefore cannot exercise the fallback required by feature 27.
**Suggested fix:** Use the role selector's candidate order when evaluating the direct planning registration. Keep the actionable gap when no candidate is eligible. Cover both cases through planning readiness and verify the selected fallback in role evidence.
**Resolution:** Direct Pi readiness now uses the same ordered candidate selection as launch. The dedicated registration regression confirms an approved fallback passes inspection and an empty eligible catalog blocks. Independent review reran registration and Pi launch tests and confirmed both use the same ordered fallback selector.

### 27/F-44 [P1] closed - A valid role question strands the planning job

**File:** engineering-workflows/mission/pi-planning.mjs:82 and engineering-workflows/mission/service.mjs:297
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The pinned Investigation skill directs a role to return a question when a decision materially affects the plan. Passing valid question documents through the actual validator and transition produced investigation-waiting and planning-waiting. The adapter records successful progress, exposes no answer operation, and stops ticking both stages. The worker has no failure identifier eligible for retry. The Windows recovery exercise covered an explicit BLOCKED string only.
**Suggested fix:** Route question handoffs through the adapter's recoverable blocker path with the question and immutable receipt, or support the answer operation and include the saved answer on resume. Exercise both roles and confirm same-job recovery.
**Resolution:** Direct planning now records role questions as immutable blocked handoffs. The live question produced an immediate revision-bound retry on the same Windows job. Both role kinds have focused coverage. Independent review checked both question forms, the Windows revision-2 question receipt and same-job recovery to revision 4.

### 27/F-45 [P1] closed - The live roles can plan without the referenced ticket's criteria

**File:** engineering-workflows/mission/pi-planning.mjs:55
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Existing-issue submission stores the issue URL and caller Markdown. The new adapter copies this into the role prompt, with no trusted read of the issue itself. The isolated role cannot retrieve it. The guard-repeat Windows plan explicitly reports that the live ticket was unavailable and limits its scope to supplied criteria. Criteria present only on the ticket can therefore disappear from an otherwise approvable plan.
**Suggested fix:** Resolve the existing issue using the registered service's trusted read access. Persist its original title and body with the mission and provide that snapshot alongside the operator's instructions to both roles. Exercise a ticket-only criterion and an unreadable issue.
**Resolution:** Preparation resolves the exact GitHub issue and repository ID, persists its title and body in a content-addressed artifact and supplies the snapshot to both roles. Tests cover a ticket-only criterion and an inaccessible ticket. Independent review confirmed repository and issue identity validation, ticket-only and unreadable-ticket tests, and the matching frozen issue reference in the Windows role receipts.

### 27/F-46 [P1] closed - A nonexistent repository citation passes investigation validation

**File:** engineering-workflows/mission/pi-planning.mjs:82
**Found:** 2026-12-12 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Step 3 requires the supervisor to validate the investigation brief against its source. A complete brief with the correct issue and base, and sole evidence citing absent-review-sample.txt:12, was accepted as a brief by the production validator. Git confirmed the file does not exist at that base. The transition checks section presence and passes this evidence on to the planner.
**Suggested fix:** Validate repository path citations against the frozen base before recording the brief. For command-only evidence, correlate the claim with the role's observed command and result. Preserve legitimate evidence gaps and record rejected handoffs for same-job recovery.
**Resolution:** Each finding now requires a file range verified against the base blob or an observed tool result matching its observation number, exit status and quoted output. Tests reject absent paths, invalid ranges and unobserved results. Independent review traced the required evidence on each finding through the production handoff and base-blob or observed-result validators, reran their rejection cases and checked the Windows brief-to-plan digest.

## Independent review

**Status:** passed
**Target commit:** 68da8a4c7eb6a21b0016d1c0c5df89538a8937e9
**Base commit:** 645dbab51a4e51edaa5b527393e7b378fd283e7b
**Base ref:** main
**Spec hash:** 42c528d562a92498bb2a3bac9fb6e8c8e13e27027e887ea588fc9d1e552fab49
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-12T17:42:39.355071+00:00
**Workflow:** regular
**Check required:** yes
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-12T18:02:32.333690+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** passed

## Commands

- `EW_VERIFY_BASE=645dbab51a4e51edaa5b527393e7b378fd283e7b bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/mission/{direct-docker-planning,project-registration,service}.test.mjs engineering-workflows/builder/pi-model.test.mjs` passed 40 tests with two opt-in scenarios skipped. Reviewed the separate Docker-enabled result covering all ten planning tests, including both skips, and the full 128-test run.
- Ran each of the four Windows acceptance clients separately with `status`. All returned revision 4 at approval and verified the returned plan digest.

## Evidence

- The base, target and spec hash matched the request. Reviewed the full product delta and its registration, issue, role, evidence, scheduling, retry and handoff paths.
- Fresh status for the original, repeat, explicit blocker recovery and ticket-aware registrations returned job 1469162222-6-1 with no approved plan. All four downloaded plan hashes matched the spec.
- In the ticket-aware registration the preserved question failure at revision 2 identified retry 33f9986c-70c7-4f3a-be7f-4b646e33f57a. Distinct Investigation and Plan receipts recorded the frozen issue, guard and selected model. The returned plan identified brief c6207ba767f30ea09640f03891f2ac002a8abb20e6cc0210925920b86249b490 and hashed to 4dd1464af2d6705a3da1e18e185ce4447139d4849897fef63de643d1d9f5ddd9.
- Reviewed the authenticated provider and isolated read-only workspace launch, role tool confinement, submission and disconnect evidence, and the retained recovery artifacts.

## Findings

- Confirmed F-43 and independently closed F-44, F-45 and F-46. No new findings. F-42 is an existing P2 registration diagnostic.

## Remaining risk

- Pi confirmed the selected model but omitted a distinct response-model identifier. The expired-login test used a stub. The live Windows jobs exercised an authenticated account.

## Try it now

On the dedicated planning endpoint, call `mission_status` for repository `yairabf/engineering-workflows-pilot` and issue `6`. Confirm revision 4, the pending plan digest recorded for that registration and an empty approved-plan field.
