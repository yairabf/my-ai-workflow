# Feature: Direct Docker planning fixture

**From build-plan:** feature 25
**Build attempt:** 1
**Implementation status:** verified on Mac; independent review pending
**Branch:** feature/direct-docker-planning-fixture

## Goal

Prove the registered mission service can autonomously reach an exact pending plan for one preconfigured disposable existing-issue project while its submitting MCP process is gone, using scripted Investigation and Plan roles in Docker without named Canvas reader, writer or runner services. PRD §9, W1/W5, AT-01 and offline portion of AT-13. This is a planning-only fixture, not live Pi or full Phase 1 acceptance.

## In scope

- Preserve the registered MCP entry point, controller/store and approval semantics; opt into a direct Docker fixture path through trusted test registration only. Legacy registrations and manual paths retain existing behavior.
- Use the local test repository, fixed existing issue, scripted provider/GitHub evidence, a pinned fixture image, separate persistent state and isolated read-only role inputs. Use the actual registered `serve`/`tick` and stdio MCP processes, not an injected `tick` callback alone.
- Record preparation, Investigation and Plan using existing validated handoff contracts; retrieve the exact pending plan after client exit, without authorizing implementation.
- Add opt-in Docker integration coverage, deterministic offline tests and reproduction/cleanup notes. Ordinary Verify must work without Docker.

## Out of scope

Live Pi/provider qualification (27), project registration/initialization (26/29), new admission or artifact APIs (28), implementation/review (30), delivery, OCR/check discovery (31), regression/merge, concurrency, recovery beyond normal existing checkpoint behavior, Windows deployment or changes to existing services. No live GitHub actions, publication, production credentials or npm release. No redesign of controller or new dependencies for hypothetical use.

## Build loop

Implement only after spec approval, on the recorded feature branch in the isolated checkout. Review once for the feature (`stepReview: feature`); checkpoint commits disabled. Run targeted tests per step, Verify and actual Docker fixture before review. Run `/check`, `/audit current` and `/complete` as applicable after review; no publishing or deployment without separate authority. A missing Docker host leaves integration pending, never a pass.

## Build steps

- [x] **1. Freeze the fixture boundary and baseline.** Reuse the established local acceptance helpers and registered transport tests. Define isolated project registration, existing issue and human-required plan policy. Record base, image pin and test host. Add failing focused checks for selection, gate/identity and legacy compatibility. **Done when:** existing tests unchanged in purpose; a legacy registration selects the legacy route, a direct fixture cannot fall back to Canvas, malformed or unsupported configuration fails closed.
- [x] **2. Introduce the smallest trusted execution seam.** Route registered supervision, tick execution and approval-policy reads for the fixture independently of named services. Use existing controller/store transitions, locking, backoff and validated artifacts; do not simulate success by writing raw mission JSON. Script read-only Investigation and Plan in distinct disposable Docker role sessions, with explicit brief handoff and observed identities. Keep fixture code and state separate from project-controlled code. Unsupported subsequent stages remain blocked. **Done when:** an offline advance-grant test exercises repository identity verification with a mismatched or unavailable identity, denies automatic approval, and records zero Canvas accesses and live GitHub operations; unit/service tests validate routing, stage contract and failure reporting; the direct fixture can reach approval using real Docker roles without any operation on legacy runner/reader/writer names.
- [x] **3. Add disconnected-client integration test.** Start a distinct supervised fixture service, submit via actual MCP stdio process, capture job ID and request ID then terminate that client. Hold role progress until observed client exit so disconnect is causally demonstrated. Release the fixture-controlled barrier automatically; never let the test client tick or record stage results. Start an independent MCP process only after the worker reaches approval (observe the durable checkpoint without dispatch). Read status by existing repository/issue lookup and assert original job ID, revision and exact plan filename/content/digest. Replay the identical submission; assert the original submission identity and submission revision, then query mission_status for the latest pending-plan revision and unchanged plan bytes and digest; assert same identity, no extra issue/job or handoff. **Done when:** role trace and durable store show one accepted brief and one pending plan, distinct session/container identities after client exit, matching input/output digests, no writer/reader/runner Canvas commands; repeat with a deliberate prohibited-container reference and prove the guard fails the fixture. Bound waiting and cleanup on all exits.
- [x] **4. Demonstrate the decision boundary and verify.** Leave approval unsent; use fixture instrumentation to observe at least two completed supervised ticks evaluating pending human approval after cooldown; a terminated worker or permanently held lock must fail. Assert stage remains `approval`, revision and exact pending plan unchanged, `activeRole` null, no approved plan, empty candidates/delivery/completion, unchanged base and refs/worktree contents, zero implementation/repair/review/delivery role launches and zero external writes. A forbidden role attempt fails the fixture, not a silent no-op. **Done when:** the evidence contains negative side-effect assertions as well as successful pending status, an intentional failing role path reports a blocker/failure (not approval), failed/skipped Docker evidence is explicit, all fixture-owned processes/containers/workspaces are cleaned and Verify plus targeted regression tests pass.

## Files / areas

| Path | Expected purpose |
| --- | --- |
| `engineering-workflows/mission-service.mjs` | Existing serve uses `docker exec -d config.runner ... flock ... tick`; isolate fixture supervision while preserving legacy semantics. |
| `engineering-workflows/mission/service.mjs` | Registration currently requires runner/writer/reader and `tick` invokes `builder-plan.mjs run`; `registeredPlanDecision` calls registered GitHub adapter. Route only fixture execution and policy evidence through trusted selection. |
| `engineering-workflows/mission/start-issue.mjs` | `registeredGh` currently executes `gh` in configured writer. Reuse existing issue/idempotency and fixture identity/policy evidence, without real GitHub. |
| `engineering-workflows/builder-plan.mjs`, `engineering-workflows/builder/drive.mjs`, `engineering-workflows/builder/role-session.mjs`, `engineering-workflows/builder/stage.mjs` | Existing legacy path inspects named mounts/image, stages pack, locks writer, captures handoffs and runs Pi via named reader. Inspect/reuse contract logic; avoid changing these unless tests demonstrate the need. |
| `engineering-workflows/mission-mcp.mjs`, `engineering-workflows/mission/controller.mjs`, `engineering-workflows/mission/store.mjs`, `engineering-workflows/mission/transitions.mjs` | Existing protocol and durable validated handoffs; prefer no changes. |
| `engineering-workflows/mission/fixtures/mission-fixture.mjs`, `engineering-workflows/mission/fixtures/local-github.mjs` | Reuse offline fixture evidence; extend only necessary local responses. |
| `engineering-workflows/mission/direct-docker-planning.test.mjs` (new), `engineering-workflows/mission/fixtures/direct-docker-planning.mjs` (proposed new fixture helper) | Opt-in integration process harness, scripted role input/output, command audit, cleanup and failure guard. |
| `engineering-workflows/mission/service.test.mjs`, `engineering-workflows/mission/mission-mcp.test.mjs`, `engineering-workflows/mission/local-acceptance.test.mjs`, `engineering-workflows/builder/drive.test.mjs` | Existing regressions and focused offline tests; retain offline acceptance. |
| `engineering-workflows/mission/README.md`, `package.json` | Document test invocation and evidence; stable version increase for eventual package change subject to release review. |

## Data / contracts

Existing `submit_mission` takes repository, issue, markdown and requestId (optional conversationId); identical replay returns the original `jobId` (`projectId-issue-startedRevision`) and revision. Existing `mission_status` returns jobId, stage, `pendingDecision.kind=plan`, revision, content-addressed `plan-<sha256>.md`, markdown and reason, with no active role while awaiting decision. Verify the exact stored bytes and filename digest, not merely heading equality. Use fixture-local policy with no advance grants. Preserve normal revision and artifact validation and existing approval tool semantics; no schema expansion in 25. Record role start/end, session ID, input base SHA, handoff path/hash, revision, result, timestamps and cleanup. No production secrets, Docker socket or writable trusted store in role containers. Mount only fixture inputs read-only with disposable scratch, and reject unintended target access. No network required for fixture roles; fixture image provisioned separately. No direct adapter selection from untrusted mission text.

## Testing

Baseline `bash .github/scripts/engineering-verify` passed on Node 26.7.0, source d34cad8ad10cddd1541113c621fea681f7d20037. Existing `local-acceptance.test.mjs` drives real serviceCall/controller transitions and `tick` with a scripted in-process callback and mocked clock; it tests idempotent issue creation, plan/merge waits, local Git delivery, repairs, regression retry, completion and exact-head evidence. It does not exercise registered server supervision, actual process lifetime, Docker role launch or named Canvas independence. `mission-mcp.test.mjs` already exercises separate protocol processes, replay and status; `service.test.mjs` covers identity, approvals, retry and reconnect, but neither proves detached direct Docker execution.

- Run Verify and `node --test engineering-workflows/mission/service.test.mjs engineering-workflows/mission/mission-mcp.test.mjs engineering-workflows/mission/local-acceptance.test.mjs engineering-workflows/builder/drive.test.mjs` plus new focused tests.
- Proposed opt-in invocation: `EW_DIRECT_DOCKER_TEST=1 node --test engineering-workflows/mission/direct-docker-planning.test.mjs`. Require explicit fixture image pin and documented preflight; no automatic pull or production changes. Default offline run reports skipped Docker integration honestly.
- Local available host: Mac Docker Desktop 4.88.1, Engine 29.7.2 Linux/amd64, context desktop-linux. Repeat on Windows builder for acceptance using separately named disposable resources/registration; Windows availability not independently verified in this planning turn. Mac Docker fixture passed; see verification below.
- Save source SHA, Node/Docker/image versions, job/request ID, client exit and role times, sessions, revision, artifacts/digests, guard log, no-role/no-write checks and cleanup. AT-01 remains broader than Verify; AT-13 full live acceptance is deferred.
- Package inputs under `engineering-workflows/` trigger `.github/scripts/public-release-version.py check BASE_SHA` for a committed change. Current stable 1.3.1; choose next available stable version when implementing and check against actual PR base; test `.github/scripts/pack-engineering-workflows OUTPUT_DIR public` using a fresh external output directory and verify manifest/install locally. Main push may publish npm latest; no such action now.

## Notes for the AI

PR #17 remains open and changes check discovery, delivery and exact-head review receipts. Keep this fixture independent of those files and coordinate overlap in feature 31. Outstanding local acceptance branch is not the base; preserve it and prior IDs. The PRD's `docs/` copy is the planning reference; original supplied `doc/` stays untouched. Use fixture-specific resource names; guard must reject all access to configured legacy containers, including inspect/copy/exec and status policy queries. No operator role starts, handoff copying, mount edits or polling to advance worker. Do not claim a live Pi, Windows restart, real external service or production isolation result from scripted acceptance.

## Verification evidence

Mac job 101-7-1 returned revision 1 on submission and replay. Plan revision 4 retained digest 245b4d3692c693bae8ae9ee9fbdc2f88322f304fffc69c8979139fcaff899fe3. Client exit 1796991498189 preceded Investigation 1796991513579 (container 3caab18f9d36, session 9efde84f-8043-491f-8194-ba1bdf8815f3) and Plan 1796991524351 (container a9cf04e95453, session e1098d49-625c-4ed8-b024-5c6b64b6c5ca). Two completed approval ticks after cooldown: 1796991535025 and 1796991540147 (Unix milliseconds). Both containers removed. Verify passed, targeted regressions 48/48, focused offline checks 3/3. Local 1.3.2 archive installed offline. Windows repeat pending.

Review repairs verified on Mac. The Docker suite passed six checks, including denial of a forbidden reference inside a named role launch, an intentional failed Plan with container cleanup, and an already exited worker.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":13520,"specSha256":"d0659aa071be27bba8434172bff94378ca1aebc9349d473d91b2fc380e322cab","branch":"refs/heads/feature/direct-docker-planning-fixture","head":"30d22a861d924df893121f1a9a0666a81498cdcf","baseRef":"refs/heads/main","baseCommit":"d34cad8ad10cddd1541113c621fea681f7d20037","sourceTree":"808e15d0b75764cf3646a619906c7dbbcbf4b381","landing":"local-merge","absentOptional":[]} -->

## Findings

### 25/F-38 [P1] closed - Docker guard forwards prohibited references inside permitted role runs

**File:** engineering-workflows/mission/direct-docker-planning.test.mjs:56
**Found:** 2026-12-11 by /audit independent current (lenses: security, tests)
**Why it matters:** The guard authorizes every run with a fixture-shaped name. Extra arguments can reference another container, and the trace retains only name and timestamp. The negative check exercises a standalone inspect command, leaving the required guard for prohibited references during an otherwise valid launch untested.
**Suggested fix:** Validate the allowed role invocation, including its mounts, and exercise an otherwise valid launch containing a prohibited reference. Reject it before Docker is called.
**Resolution:** The strict Docker argument allowlist rejected the modified role launch before dispatch. Independently verified on 24af9e2.

### 25/F-39 [P1] closed - Failure coverage stops before the first Docker role

**File:** engineering-workflows/mission/direct-docker-planning.test.mjs:149
**Found:** 2026-12-11 by /audit independent current (lens: tests)
**Why it matters:** The negative case fails git rev-parse during preparation. It cannot verify the specified failed role reports a worker failure, leaves approval pending or absent as appropriate, and cleans up its resources. Container removal is asserted only on the happy path.
**Suggested fix:** Run the existing fixture with a valid Git checkout and a README that makes the Plan role exit unsuccessfully. Check the durable failure, absence of approval and cleanup of owned processes and containers.
**Resolution:** A real failed Plan persisted one failure, created no plan and removed both containers. Independently verified on 24af9e2.

### 25/F-40 [P2] closed - Cleanup can lose the worker close event

**File:** engineering-workflows/mission/direct-docker-planning.test.mjs:135
**Found:** 2026-12-11 by /audit independent current (lenses: quality, tests)
**Why it matters:** If serve exits before the polling loop discovers its exit code, finally waits for an already emitted close event. The original failure is lost or the harness stalls while another handle stays alive.
**Suggested fix:** Capture the close promise immediately after spawn and bound termination. Exercise early worker exit.
**Resolution:** The close promise was captured immediately and the early-exit regression completed. Independently verified on 24af9e2.

### 25/F-41 [P1] closed - Malformed image registration passes fixture selection

**File:** engineering-workflows/mission/service.mjs:33
**Found:** 2026-12-11 by /audit independent current (quality, tests)
**Why it matters:** An independent configuration probe submitted a one-element JSON array containing a valid sha256 image pin. The public configuration loader accepted and returned the array because the regular expression coerces its argument. This violates the explicit fail-closed registration criterion in Step 1.
**Suggested fix:** Require a string before validating the image digest and add the malformed array case to the registration test.
**Resolution:** The loader checks string type before validating the pin. The malformed image and pack revision arrays now have explicit coverage.

### 25/F-42 [P2] closed - Replay assertion discards significant plan bytes

**File:** engineering-workflows/mission/direct-docker-planning.test.mjs:149
**Found:** 2026-12-11 by /audit independent current (tests)
**Why it matters:** Both sides of the stored-versus-returned comparison are trimmed. A response that loses the final newline would pass even though the returned bytes no longer match the advertised digest. The spec explicitly requires exact content after reconnect and replay.
**Suggested fix:** Compare the raw strings and hash the returned content against the advertised filename.
**Resolution:** The integration test compares the returned markdown and stored plan as raw strings and verifies the content-addressed filename against the stored bytes. The independent Mac run exercised this comparison.

### 25/F-43 [P1] closed - Planning fixture cannot prove the exact Investigation handoff

**File:** engineering-workflows/mission/fixtures/direct-docker-planning.mjs:26, engineering-workflows/mission/direct-docker-planning.test.mjs:151
**Found:** 2026-12-11 by /audit independent current (tests)
**Why it matters:** Step 3 requires matching input and output digests. The Planner checks only for the README marker on stdin and prints a host-supplied brief filename. A truncated brief containing the marker satisfies that check. The integration assertion hashes only the final plan, and its diagnostic omits the brief digest, input base SHA and per-role end times before removing the temporary store.
**Suggested fix:** Have the Planner report a digest of the bytes actually consumed, compare it with the saved Investigation brief, and retain the digest, base SHA and role start/end times in the test diagnostic. Exercise changed input that still contains the marker.
**Resolution:** The Planner hashes its stdin inside the role, and the service compares its report with the content-addressed brief filename. The reviewer exercised truncation that retained the required marker and observed the expected rejection. Mac evidence includes the brief digest, base commit and role start and finish times.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 30d22a861d924df893121f1a9a0666a81498cdcf
**Base commit:** d34cad8ad10cddd1541113c621fea681f7d20037
**Base ref:** main
**Spec hash:** d0659aa071be27bba8434172bff94378ca1aebc9349d473d91b2fc380e322cab
**Prepared by:** codex
**Builder model:** gpt-6.2-astra
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-11T12:31:54.482037+00:00
**Workflow:** regular
**Check required:** yes
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-11T12:45:05.742416+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** passed

## Commands

- `EW_VERIFY_BASE=main bash .github/scripts/engineering-verify` passed in the review checkout.
- `node --test engineering-workflows/mission/direct-docker-planning.test.mjs` passed four offline checks with two integration cases skipped by design.
- `EW_DIRECT_DOCKER_TEST=1 node --test engineering-workflows/mission/direct-docker-planning.test.mjs` passed six checks in the supplied Mac Docker run. The reviewer's separate daemon invocation was interrupted during approval.
- A reviewer-run Node harness invoked runPlanningFixture with a marker-preserving truncated brief and observed the expected digest mismatch.

## Evidence

- Final Mac output is retained at /private/tmp/ew25-final-mac.log, copied from /private/tmp/ew25-mac-builder.log. Client exit preceded both role launches. Job 101-7-1 retained submission revision 1 and pending plan revision 4 after replay. The trace records two completed ticks past cooldown and verifies container cleanup.
- The Planner reported brief digest 86e506e9bbaab34f29cb1bf286b4e15043887acf141282965b41df4c06075648. The negative Docker case stopped in planning and the synthetic identity case denied automatic approval. /private/tmp/ew25-repair-regression.log records 48 passing regression checks.

## Findings

- F-43 closed by the independent handoff validation. No new findings.

## Remaining risk

- Windows Docker validation follows the Mac checkpoint. Live Pi execution and full AT-13 acceptance belong to later work.

## Cross-platform verification after review

### Mac

```text
✔ direct grant checks synthetic repository identity and denies a mismatched ID (188.921675ms)
✔ disconnected client leaves a supervised fixture waiting for human approval (43985.88182ms)
ℹ {"first":{"revision":1,"replay":false,"jobId":"101-7-1"},"base":"68b79ca72b5d6448887437938c05ade8324c71eb","briefDigest":"86e506e9bbaab34f29cb1bf286b4e15043887acf141282965b41df4c06075648","image":"sha256:452a97b71465cc1dfb61eddf8e5f3b6f156bab7de21f37d25d8a61eaccc24844","node":"v26.7.0","clientExited":1796992728566,"launches":[{"time":1796992743951,"finished":1796992744330,"name":"ew-role-899f362c-2943-41b4-a543-d1ef7c6789ec","allowed":true,"status":0},{"time":1796992754716,"finished":1796992755136,"name":"ew-role-0c171f56-af84-48bb-a95f-30c040606851","allowed":true,"status":0}],"roles":[["899f362c-2943-41b4-a543-d1ef7c6789ec","332256c56b73"],["0c171f56-af84-48bb-a95f-30c040606851","1803057b2ec8"]],"completed":[1796992765454,1796992770577],"pending":"plan-e875377974a0aa8ad6a6aa06c561854b1a3a32f80a98e16215e7b789373aa4ed.md","revision":4}
fatal: cannot change to '/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-direct-GnCqsR/ew-fixture/checkout': No such file or directory
✔ failed Plan records a worker failure and removes its containers (28395.523334ms)
✔ fixture selection fails closed and preserves legacy registration (7.913917ms)
✔ missing fixture checkout records worker failure before role dispatch (152.110614ms)
✔ worker cleanup handles an observed early exit (120.070459ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 73014.930191
```

### Windows builder

```text
v22.23.5
TAP version 13
# Subtest: direct grant checks synthetic repository identity and denies a mismatched ID
ok 1 - direct grant checks synthetic repository identity and denies a mismatched ID
  ---
  duration_ms: 38.630048
  type: 'test'
  ...
# Subtest: disconnected client leaves a supervised fixture waiting for human approval
ok 2 - disconnected client leaves a supervised fixture waiting for human approval
  ---
  duration_ms: 42062.908282
  type: 'test'
  ...
# {"first":{"revision":1,"replay":false,"jobId":"101-7-1"},"base":"90862585cc5d11b81f6768abd23a7a01b33895a5","briefDigest":"b9bd716305e05d99aa9b453cfc06b37a86c31fc89b89521c12f99bca7adeeedf","image":"sha256:5cd311e9d484ca0998f20a9ebe03a651bdfebef6e4f110ecaba9a0be61e8535b","node":"v22.23.5","clientExited":1796993723044,"launches":[{"time":1796993738206,"finished":1796993738560,"name":"ew-role-9d03cf1e-13a1-4b62-a404-7d9a22fa6690","allowed":true,"status":0},{"time":1796993748729,"finished":1796993749126,"name":"ew-role-c78f4ec8-95e4-47bd-86ea-030745d70cca","allowed":true,"status":0}],"roles":[["9d03cf1e-13a1-4b62-a404-7d9a22fa6690","1c2d083768a7"],["c78f4ec8-95e4-47bd-86ea-030745d70cca","be84b945a58f"]],"completed":[1796993759250,1796993764306],"pending":"plan-da331c79d5c758a5d22ca55df2c0bc65c4a7150c5330b8cc1e039f06774af2a5.md","revision":4}
# fatal: cannot change to '/var/lib/docker/volumes/ew25-8f72eea0a47346-tmp/_data/ew-direct-88KDUL/ew-fixture/checkout': No such file or directory
# Subtest: failed Plan records a worker failure and removes its containers
ok 3 - failed Plan records a worker failure and removes its containers
  ---
  duration_ms: 26837.510748
  type: 'test'
  ...
# Subtest: fixture selection fails closed and preserves legacy registration
ok 4 - fixture selection fails closed and preserves legacy registration
  ---
  duration_ms: 18.194074
  type: 'test'
  ...
# Subtest: missing fixture checkout records worker failure before role dispatch
ok 5 - missing fixture checkout records worker failure before role dispatch
  ---
  duration_ms: 23.575216
  type: 'test'
  ...
# Subtest: worker cleanup handles an observed early exit
ok 6 - worker cleanup handles an observed early exit
  ---
  duration_ms: 25.053919
  type: 'test'
  ...
1..6
# tests 6
# suites 0
# pass 6
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 69079.146062

Removed fixture supervisor ew25-8f72eea0a47346 and volume ew25-8f72eea0a47346-tmp
```

### Targeted regressions

```text
example/demo#7 · review · revision 2
Mission: /private/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-check-1Umtil/mission-state/mission-4e5f67a7dfeaf2c10cde61076a59f7e81dd043a69a7d35f6f79e091476b72664.md
Target context: /private/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-check-1Umtil/mission-state/ready-d61af42090d4b83965d5fbc146a471bcf7df5ec092664d36dee8167b7576a99b.md
Approved plan: /private/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-check-1Umtil/mission-state/approved-plan-6ac4739510a9177bb21ee14f541033c45250db8d33faedc0bf99ecb74a056fe2.md
Unsuccessful repairs: 0 · Remaining automatic repair rounds: 2
Candidate: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
Test evidence: /private/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-check-1Umtil/mission-state/checks-797207f4d209a9e9a49f55b9d8fb699bd65d8d3414f12dfd3e293509be5d3757.md
Next: Run Reviewer in a fresh read-only session for the candidate SHA, then record review.
result
result
✔ reviews committed files even when the developer directory contains local edits and ignored files (1159.310979ms)
✔ an incomplete transfer leaves the previous writer bundle intact and identifies the failing step (24.50295ms)
✔ investigation requires documented findings with evidence and the starting revision (2.149815ms)
✔ repair receives saved operator instructions (3.407962ms)
✔ failed workspace launch records the revision and cleans the scratch directory (1.139167ms)
✔ unchanged PR refresh needs no workspace container or bundle (0.460138ms)
✔ planner must complete the template and name the saved investigation brief (1.427119ms)
✔ operator reconciles a rejected captured handoff at the same revision before resume (1325.326419ms)
✔ recovers a second changed head and cleans scratch storage on packet failure (2295.917701ms)
✔ builder sends normalized Windows Markdown for disposition, recovery and clarification (3481.547262ms)
✔ unchanged implementation and repair commits require a fresh developer session on retry (1.482373ms)

delivery
repair
review
delivery
review-blocked



✔ workspace reports the exit status for passing and failing commands with identical verbose logs (1160.348069ms)
✔ a PR session failure reports the publication revision and the original reason (0.482878ms)
✔ run dispatches Complete only after an eligible passing delivery and resumes a pending merge attempt (0.483225ms)
✔ remote approvals can revoke both captured permissions while the mission run lock remains held (7093.585514ms)
✔ regression capture uses adapter observations, not returned handoff commands (0.686886ms)
✔ scratch preflight distinguishes environment failure from a candidate check failure (784.062598ms)
✔ blocked repair retains a clean candidate without requiring a new commit (0.532759ms)
✔ delivery classification dispatches Reviewer and follows the clean path (0.970814ms)
✔ delivery classification dispatches Reviewer and follows the actionable path (0.501592ms)
✔ delivery classification dispatches Reviewer and follows the blocked path (0.222875ms)
✔ evidence and diagnosis packets contain only a bounded summary of builder observations (3.091776ms)
✔ discovers both tools and classifies protocol, input and store errors (1263.407631ms)
✔ concurrent client processes accept one distinct submission, replay after restart, and block another mission (899.124956ms)
Cloning into '/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-mcp-laBgWQ/role-workspaces/ready-fe2cadc3523c991477bfd71ce4fd264c8eb907bf18c0f4383bc9f59db2fef5fd.md/session-tDqbA2/checkout'...
warning: You appear to have cloned an empty repository.
Captured investigation result at /private/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-mcp-laBgWQ/mission-state/stage-output-67a8d7bc5e22d9d87876ff32159a6576083498aca1218568b8e9185e52bd2d4a.md
Cloning into '/var/folders/z0/9vn_l3tn4pnd_kk8k6zkt3k40000gn/T/ew-mcp-laBgWQ/role-workspaces/ready-fe2cadc3523c991477bfd71ce4fd264c8eb907bf18c0f4383bc9f59db2fef5fd.md/session-s5aQEm/checkout'...
warning: You appear to have cloned an empty repository.
Cannot capture a stale role handoff.
✔ separate builder run moves an MCP submission from preparation into the investigator packet (2305.196816ms)
✔ repository-scoped status session is read-only and rejects other repositories (668.148282ms)
✔ registered transport preserves start identity and conversation across sessions (1072.698689ms)
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
fatal: not a git repository (or any of the parent directories): .git
✔ server submissions replay once and bounded failures remain visible after reconnect (157.082949ms)
✔ registered starts require a valid persistent request identifier in both modes (107.201311ms)
✔ identified existing-ticket submission preserves its original revision across reconnect (168.426906ms)
✔ plain-language start reconciles interrupted creation without a second POST (310.962595ms)
✔ overlapping plain-language starts cannot both create an issue (250.093203ms)
✔ saved delivery evidence for an earlier head is not current verification (609.97408ms)
✔ completion status requires a receipt for the current job and candidate (892.850597ms)
✔ registered tracker refuses creation and reconciliation on a changed repository identity (603.152037ms)
✔ exact human plan approval with manual authority (368.50337ms)
✔ exact human plan approval with configured authority (1151.973862ms)
✔ exact human plan approval with writer authority (1500.176775ms)
✔ a deliberately new start can reuse the same task after confirmed completion (700.66683ms)
✔ stale existing-issue request recovers after confirmed completion (667.759235ms)
✔ invalid start revisions do not reserve request identifiers or create issues (156.61192ms)
✔ controller resumes a delivered mission for observation even after merge grant revocation (406.899802ms)
✔ manual merge decision is bound to the saved verification revision (8517.976031ms)
✔ submission resumes after the issue receipt but before the mission revision is saved (228.817242ms)
✔ blocking advisory decisions pause scheduling and use the trusted writer with exact evidence (3336.243585ms)
✔ definite tracker rejection releases admission for a new registered request (276.189173ms)
✔ registered tracker streams multilingual payloads and releases admission on pre-execution failure (1837.449612ms)
✔ registered writer connection failure exhausts retries and recovers on the same job (2583.774372ms)
ℹ tests 48
ℹ suites 0
ℹ pass 48
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 25009.279608
```

The Windows harness used a disposable Linux supervisor and cleared the cached image entrypoint. The supervisor, role containers, temporary image tag and volume were cleaned up. Offline package verification of the reviewed checkpoint passed for version 1.3.2. The reviewed archive SHA-256 was 0439c1b020f00a626601d554d2a2e7967deb3d11a0ebfaace8f56f132d26c536.
