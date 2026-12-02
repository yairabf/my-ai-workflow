# Feature: Human-in-the-loop or fully agentic execution

**From build-plan:** feature 19
**Build attempt:** 1
**Branch:** feature/human-in-the-loop-or-fully-agentic-execution
**Status:** verified

## Goal

Let an operator decide during Initiate whether missions in this project may proceed through plan approval, merge approval, both, or neither. Preserve a human decision at each gate until the operator explicitly grants that permission.

## In scope

- Offer two independent yes/no choices during project setup and allow the operator to revisit them for a ready project. Explain which action each choice authorizes.
- Enforce the effective permissions at the existing planning and delivery entry points, including on resume. Record the authority for each decision alongside the exact plan revision or PR head.
- Keep existing repository protections, independent role sessions, exact-head review, required CI, configured delivery checks, and the two-unsuccessful-repair limit in every mode.

## Out of scope

Delivery-host selection, optional OpenCodeReview setup, and disposable regression environments belong to features 20 and 21. This feature grants no authority to expand ticket scope, bypass a protection, dismiss a finding, or retry past the repair limit.

## Build loop

Work on the recorded branch. Verify each step, present the feature as one review, and leave the final feature commit to the completion workflow. Checkpoint commits are disabled.

## Build steps

1. [x] Add the two choices to Initiate and bind the operative grants to the project and mission. Cover first setup, reconfiguration, and older records. **Done when** setup and mission-start fixtures exercise all four combinations, a missing setting requires a person, and reopening Initiate displays the saved choices.
2. [x] Apply the plan permission when the current plan is ready for decision. Reuse the existing revision-specific approval transition and distinguish an advance grant from a human decision in the approved artifact. **Done when** a scoped plan with clear acceptance criteria and verification steps reaches implementation under an effective grant, a revised plan is evaluated anew, and fixtures for ambiguity, revoked permission, and a pending human decision pause with the reason visible.
3. [x] Connect the merge permission to the builder’s delivery and completion path. Recheck permissions and live host evidence immediately before requesting a merge conditional on the reviewed head. Reconcile the live result on retry. **Done when** a green eligible PR can merge under an effective grant, manual completion still recognizes a human merge, and host-fixture tests show that a moved head, unmet check, protection refusal, or exhausted repair budget cannot produce an autonomous merge.
4. [x] Align operator instructions, role handoffs, and status messages with the implemented behavior. Exercise start and resume through the supported entry points. **Done when** the four combinations yield the expected pauses or actions, the permission-change and restart cases below pass, and repository Verify passes.

5. [x] Repair independent-review findings F-12, F-13 and F-14. Bind a disposition to current same-head advisory/check/comment/thread evidence, distinguish attempted authority from a confirmed merge and unresolved attribution, and reject only actual template placeholders instead of legitimate inline markup. **Done when** controlled fixtures cover rerun/new findings, human merge after refusal, lost response and successful resume, and valid markup versus actual placeholders; final Verify and fresh independent review pass.

6. [x] Finish P1 repairs F-12 and F-15: include configured detached advisory workflows and their current runs/attempts in the live evidence, and allow the remote operator to revoke permissions during a long-running builder mission without waiting for the mission lock. **Done when** detached same-head or ambiguously associated advisory reruns block advance merge until current disposition, and the real builder CLI can change project grants while a mission holds its independent run lock; focused tests, Verify and fresh review pass.

7. [x] Repair P1 findings F-18 and F-19. Bind the expected actual project verification jobs to the reviewed delivery and test their current success in addition to host-required checks. Persist remote project grants by GitHub stable repository ID, capture the resolved ID at mission creation, and revalidate it at each automatic gate. **Done when** a skipped project Verify plus green unrelated required check cannot merge, and a replacement repository with the same name cannot inherit the earlier grant or use it on resume.

## Files / areas

- Packaged Initiate instructions and readiness/configuration handling under `engineering-workflows/.agents/`, its Claude adapter, and `engineering-workflows/readiness.mjs`.
- Builder dispatch and plan handoffs in `engineering-workflows/builder/stage.mjs`, `handoff.mjs`, and their callers. Check both planning and mission-controller entry points for reachable approval transitions.
- Mission state, approval and status under `engineering-workflows/mission/`. Delivery and completion under `engineering-workflows/builder/delivery.mjs` and `delivery-role.mjs`.
- Existing builder and mission test files, packaged role instructions, and the operator-facing Engineering Workflows guides.

## Data / contracts

- Store two project-scoped boolean choices. An absent choice means false. Invalid or unreadable authorization data must leave the gated action pending and identify the problem to the operator.
- Capture eligibility when a mission starts. A later grant is available only to missions started after that grant. A revocation applies before the next gated action, including after restart. Revoking and regranting between gate checks must not restore the earlier mission’s authority. Preserve this distinction durably using the existing project and mission state mechanisms. Legacy missions begin with neither permission.
- Trust operator-controlled settings for the resolved project. Ticket text, candidate checkout changes, role output, and submitted handoffs cannot grant authority. Bind the decision to the current mission and plan revision or repository, base, PR and head, using existing revision guards for concurrent operations.
- Advance plan approval requires a plan within ticket scope with clear acceptance criteria and verification steps. Unresolved scope, criteria, or other material ambiguity returns to the operator. A replacement plan requires its own decision.
- Advance merge requires an open eligible PR for the intended repository and base, a passing independent review and passing required checks for its current head, and host acceptance under normal protections. A changed head returns to review and requires current CI evidence. Missing evidence, pending checks, host refusal or an uncertain merge outcome leaves an actionable status. Complete records success only after verifying the host result.
- A human retains the existing explicit approval and merge paths when a grant is absent. The same review, CI, protection and repair gates apply to both modes.

## Testing

Use the existing Node builder and mission fixtures. Exercise plan-only, merge-only, both, and neither, plus older project and mission records. For each permission, test revocation before use, revocation followed by regrant, and a grant while a mission is already waiting. Cover restart, stale revisions, a changed head between readiness and merge, pending or failed CI, a protected branch refusing merge, and two unsuccessful repairs. Simulate a lost response after the host accepted the merge and confirm that resume reconciles it. Run the affected Node test files directly and run `bash .github/scripts/engineering-verify` from the repository root.

## Notes for the AI

Trace the operator-owned settings path and mission creation path before choosing where to persist grants. Keep credentials and the merge operation in the trusted builder or host integration. Give role sessions only the decision context they need. Use existing host and command fixtures for deterministic tests, and distinguish fixture evidence from any live PR verification.

## Live OpenHands verification (2026-12-02)

- Ran the six affected Node suites inside the actual OpenHands writer
  (`openhands-canvas`, Node v24.22.2): 33/33 passed. The controlled host
  fixtures still simulate merge outcomes.
- In isolated builder storage, the actual remote builder launched a fresh
  Plan session in `ew-pilot-reader` against the real pilot checkout and
  historical mission #6. Session
  `15eadfdf-f838-4e3d-9bf7-65d9042168fa` selected GPT-6.2 Sol without fallback;
  runtime-reported actual model was unavailable. The returned scoped plan
  was saved at revision 4 and remained pending with both grants off.
- Reopened approvals to grant plan permission. A fresh builder packet and
  resume still reported revision 4 and human approval required; late grants
  did not restore authority. Replayed the real planner handoff in four
  isolated mission stores on the writer: neither and merge-only remained
  at approval; plan-only and both reached implementation with recorded
  advance authority. Revocation of both grants, followed by regrant,
  left both captured permissions ineffective.
- Live GitHub PR #5 remained open at
  `b3e4d6e10d4af9e328a867c84c4cbd1065bb8753` when legacy approval was
  absent. The actual host reported passing `verify` and advisory jobs but
  no required branch checks. A guarded read-only merge eligibility test
  using actual host responses issued zero merge requests.
- Actual completion session against previously human-merged pilot PR #7
  confirmed head `40356e15637a6f719098676bcf2e79697363f946` and merge
  commit `3f8fa4f7fb7bf189e136768ae688dc2b877d8618`, recording
  `Human merge observed`. Historical checkout lacked model choices;
  the test launcher supplied the isolated test's selected Complete model.
- No real automatic merge was attempted. A positive host merge needs a
  disposable test branch with required CI configured, or another suitable
  authorized test target. The original mission store and pilot main were
  not changed.
- With operator authorization, attempted the isolated positive merge test
  on `ew-feature19-live-test-20261202164211` in the private pilot repository.
  The branch was created at `3f8fa4f7fb7bf189e136768ae688dc2b877d8618`.
  GitHub branch protection and repository rulesets both returned HTTP 403:
  GitHub Pro or a public repository is required. No test PR or merge was
  attempted; confirmed the test branch and main still point to the original
  SHA. The positive real-host merge test is blocked by host configuration,
  not a simulated test failure.
- Operator authorized a new public repository containing only synthetic code:
  `yairabf/engineering-workflows-feature19-test-20261202164439`. The
  protected `feature19-test-base` branch required `verify` with strict
  up-to-date checks and administrator enforcement. Both mission permissions
  were granted before submission. Real OpenHands Investigator, Planner,
  Developer, Reviewer, PR and Complete sessions ran against issue #1.
  The investigator's first handoff had extra subsection headings; the
  operator normalized only those headings, preserving its actual evidence.
  Planner session `f3d58832-0534-46d1-a756-eed046b6363c` advanced
  automatically to implementation at revision 4. Developer produced
  reviewed candidate `75763bb7d3de5f99cd00dd6e1484df078b37d73e` (README
  only). The first independent review paused for proof of the source
  draft-to-approved artifact linkage, model guard and live base identity;
  the trusted writer verified hashes, exact approval transformation, role
  evidence and protected base SHA. Fresh reviewer
  `fdc15ebf-99f9-48ac-a7aa-5cd08fdbee86` then passed the exact candidate.
- Published only synthetic content and a sanitized PR body to
  [PR #2](https://github.com/yairabf/engineering-workflows-feature19-test-20261202164439/pull/2).
  The actual builder reported CI Pending and `autoMerge: false`; Complete
  refused to proceed and GitHub reported the PR open and blocked.
  GitHub Actions did not schedule the active workflow on open or reopen.
  A real external OpenHands CI run cloned the remote PR, verified its exact
  SHA and clean checkout, ran `node --test counter.test.mjs` (1 pass,
  0 failures), rechecked the head, and published the genuine `verify`
  result as a GitHub commit status. GitHub reported the required context
  `SUCCESS` and merge state CLEAN. No advisory workflow was configured in
  the synthetic repository; a documented applicable skip was recorded.
- On a normal builder resume, the trusted merge path executed the exact-head
  merge under the recorded advance grant with normal protections enforced.
  GitHub confirmed PR #2 MERGED at 2026-12-02T16:56:03Z into
  `feature19-test-base`, merge commit
  `517455a40d67d3b4c137557c1bf0ae13363ac6db`. Complete recorded the matching
  PR, head, merge commit and advance authority. A second resume returned the
  same completion document byte-for-byte; only one merge-attempt record
  existed. The synthetic repository's main remained at
  `a35fe005f369eb1c76d44dc44a3d5cdfe38b2a5c`; the private pilot main
  remained at `3f8fa4f7fb7bf189e136768ae688dc2b877d8618`. Neither was merged.
  This verifies the real protected host merge and restart reconciliation;
  it is not evidence of a zero-intervention investigation and review or of
  a GitHub-hosted Actions runner.


## Independent review repair and live retest

- F-12: the writer fingerprints current advisory jobs, comments, review
  summaries and threads for the exact PR head, and requires the explicitly
  reviewed fingerprint on a Resolved disposition. Refresh and merge both
  compare the live evidence; changed, incomplete, pending or legacy evidence
  cannot authorize a new merge.
- F-13: the attempt record and confirmed outcome are separate. Only a successful
  request followed by matching live confirmation is attributed to the advance
  grant. A refused/lost response followed by a confirmed merged head records
  uncertain attribution, including on resume; stale completion caches are not
  reused.
- F-14: the shared template-placeholder check permits legitimate inline HTML
  while keeping actual unfilled template fields pending.
- All 38 builder and mission Node tests passed locally and on the actual
  OpenHands writer with the repaired code; repository Verify passed. Fixtures
  cover changed advisory runs/comments/threads, incomplete snapshots, a stale
  explicit disposition, human merge after refusal, lost response, cached
  attribution and literal markup.
- Real protected host retest on the public synthetic
  [PR #3](https://github.com/yairabf/engineering-workflows-feature19-test-20261202164439/pull/3)
  used a new protected `feature19-retest-base` branch at the original synthetic
  base SHA, the same synthetic candidate `75763bb7d3de5f99cd00dd6e1484df078b37d73e`,
  a new mission grant and a freshly accepted independent Pi review (session
  `97d9403e-2618-4845-afd5-ff3a02e42443`). Replayed the saved actual plan and
  candidate with verified base/approval linkage and fresh test evidence to
  focus the retest on the repaired delivery gate. A stale advisory fingerprint
  was rejected against real GitHub data. Actual fresh external OpenHands CI
  cloned the exact PR head and ran the test (1 pass, 0 failures), then reported
  the required `verify` result to GitHub. The operator disposition named the
  actual observed fingerprint. The normal trusted builder merged that exact
  head under the advance grant and existing protections. GitHub confirmed
  merge `a01c36818742d2f95e3e4588a250acfb2d12238e` at
  2026-12-02T17:14:19Z. The separate confirmed-outcome record matched the live
  merge and the resume returned the prior completion exactly. Both the public
  synthetic main and private pilot main still matched the prior SHAs.


## Second independent review repair

- F-12: include paginated GitHub Actions registry and run/attempt state for
  the existing OpenCodeReview and signal workflows in the exact-head advisory
  snapshot. Known PR associations scope evidence; detached runs without a
  reliable PR association are treated conservatively as potentially relevant.
  A same-head rerun or queued detached run before new comments are posted
  invalidates the old disposition and blocks merge. Other identified PRs are
  excluded. Rechecked the actual paginated workflow and discussion APIs on
  the private pilot open PR #5 (configured advisory) and public synthetic PR #3
  (no advisory); exact-head fingerprints were stable in both live queries.
- F-15: remote approvals-show/save no longer take the long-running mission
  lock; the existing project approval lock still serializes settings changes
  with gated decisions. Actual OpenHands builder CLI saved both grants,
  submitted a new isolated synthetic mission, held the real mission lock,
  revoked both settings, and regranted while the lock remained held. Both
  captured permissions remained ineffective. No merge was requested.
- All 40 builder and mission tests passed locally and on OpenHands with the
  final repairs. Repository Verify passed. The protected positive live merge
  in PR #3 preceded the detached-workflow and active-run revocation repairs;
  those final repairs have controlled regression coverage and real read-only
  host/CLI evidence, not another live merge.


## Third independent review repair

- F-18: the trusted operator records exact actual project verification job
  names with the reviewed delivery. The builder requires those jobs all to
  succeed, in addition to GitHub's current required checks and other existing
  guards. Missing names, skipped/neutral verification or an unrelated green
  job do not establish eligibility. A local host fixture covered passing
  triage-labels alongside a skipped verify job at publication and merge.
- F-19: remote settings are keyed by the GitHub repository's stable numeric ID.
  The trusted writer resolves and captures it on new mission submission and
  verifies the current host ID at automatic plan/merge decisions and
  publication. Legacy/offline name-only submissions cannot use remote advance
  grants. The real writer-stage readiness path, remote approvals CLI,
  replacement-repository fixture, pending plan across identity change and
  conditional merge fixture exercised the unchanged-name replacement.
- Verify passed; all 40 builder and mission tests passed locally and on the
  actual OpenHands writer. A real isolated builder readiness invocation on
  OpenHands captured the synthetic repository's actual ID and both grants.
  Live GitHub identity verification accepted the same ID and rejected a
  mismatched ID. The actual PR #3 rollup passed the named verify check and
  rejected a missing expected check. These final identity/check-gate repairs
  have controlled and live read-only evidence; the protected positive merge
  on PR #3 was performed before them.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":19157,"specSha256":"a265d95483c3367305d445ff452d58523931b982b16bfafa3b5af93942f8c026","branch":"refs/heads/feature/human-in-the-loop-or-fully-agentic-execution","head":"955aed60e8497c629ce3ff93d98b33b7eb575dd4","baseRef":"refs/heads/main","baseCommit":"ecee5a6908bbbd3fc259f21199a89b41370c040c","sourceTree":"7ccfa270278fef0d042d229c355408a7c0794b65","landing":"local-merge","absentOptional":[]} -->

## Findings

### 19/F-12 [P1] closed - A saved advisory disposition can outlive the review evidence it covered

**File:** engineering-workflows/builder/merge.mjs:40
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, security, tests)
**Why it matters:** Complete requires a current advisory summary and disposition of open findings. The writer tests the stored delivery's Resolved flag, excludes the live advisory job from its rollup, and requests only branch-required checks before merge. A rerun or a new advisory finding on the same head can therefore leave the autonomous path eligible under an obsolete disposition.
**Suggested fix:** Refresh the advisory evidence for this PR and head immediately before a new merge. Invalidate a saved disposition when its review evidence has changed. Support documented applicable skips and explicit dispositions for the current evidence. Cover a same-head rerun or new finding in a controlled host fixture.
**Resolution:** 2026-12-02 — Live advisory snapshot and explicit fingerprint binding, rerun/new findings/threads and incomplete evidence fixtures; actual PR #3 rejected stale fingerprint and later merged with current evidence. Independent re-review at c3ffe908 reopened this finding. The checkout ships a detached workflow_run advisory in .github/workflows/open-code-review.yml. A controlled host started a same-head rerun with the previous summary and candidate rollup intact. advisoryEvidence returned the previous digest and ready=true. mergeReviewedPR issued one request and the fixture reported MERGED during the rerun. Check the applicable workflow run, attempt, state and PR/head linkage at disposition and at merge, including when the advisory runs off-head. Preserve documented skips for repositories without an applicable advisory. Cover a rerun before it posts its next summary.

**Resolution update:** 2026-12-02 — Added paginated configured OpenCodeReview and signal workflow run/attempt/state and PR linkage evidence, conservatively including unassociated detached runs; controlled rerun/queued/unrelated scenarios and live GitHub workflow APIs verified.

Independent re-review at eed305a2 confirmed that a detached rerun or queued unassociated run makes the existing disposition unusable before a new comment appears. The merge fixture issued zero merge requests for those cases. A run linked only to a different PR and head left the gate usable.

### 19/F-13 [P1] closed - A refused request can be credited with a later human merge

**File:** engineering-workflows/builder/merge.mjs:69
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** An attempt marker is written before requesting the merge. A confirmed merge then inherits that marker's authority even if the host refused the request and a human subsequently merged the PR. A local host fixture exercised both operations and the completion result reported an advance project grant.
**Suggested fix:** Record attempted authorization separately from the observed merge outcome. Use host evidence or a confirmed request result for attribution. If the actor or cause cannot be established after a lost response, record that uncertainty while still confirming the exact merged head. Cover a human merge after refusal and preserve single-request recovery.
**Resolution:** 2026-12-02 — Separate exact confirmed merge outcome, conservative attribution after uncertain response, stale completion receipt invalidation; controlled refusal/human and lost-response fixtures, actual PR #3 one request and one confirmed outcome, resume matched. Independent re-review at c3ffe908 confirmed that a refused request followed by a human merge and a lost response both yield uncertain attribution. A successful response and matching observed merge create a distinct outcome. The tests also exercised stale receipt replacement and restart without a second request.

### 19/F-14 [P2] closed - Literal markup in a scoped plan forces human approval

**File:** engineering-workflows/mission/controller.mjs:28
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The readiness check treats every angle-bracket pair in the entire document as an unfilled placeholder. A stored plan that asked to update a button's accessible name passed the grant check with the word `button` and paused when the same markup element was written as `<button>`. This unnecessarily interrupts advance approval of ordinary UI or generic-type tasks.
**Suggested fix:** Check for unfilled fields from the actual plan template or use the existing handoff validation. Add a case for legitimate inline markup and one for an unfilled required field.
**Resolution:** 2026-12-02 — Shared actual template-placeholder validation; fixtures cover literal HTML and unfilled required template fields. Independent re-review at c3ffe908 confirmed through the mission controller CLI that literal button markup advances and an unfilled plan-template field pauses.

### 19/F-15 [P1] closed - The remote operator cannot revoke a grant during an active run

**File:** engineering-workflows/builder-plan.mjs:117
**Found:** 2026-12-02 by /audit (scope: current; lenses: quality, security, tests)
**Why it matters:** The public approval command takes the global mission-run lock. The run command holds it from before preparation through every subsequent role and gate. An operator who turns a grant off during investigation or development receives a lock error. The ongoing run can still use the old grant. A disposable CLI transport using the real stage lock returned exit 1 from approvals-save before it wrote settings.
**Suggested fix:** Allow the remote approval commands to use the existing project-scoped approval lock independently of the long-running mission lock. Cover an operator revoking during an active run before its next gated action.
**Resolution:**

**Resolution update:** 2026-12-02 — Removed long-running mission lock from remote approvals-show/save, retaining gate-scoped project lock; real public builder CLI transport fixture and actual OpenHands CLI revoked under held mission lock, regrant did not restore captured authority.

Independent re-review at eed305a2 confirmed that the public remote builder command revoked both grants under a held mission lock. The lock remained held, and regranting both choices left the original mission ineligible for both decisions.

### 19/F-18 [P1] closed - Advance merge can proceed when the project's verification job was skipped

**File:** engineering-workflows/builder/merge.mjs:40
**Found:** 2026-12-02 by /audit (scope: current; lenses: quality, security, tests)
**Why it matters:** The delivery procedure requires a successful actual project verification job, including documented jobs beyond branch-required checks. The writer accepts any successful non-advisory job and treats skipped checks as allowable. With a successful branch-required triage-labels job, a skipped documented verify job, and a current advisory disposition, the installed check-pr gate returned Pending and exit 1. For the same PR state the trusted writer issued one merge request and the local host fixture merged it.
**Suggested fix:** Carry the expected project verification jobs from trusted delivery configuration or the operator's reviewed delivery evidence into the exact-head gate. Require their successful results alongside all host-required checks, and leave missing verification identity pending. Exercise this case through publication and merge.
**Resolution:** 2026-12-02 — Recorded trusted expected verification names with delivery; exact named checks must all pass alongside host-required checks; skipped-verify/unrelated-green and missing names fixtures, live PR #3 check evidence verified.

Independent re-review at 955aed60 confirmed that the publication fixture marked the skipped named verification pending once the names were recorded. The merge fixture issued zero requests with skipped verification plus passing triage, or with the verification names absent. The positive fixture merged with actual named and required checks passing. The initial CI display is tracked separately in F-21.

### 19/F-19 [P1] closed - A replacement GitHub repository inherits its predecessor's advance grants

**File:** engineering-workflows/builder/stage.mjs:404
**Found:** 2026-12-02 by /audit (scope: current; lenses: quality, security, tests)
**Why it matters:** The remote settings command obtains GitHub's stable repository ID, then stores and reads permissions solely under its reusable owner/name. The builder already separates checkouts by repository ID. With the actual stage CLI and a local host fixture, the operator granted both choices to repository ID 101. When the same full name resolved to repository ID 202, approvals-show returned both choices enabled. A fresh mission captured effective plan and merge authority with no decision for the replacement project.
**Suggested fix:** Bind remote settings, mission capture and gate decisions to the resolved GitHub repository identity, using the existing repository ID. A mismatch or an old grant whose project identity cannot be established must require a new operator decision. Exercise replacement under an unchanged name.
**Resolution:** 2026-12-02 — Remote settings and captured missions bind stable GitHub repository ID, and plan/merge/publication verify current host identity. Real stage readiness and unchanged-name replacement fixtures, actual OpenHands ID capture and live mismatch denial.

Independent re-review at 955aed60 followed the real builder CLI and stage readiness fixture. The original mission captured ID 42. With the same repository name now returning ID 99, both settings read false and the original mission stayed at plan approval. The merge fixture rejected the changed ID before a request.



## Independent review

# Independent Review

**Status:** passed
**Target commit:** 955aed60e8497c629ce3ff93d98b33b7eb575dd4
**Base commit:** ecee5a6908bbbd3fc259f21199a89b41370c040c
**Base ref:** refs/heads/main
**Spec hash:** a265d95483c3367305d445ff452d58523931b982b16bfafa3b5af93942f8c026
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-02T17:37:17Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T17:40:41Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git merge-base refs/heads/main HEAD`, `git rev-parse HEAD`, `shasum -a 256 blueprint/context/current-feature.md` and `git status --porcelain=v1 --untracked-files=all` matched the handoff and allowed review paths.
- `EW_VERIFY_BASE=ecee5a6908bbbd3fc259f21199a89b41370c040c bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/builder/*.test.mjs engineering-workflows/mission/*.test.mjs` passed all 40 tests with zero skipped.
- A local Node probe reused the publication fixture with triage-labels successful and verify skipped before any verification names had been recorded. It reproduced F-21.

## Evidence

- Reviewed the complete 27-file delta and its contracts from Initiate through mission submission, plan readiness and approval, operator settings changes during a run, delivery, merge reconciliation and completion. Checked grant generations, trusted settings, project identity, role boundaries, head-specific decisions, host checks, repair limits, workload bounds and regression coverage.
- The builder and mission fixtures exercised four grant combinations, late grants, revoked and reissued grants, legacy state, literal markup, incomplete plans, stale heads, advisory changes and lost or refused merge responses.
- The real local stage and operator CLI with a controlled host separated repository IDs 42 and 99 at the same name. Positive and negative merge fixtures exercised the expected verification jobs alongside branch requirements. The first publication's CI display remains distinguishable from merge eligibility.

## Findings

- Closed F-18 and F-19 after reviewing their implementations and rerunning their regression cases. No open or fixed P0/P1 remains.
- F-21 is a new P2 for the initial CI summary. Existing open P2 findings F-01, F-04, F-11, F-16, F-17 and F-20 remain in the ledger.

## Remaining risk

- No project-wide test, lint, typecheck, build, browser, security scanner or performance benchmark command is configured. Local Verify and the seven builder and mission test files supplied automated evidence.
- Host interactions in this independent pass used local fixtures. The active spec records a protected live merge on an earlier revision and read-only host checks for the final two repairs. The reviewer did not initiate a live merge.
- The open P2 findings include advisory pagination and history size limits, restricted merge-method support, operator diagnostics and documentation, and initial CI reporting.


## Try it now

Run or do:

```sh
DOCKER_HOST=ssh://maggy@192.168.60.65 node engineering-workflows/builder-plan.mjs approvals-show yairabf/engineering-workflows-pilot 6
```

Expected:

The builder displays the project's two current boolean choices, `plan` and `merge`. For a project that has never granted either permission, both are `false`. This read-only inspection does not approve a plan or merge a PR.

This proves:

The operator can reopen the project approval choices independently on the configured OpenHands builder.
