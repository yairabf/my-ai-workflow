# Feature: Trusted delivery

**From build-plan:** feature 31
**Build attempt:** 1
**Branch:** feature/trusted-delivery
**Status:** verified

## Goal

Deliver the independently reviewed candidate to one verified GitHub PR and expose fresh immutable evidence to the isolated PR role and authorized MCP client.

## In scope

The approved mission plan for [issue #25](https://github.com/yairabf/my-ai-workflow/issues/25), revision 6, at base `6bd4668742e829011deead5c67fcd70776c6f4db`. Implement FR-09, W5/W7, AT-08 and the delivery portion of AT-09. Keep legacy and planning-only dispatch and human decisions compatible. The approved artifact is `approved-plan-ac055a22b8ecd5720d53721a9354325b56de85177e316b3f3c6382e505cd8f28.md`.

## Out of scope

Formal regression, Complete, merge, post-merge verification, automated CI repair, live installation changes and policy changes.

## Build loop

Run feature-level review with checkpoint commits disabled, followed by Blueprint Check and independent Audit against the exact candidate. Return the reviewed candidate for the requested handoff.

## Build steps

- [x] Guard private dispatch with current owner, revision, approved plan, pinned settings, project, account, destination and independent publication permission. Restore and verify the revoked private candidate. Done when invalid authority, pack, ancestry, branch and review each prevent publication.
- [x] Record push and create intent before mutation and reconcile the remote ref and all matching PRs after interruption. Done when lost responses yield one authorized branch and PR and a conflict blocks further writes.
- [x] Reconcile branch protection and paginated rules with configured check names, and recheck PR identity, head, checks and policy before recording readiness. Done when absent evidence, retargeting, changed requirements or reruns cannot supply a stale Pass.
- [x] Persist immutable receipts and validate the read-only role copy before dispatch. Expose current verdict and historical artifacts using MCP. Done when Blocked and its reason remain retrievable after a successful refresh and corrupt evidence prevents dispatch.
- [x] Verify the delivery boundary with an independent change on main and interrupted publication. Done when the candidate and intervening commit survive and the mission stops at delivery or an actionable blocker.

- [x] Preserve safe publication preflight diagnostics for F-61. Done when missing delivery confirmation, a mismatched branch and a corrupt snapshot report an actionable blocker through the dispatcher’s error contract, before launching a command or role.

## Files / areas

`engineering-workflows/mission/` private dispatch, workspace, controller and service. `engineering-workflows/builder/` publication, check evidence and role handoff. Reuse Initiate delivery settings and the existing advisory producer and reader.

## Data / contracts

Bind the validated private `mission/<project>-<issue>-<start revision>` ref and independent public `workflow/issue-<issue>` ref to the exact reviewed SHA. Keep GitHub credentials and trusted state outside role workspaces. Journal operations by mission, repository, base, branch, expected old ref and reviewed SHA. Receipts bind the mission, attempt, role, session, plan, project, refs, live PR, reviewed head, policy and recipe revisions, observed times, checks and run identities, review and gate verdict with reason, and source references. Persist evidence before publishing its checkpoint.

## Testing

Run `EW_VERIFY_BASE=6bd4668742e829011deead5c67fcd70776c6f4db bash .github/scripts/engineering-verify`, affected Node tests, and applicable isolated Docker fixtures on Windows. Use synthetic credentials and disposable state for interrupted delivery coverage. Live GitHub acceptance requires an explicitly authorized pilot.

## Notes for the AI

Preserve the blocked Windows mission and its artifacts. PR #17 remains open at `1b54afefdc2d8c637819f439fb89475761bcfa2a`. Reuse the existing OpenCodeReview receipt paths, adapt only overlapping delivery checks and focused tests, and leave merge.mjs for its separate work. A material change from the approved plan requires a new decision.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":4192,"specSha256":"0ea63c82f5aca6ea72a491d16d1303695ea6e0cad464a5fbe3441dd91c177bfe","branch":"refs/heads/feature/trusted-delivery","head":"cdea8762a5b264e9c8d2c60b5eb434f206025757","baseRef":"refs/heads/main","baseCommit":"6bd4668742e829011deead5c67fcd70776c6f4db","sourceTree":"179278aa0221b5ffebb8c57d20044e4df57eecb3","landing":"local-merge","absentOptional":[]} -->

## Findings

### 31/F-43 [P1] closed - Unchanged blockers repeatedly dispatch the PR role

**File:** engineering-workflows/mission/private-delivery.mjs:139-153, engineering-workflows/mission/service.mjs:169-175,388-391
**Found:** 2026-12-13 by /audit (scope: current; lens: performance, quality)
**Why it matters:** A trusted delivery observation with failed required CI or unresolved review is recorded as wait and leaves the mission in delivery. Delivery remains runnable after the ten-second scheduling delay. Each subsequent tick creates a fresh role session and durable receipt for the same blocker, so an unchanged failure keeps consuming provider calls and advancing revisions without an operator action or a change in evidence.
**Suggested fix:** Compare the current trusted observation with the saved observation before calling the PR role. Reuse an identical current record and pace read-only refreshes. Run the role again when the evidence changes.
**Resolution:** Reuse the saved receipt when the trusted observation, base, plan and policy are identical, and pace the read-only polling. The fixture confirms an unchanged blocker cannot dispatch the PR role. Independent recheck confirmed no PR role runs for the unchanged blocker, locally and with the Windows delivery fixture.

### 31/F-44 [P1] closed - A failed push with an unchanged remote ref cannot be retried

**File:** engineering-workflows/mission/private-delivery.mjs:103-110, engineering-workflows/builder/delivery.mjs:165-176
**Found:** 2026-12-13 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The first write attempt durably claims its intent key. If the push fails locally before reaching GitHub, the next attempt observes the same absent ref and reaches the same leased operation, but cannot execute it because the existing intent always rejects. A disposable variant of the interrupted-publication fixture injected failure before touching the remote ref. The second attempt saw the ref still absent and reported uncertainty without invoking push again. The approved candidate cannot resume through the existing retry path.
**Suggested fix:** Reuse the matching journal intent for a Git ref push when a fresh observation still matches its expected old ref and the same lease will guard the retry. Keep ambiguous PR creation paused for reconciliation.
**Resolution:** Reconcile the remote ref and retry the guarded push with the same lease in a fresh owner attempt. The fixture interrupts before and after the remote effect. Uncertain PR creation still pauses when a matching PR cannot be confirmed. Independent recheck observed recovery from interruptions before and after the push effect followed by one PR, locally and with the Windows delivery fixture.

### 31/F-45 [P1] closed - Non-blocking CI skips required host policy observation

**File:** engineering-workflows/builder/delivery.mjs:279-286
**Found:** 2026-12-13 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Trusted delivery in non-blocking mode never queries current branch rules, classic branch protection or required check records. It can record Pass without distinguishing an available policy with no requirements from an unavailable lookup. A disposable variant of the delivery fixture selected non-blocking CI, rejected any branch-rule request, and reached the regression stage with Pass. FR-09 requires live policy and check observation; non-blocking mode governs how observed CI outcomes affect the gate.
**Suggested fix:** Collect and recheck host policy and required-check evidence for trusted delivery in either CI mode. Keep non-blocking handling of observed CI failures and distinguish unavailable policy from a confirmed empty response.
**Resolution:** Collect and compare live branch requirements in both CI modes. The non-blocking fixture observes the host rules, retains their digest and still uses the configured gate. Independent recheck confirmed non-blocking CI observes live host policy in the controlled local and Windows delivery fixtures.

### 31/F-46 [P1] closed - Blocking review cannot reach independent classification in private delivery

**File:** engineering-workflows/builder/delivery.mjs:290; engineering-workflows/mission/service.mjs:196
**Found:** 2026-12-13 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The producer correctly identifies a corroborated OpenCodeReview summary that needs independent classification. Trusted delivery converts that outcome to a generic wait, and the private dispatcher provides no classification transition. A disposable delivery fixture with a corroborated summary and successful CI recorded the blocker, remained in delivery, and returned no new work on the next refresh.
**Suggested fix:** Route the fresh observation to the existing independent classification flow with its verified receipt. Preserve the independent result and revalidate changed evidence before advancing.
**Resolution:** Route the saved exact-head observation to independent classification and verify its receipt in the isolated reviewer workspace. The fixture proves a clean classification can pass, a rerun needs fresh classification and a requested correction pauses for an operator.

### 31/F-47 [P1] closed - A known required check with no result bypasses pending receipt creation

**File:** engineering-workflows/builder/check-evidence.mjs:62; engineering-workflows/mission/private-stage.mjs:46
**Found:** 2026-12-13 by /audit (scope: current; lens: quality, tests)
**Why it matters:** When policy already names a required check and the CLI returns its exact no-required-checks result, the parser raises an unavailable-evidence error before synthesizing the pending check. A disposable direct call reproduced the error. Private dispatch then requires operator retry rather than publishing a pending receipt and refreshing as the check arrives.
**Suggested fix:** Recognize the exact no-record result for this branch and model known but absent required checks as pending. Continue rejecting unrelated or unavailable CLI responses.
**Resolution:** Recognize the exact CLI response for no check records and retain declared but unobserved host requirements as pending. The fixture exercises this response for a known required context.

### 31/F-48 [P1] closed - Mixed-case GitHub PR URLs block delivery after publication

**File:** engineering-workflows/mission/private-delivery.mjs:134; engineering-workflows/builder-project.mjs:38
**Found:** 2026-12-13 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Mission intake stores a lowercase repository identity, and the matching PR filter accepts the host's mixed-case owner and repository fields. Trusted PR verification rejects the canonical URL when it preserves that case. A disposable delivery fixture changing only the returned URL casing recorded one push effect and one PR creation, then permanently rejected the current verified PR.
**Suggested fix:** Compare the URL owner and repository using the same case normalization as the other identity checks. Retain the GitHub host and numeric PR path validation.
**Resolution:** Validate the GitHub origin and numeric PR path and compare repository identity case-insensitively. The fixture delivers through a mixed-case canonical URL.

### 31/F-49 [P1] closed - MCP reports a stale trusted delivery Pass after handoff

**File:** engineering-workflows/mission/service.mjs:213-229, 358-361
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** A ready receipt advances to regression, where the private worker stops observing delivery. MCP still reports the same-head receipt as current and passing after a policy change, rerun or retarget. The classification fixture has to set the stage back to delivery manually before demonstrating that a rerun supersedes the passed observation.
**Suggested fix:** Keep read-only delivery refresh available at the private regression handoff and surface invalidation or a refresh blocker for stale receipts. Cover the normal scheduler and status path after a passing handoff.
**Resolution:** Continue delivery observation at the regression handoff without launching regression or merge. The scheduler fixture invalidates the advertised Pass when refresh is blocked, and the controlled delivery fixture checks that a same-head review rerun at the handoff requires fresh classification. Independent review checked the scheduler and status path and observed the rerun transition in the passing exact-head Windows fixture.

### 31/F-50 [P1] closed - Confirmed blocking findings have no authorized repair continuation

**File:** engineering-workflows/mission/transitions.mjs:209-218, 330-337
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** A trusted classification that confirms an in-scope defect and returns Changes requested stops at review-blocked. That stage cannot collect worker evidence for this observation and cannot use the existing authorized continue_repair operation, which requires a repair-paused decision. The current fixture explicitly stops at this stage. FR-09 requires an actionable blocked intervention for the exact reviewed candidate.
**Suggested fix:** Preserve the classification as the repair blocker and expose the existing head- and revision-bound human repair decision. Exercise continued repair without widening scope to automated CI repair.
**Resolution:** Use the existing head- and revision-bound human repair pause for a confirmed classification defect. The controller fixture verifies the saved review is the repair blocker and that the authorized continuation reaches repair. Independent review checked the transition, blocker identity, and exact-head Windows classification fixture.

### 31/F-51 [P1] closed - A retargeted PR can receive a repair push before identity validation

**File:** engineering-workflows/builder/delivery.mjs:131-158,210; engineering-workflows/mission/private-delivery.mjs:94-103,127-132
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, security, tests)
**Why it matters:** The pull-request listing checks the target on one snapshot, then returns a separate PR view. If that view already shows a retargeted PR with the previously delivered head, the repair path can push the descendant candidate before validating the new snapshot. The trusted pre-write check verifies the account and live base branch but does not reread the PR on repair push. A controlled producer probe observed one push invocation before the invalid target was rejected.
**Suggested fix:** Validate the existing PR and its expected old head before the repair push. Recheck the current PR target, source, state and old head immediately before writing, then retain the exact-old-value ref lease. Add a controlled fixture that changes the target between listing and PR view and asserts zero repair pushes.
**Resolution:** Validate the prior PR snapshot and independently re-read the open state, target, source and old head before a repair push. The fixture changes the target on that read and verifies zero repair pushes. Independent re-review confirmed the repair. The controlled delivery fixture on macOS and Windows exercised the rejection before any repair push.

### 31/F-52 [P1] closed - Legacy repair status can fail without a delivery array

**File:** engineering-workflows/mission/transitions.mjs:117-123,336-339
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** The new classification branch runs for every repair pause and dereferences the delivery array unconditionally. Legacy mission projections may omit that array. A direct repairPause probe reproduced the TypeError on an ordinary legacy repair pause, and the controller suite identified the same compatibility regression.
**Suggested fix:** Treat an absent delivery history as no trusted classification and keep the existing repair-pause interpretation.
**Resolution:** Read the delivery observation only when one is present on the mission projection. The existing repair pause test exercises legacy delivery and regression exhaustion. Independent re-review confirmed the repair. The targeted controller fixture passed for legacy delivery and regression exhaustion without delivery history.

### 31/F-53 [P2] closed - Private workspace acceptance gives conflicting publication instructions

**File:** engineering-workflows/mission/README.md:601-603
**Found:** 2026-12-13 by /audit independent current (scope: current; lens: tests)
**Why it matters:** The private-workspace qualification asks the operator to let the supervised mission continue and says it can publish after review. The next instruction requires zero publication effects from that same run. An operator following the procedure cannot identify which delivery configuration gives the intended acceptance boundary.
**Suggested fix:** Specify that the private-workspace qualification run excludes trusted publication authorization and retain the separate trusted delivery qualification.
**Resolution:** Run private workspace qualification without trusted delivery confirmation. Use the separate trusted delivery fixture to exercise publication. Independent re-review confirmed the repair. The Windows private-workspace instructions now explicitly disable delivery confirmation, and the separate delivery qualification describes the controlled publication test.

### 31/F-54 [P1] closed - A same-head CI rerun can reuse an obsolete blocked receipt

**File:** engineering-workflows/builder/delivery.mjs:304-326, engineering-workflows/mission/private-delivery.mjs:159-179
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** Trusted delivery compares the rendered document when reusing a previous receipt and after the PR role. A blocked document omits the full CI evidence digest and prints only each check's name, outcome and URL. A disposable controlled fixture changed a failed check's observed start time while keeping its URL and conclusion. The refresh returned null and left the old receipt current. The same comparison can record stale blocked evidence when the run changes during the role handoff.
**Suggested fix:** Include the canonical check evidence digest in every trusted observation and compare it on refresh and after PR-role dispatch. Exercise a same-head CI rerun whose visible outcome and URL stay the same.
**Resolution:** Record the canonical CI fingerprint for every trusted verdict. The fixture changes the run start time without changing its URL, head, or conclusion. It verifies rejection during the role handoff and records a fresh blocked receipt on the next observation. Independent re-review confirmed the digest covers the blocked verdict. The controlled fixture passed the unchanged-outcome and unchanged-URL rerun checks.

### 31/F-55 [P1] closed - A base advance during the final refresh can produce stale readiness

**File:** engineering-workflows/mission/private-delivery.mjs:173-180
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** The publisher rechecks the live base before its final post-role observation. That observation performs several GitHub calls, but the publisher never checks the base again before returning the handoff. A disposable controlled fixture advanced main during the final PR search and observed a ready result carrying the old live base. The same gap exists for the remote ref and the authorization checked before the final observation.
**Suggested fix:** Revalidate live base, remote ref and authorization after the final evidence refresh. Exercise the base change inside the final observation and confirm no ready checkpoint is returned.
**Resolution:** After all advisory and check reads, confirm the current account, repository permission, branch refs and PR identity in one final GitHub query. The fixture advances main during the last advisory lookup and verifies that delivery blocks. After the final evidence refresh, reconfirm authorization, the exact remote ref and live base before reporting readiness. The fixture advances the base during that refresh and observes an explicit rejection. Independent review reproduced the regression at 657e317. Main advanced during the additional final advisory workflow lookup after that validation, and the publisher returned readiness. Independent review confirmed the combined identity query rejects the base advance during the last advisory lookup. The local and Windows fixtures passed.

### 31/F-56 [P1] closed - A PR retarget during the final policy read can produce stale readiness

**File:** engineering-workflows/builder/delivery.mjs:305-312
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** The producer checks the live PR before re-reading the host rules and required CI. A disposable controlled fixture changed the PR target during the last rules read. The publisher returned a ready handoff after that change. Checking the remote branch or original target branch does not observe PR retargeting.
**Suggested fix:** Re-read and validate the exact open PR identity and rollup after the host rules and required CI refresh, close to the point where the receipt is returned. Exercise a PR retarget during that host read and confirm no ready checkpoint is returned.
**Resolution:** Read the current PR identity and checks after the last host policy and base lookups. The fixture retargets the PR during the final policy refresh and observes an explicit rejection. Independent review reran the controlled delivery fixture at the recorded target.

### 31/F-57 [P1] closed - Final host policy lookup can miss a blocking review rerun

**File:** engineering-workflows/builder/delivery.mjs:306
**Found:** 2026-12-13 by /audit (scope: current; lenses: quality, tests)
**Why it matters:** The trusted delivery refresh reads the blocking review fingerprint before reading branch rules. Its final checks filter out OpenCodeReview and never compare the current workflow attempt, reviews or threads. In the isolated delivery fixture, increasing the OpenCodeReview attempt during the final refresh's rules lookup lets the previously classified verdict through.
**Suggested fix:** Re-observe the blocking review fingerprint including workflow attempts, reviews and threads before accepting the final verdict. Reject a changed or incomplete observation and exercise a same-head rerun during the final policy lookup.
**Resolution:** Re-observe the full review, workflow and thread fingerprint after the host policy lookup and again at the final delivery boundary. Compare the advisory rollup with the final PR snapshot when review is enabled. The controlled fixture changes only the review run attempt during the final policy read and verifies that delivery rejects the stale result. Independent review confirmed that case in the exact-head Windows fixture. F-59 covers the separate unchanged-receipt path.

### 31/F-58 [P1] closed - Malformed rules can establish an empty required check set

**File:** engineering-workflows/builder/check-evidence.mjs:38
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** The host rules lookup checks each page container but silently discards rule records without a type. A controlled `[[{}]]` response produced an empty required check array. A passing configured Verify then gave CI Passed even though the host requirements were incomplete.
**Suggested fix:** Require each returned rule to have a valid record shape and type before determining the required set. Cover a malformed rule inside an otherwise valid page.
**Resolution:** Validate each returned rule and classic protection shape before inferring required contexts. The fixture rejects malformed individual records and incomplete classic protection. Independent review ran the focused reconciliation test on macOS and Windows. Malformed rule entries and incomplete classic protection failed closed.

### 31/F-59 [P1] closed - An unchanged receipt can miss a blocking review rerun

**File:** engineering-workflows/mission/private-delivery.mjs:154
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** The publisher rechecks authorization, remote ref and base after observing review evidence, then returns null if the rendered document matches the last receipt. That path skips the final advisory validation used for new receipts. A disposable fixture increased the blocking review run attempt during the account lookup on the next regression tick. The refresh left the previous Pass current.
**Suggested fix:** Apply final evidence consistency checks to both unchanged and new receipts. Keep the no-op when the evidence is stable and exercise the regression tick with a rerun during its authorization check.
**Resolution:** Reuse unchanged receipts only after the same final checks used for new receipts. The fixture changes only the review run attempt during authorization and verifies the reuse path blocks without dispatching a PR role. Independent review confirmed the unchanged-receipt path rejects an advisory run attempt changed during authorization. The local and Windows fixtures passed.

### 31/F-60 [P1] closed - Final advisory refresh can leave host requirements stale

**File:** engineering-workflows/mission/private-delivery.mjs:174-198
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** Both receipt paths validate advisory evidence after the last host-policy and required-check observation. The subsequent PR check comparison uses previously observed required checks. The final identity query has no host-policy evidence. A disposable fixture enabled blocking CI and added a required check during the last advisory workflow lookup after the PR role. The expected rejection was missing even though the new check had never reported.
**Suggested fix:** Observe current host-policy and required-check evidence after the final advisory lookup and compare both against the receipt before the final PR and identity reads. Exercise a missing host-required check introduced during that advisory lookup.
**Resolution:** Reconcile host rules and required checks after the final advisory lookup. Compare the policy digest and required-check records before the final identity observation. The fixture introduces a new required context during the last advisory request and verifies that delivery blocks. Independent re-review at be3ea3a confirmed the policy and required checks are compared before the final PR and identity observations on both receipt paths. The exact local and isolated Windows delivery fixtures passed.

### 31/F-61 [P2] closed - Private delivery preflight hides actionable recovery details

**File:** engineering-workflows/mission/private-delivery.mjs:41-60; engineering-workflows/mission/private-stage.mjs:38-44
**Found:** 2026-12-13 by /audit independent current (scope: current; lenses: quality, tests)
**Why it matters:** The publication view rejects absent delivery confirmation and corrupt or mismatched private candidate snapshots before the publisher enters its diagnostic wrapper. Direct publisher tests see an actionable error, but the service path replaces it with the earlier pinned checkout, manual approval and Pi execution message. The mission safely blocks before publication, but the operator is directed to unrelated settings instead of the missing confirmation or snapshot.
**Suggested fix:** Wrap publication-view validation in the trusted publisher's diagnostic handling and preserve its safe validation reasons for the service. Cover missing confirmation or a corrupt candidate through the private dispatch boundary.
**Resolution:** Run publisher preflight inside the diagnostic wrapper. Forward safe validation reasons through privateAction and use a redacted snapshot-recovery message for unexpected read or parse failures. Independent re-review at cdea876 confirmed that missing confirmation, a mismatched branch, and corrupt snapshot bytes block before the publisher invokes a command or role. An invalid checkpoint document produces a redacted recovery message. The private dispatcher forwards only the curated privateAction, and the service persists that diagnostic in the failure receipt. Focused local tests and the isolated Windows Docker fixture passed.

## Independent review

**Status:** passed
**Target commit:** cdea8762a5b264e9c8d2c60b5eb434f206025757
**Base commit:** 6bd4668742e829011deead5c67fcd70776c6f4db
**Base ref:** main
**Spec hash:** 0ea63c82f5aca6ea72a491d16d1303695ea6e0cad464a5fbe3441dd91c177bfe
**Prepared by:** codex
**Builder model:** gpt-6.2-sol
**Requested reviewer:** codex
**Requested model:** runtime default (exact model not known until reviewer starts)
**Requested execution:** automatic
**Requested at:** 2026-12-13T21:25:30Z
**Workflow:** regular
**Check required:** yes
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-sol
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-13T21:27:34Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** passed

## Commands

- `EW_VERIFY_BASE=6bd4668742e829011deead5c67fcd70776c6f4db bash .github/scripts/engineering-verify`: pass
- `node --test engineering-workflows/mission/private-delivery.test.mjs engineering-workflows/mission/service.test.mjs`: pass (31 passed, Docker-only case skipped locally).
- `node --test engineering-workflows/mission/private-delivery.test.mjs` with the verified Windows builder Docker configuration: pass (4 passed, 0 skipped, supplied by the builder). The F-61 patch SHA-256 matched the approved checkpoint.
- `git diff --check 6bd4668742e829011deead5c67fcd70776c6f4db`: pass

## Evidence

- Reviewed the complete main merge-base to target delta across the trusted publisher, CI and advisory reads, isolated role and dispatcher, persisted evidence, controller and MCP status, tests, and documentation.
- Publication rejected lost ownership, disallowed settings, malformed or mismatched private candidate evidence, and conflicting remote identities. Missing confirmation, a wrong candidate branch, and corrupt snapshot bytes stopped at preflight. Invalid receipt JSON showed a generic recovery reason and omitted the synthetic sensitive marker.
- Controlled publication recovered lost push and PR responses with one remote branch and one PR. A separate main commit survived. Duplicate and retargeted PRs blocked subsequent writes.
- Pending required checks, changed rule policy, retargeting and review reruns invalidated readiness during refresh. The controller hid stale readiness at the regression handoff.
- A blocked receipt remained retrievable through the refresh. Receipt provisioning rejected corrupt or unreadable bytes. The isolated Windows Docker run verified the read-only copy against the reviewed candidate.

## Findings

- F-61 closed after independent re-review. No new findings.

## Remaining risk

- The Docker-only case was skipped in the local combined run and passed in the separate Windows builder run. No live GitHub or authenticated Pi pilot was exercised under this review.
