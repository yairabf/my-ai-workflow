# Feature: Delivery host and optional OpenCodeReview configuration

**From build-plan:** feature 20
**Build attempt:** 1
**Branch:** feature/delivery-host-and-optional-opencodereview-configuration
**Status:** verified

## Goal

During interactive Initiate, let an operator confirm where a project delivers, which account it uses, and which checks must pass. Use those choices when opening, assessing, and completing a PR.

## In scope

- Show the destination host, repository, remote and active account using read-only discovery. Offer reuse, switch, guided connection setup, or skip. Resolve ambiguous or missing destinations with the operator independently of the task tracker.
- Verify available operations through the selected connection. Accept an existing CLI, MCP connection or skill where the runtime can use it. Explain partial access and offer a manual handoff for unsupported or unavailable operations.
- Discover the target branch’s required CI checks where accessible. Offer to repair missing access or explicitly save a non-blocking policy for this project. Preserve observed results even when they do not block delivery.
- On supported hosts explain OpenCodeReview, recognize an existing installation, or guide setup. Offer skip, advisory, or blocking review. Let the operator revisit either gate during project setup.

## Out of scope

Jira setup belongs to feature 22. Disposable regression runs belong to feature 21. This feature adds no general host adapter framework, new automated delivery provider, global credential store, or change to merge authority.

## Build loop

Use feature-level review and disabled checkpoint commits. Exercise each step locally. Present the complete change for review. The final feature commit belongs to `/complete`.

## Build steps

- [x] **Identify the destination and account in Initiate.** Follow the existing project-settings read/write path and inspect Git push destinations, including SSH and HTTPS forms and configured push URLs. Show a credential-free destination. Confirm a detected account, guide switching or setup, and recheck identity and repository access. Handle missing tools, denied access, multiple remotes and manual setup. Done when fixture-backed Initiate scenarios select the intended repository independently of the ticket source, explain read-only access, and produce no remote mutations or secret output.
- [x] **Record project choices and guide setup.** Discover CI requirements and distinguish inaccessible settings from a verified empty list. For OpenCodeReview, document the supported setup step by step, including the credential issuer, minimum permissions, secure entry location, configuration names from the shipped workflow, and a read-only verification where available. Document how to skip or disable it later. Make optional workflow installation or activation follow the choice. Done when first setup, changing a choice, and reopening setup round-trip in one project, a second project retains its own settings, and existing projects retain their prior delivery behavior until configured.
- [x] **Apply the same policy in PR and Complete.** Use the selected repository, base and head in the installed skills, shared PR check, builder delivery and final merge check. Report required checks individually and bind evidence and any disposition to the reviewed head. For enabled blocking review require a completed review and resolution of blocking findings. Report advisory findings without imposing a workflow gate. Omit skipped OpenCodeReview from readiness. On unsupported delivery, skipped setup or insufficient write access, hand off the destination, target branch, reviewed commit, available evidence and remaining operator steps. Done when fixture-backed PR and Complete paths agree for passing, failing, pending, missing and inaccessible checks, a changed head invalidates prior evidence, and manual handoff never reports a completed merge.
- [x] **Verify the installed operator experience.** Align shared skill instructions, Claude adapters where needed, the shipped Actions workflow and operator documentation. Exercise the ordinary setup-to-delivery entry points with controlled fixtures. Done when the fixtures cover manual and automated delivery in both approval modes, the relevant Node tests pass and the repository Verify command succeeds.

- [x] **Repair independent review findings F-22 and F-23.** Require a successful current run attempt and an actual posted summary linked to the reviewed PR head in blocking mode. Share evidence lookup between the installed PR gate and builder completion. Collect available advisory findings without blocking and expose unavailable evidence accurately. Done when missing, stale, skipped and untrusted review evidence cannot grant readiness, an exact posted review permits an operator disposition, and advisory findings and lookup failures leave non-blocking delivery eligible.

## Files / areas

- Initiate and project settings under `engineering-workflows/.agents/skills/workflow-initiate/`, including the existing marker and preference helpers. Trace the installed settings reader and pack installation paths before choosing the storage location.
- `engineering-workflows/.agents/skills/workflow-pr/scripts/check-pr.mjs`, the PR and Complete skill instructions, and their Claude adapters.
- Builder delivery and merge under `engineering-workflows/builder/`, including `delivery.mjs`, `delivery-role.mjs`, `merge.mjs` and `delivery.test.mjs`.
- `engineering-workflows/workflows/engineering-workflows.yml`, `engineering-workflows/workflows/development.md` and `engineering-workflows/README.md`.

## Data / contracts

- Persist the selected delivery destination and connection reference, CI policy, and OpenCodeReview choice at project scope through existing project settings. Reuse them on later missions. Explicit operator choices change policy. An access failure alone cannot change it. Validate settings before use and report how to repair malformed values.
- Keep credentials in the host or runtime credential store. Redact credentials embedded in remote URLs and command failures. Save only nonsecret account and connection identifiers. Detect a changed account or destination before automated publication or merge and request reconfirmation.
- Keep gate policy distinct from observed evidence. A required check with unavailable, missing, pending or failing evidence blocks workflow readiness. For non-blocking checks report their actual status, including unavailable. Never turn missing evidence into a passing result.
- Preserve repository protections, exact-head independent review, project approval mode, explicit merge authority, and bounded repairs. Recheck the live destination and PR head before merge. If the host denies the operation, report the denial and the operator’s next step.

## Testing

Use isolated repositories, simulated connection responses and the existing Node test style. Include two projects, a legacy configuration, account switching, ambiguous remotes, skipped setup, read-only access, and an unsupported host. Exercise both gate readers against the same policy cases, including skipped review alongside unrelated red CI, advisory findings, inaccessible CI set non-blocking, stale review evidence, and a host-protected merge. Check that credential values stay out of settings, diagnostics and handoffs. Run relevant tests directly with `node --test` and finish with `bash .github/scripts/engineering-verify`.

## Notes for the AI

Treat a connection as evidence of the operations it actually supports. Account discovery must never publish a branch, open a test PR, or attempt a merge. Use the established GitHub delivery path for supported automation and provide the manual handoff wherever an operation cannot be performed. Report fixture and live verification separately.

## Verification evidence

- All 50 Engineering Workflows Node tests passed, including simulated GitHub delivery, project settings isolation, configured CI/skip policies, account mismatch, and protected merge refusal.
- Installed the pack in a disposable Git checkout and verified the installed delivery settings entry point, gate helper, bundled prerequisites and workflow. Prepared an upgrade from the completed Feature 19 Git revision without conflicts.
- The package source for Grill Me and Grilling now lives under engineering-workflows/bundled-prerequisites because root agent installations are ignored. Earlier installed revision paths remain supported for upgrade comparison.
- Live account sign-in, provider tokens and actual PR publication/merge were not exercised. The remote builder still automates GitHub delivery only when the confirmed repository matches the mission repository; other connections receive the manual handoff.

- Repair review: 51 Node tests passed, including green-without-review rejection at PR and merge, valid posted review, stale run attempts, skipped evidence, and non-blocking advisory findings and lookup failure. Installed gate and trusted builder share live review evidence. Live GitHub workflow execution remains untested.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":9114,"specSha256":"5bbb4bcda5d2da964f16749f19d509b66b705483d02e56ec4efac3687923ffc6","branch":"refs/heads/feature/delivery-host-and-optional-opencodereview-configuration","head":"c5f2de79787de86254d7fb4fa864c05d01151509","baseRef":"refs/heads/main","baseCommit":"18178daa8d55a1e807e30c86392985e747c60df6","sourceTree":"102d6f2c3c26c618eb1e6651672eda7fa7b2e508","landing":"local-merge","absentOptional":[]} -->

## Findings

### 20/F-22 [P1] closed - Blocking OpenCodeReview accepts green status without a posted review

**File:** engineering-workflows/builder/advisory.mjs:87-89, engineering-workflows/builder/delivery.mjs:167-187, engineering-workflows/builder/merge.mjs:112-119
**Found:** 2026-12-02 by /audit independent current (lenses: quality, security, tests)
**Why it matters:** The installed PR skill explicitly leaves a green job without the expected review pending. The builder instead marks a successful advisory status or an associated successful workflow run as a completed review, even when no review was posted. A local fixture supplying SUCCESS and empty comments, reviews, threads and workflows returned both ready and completedReview true. A disposition with the resulting fingerprint can satisfy the configured blocking delivery and merge gate despite the missing review evidence. A successful overall run can also contain a skipped optional review job.
**Suggested fix:** Require observed completed OpenCodeReview evidence for the exact PR and head in addition to a successful run and disposition. Keep missing evidence pending, and cover green-without-review and skipped-review job fixtures.
**Resolution:** Fixed in Feature 20 repair. Require a posted PR summary and exact head/run-attempt completion evidence in the installed PR gate and trusted builder. Fresh independent review (2026-12-02): closed. Shared evidence lookup requires a bot-posted completion marker for the exact PR/head and successful current run attempt, plus the actual linked nonempty summary. Both gate paths reject a green job without the summary. Independently reran all 51 Node tests.

### 20/F-23 [P2] closed - Builder advisory mode does not collect the advisory findings it is supposed to report

**File:** engineering-workflows/builder/delivery.mjs:166, 197-225; engineering-workflows/builder/delivery-role.mjs:64-78
**Found:** 2026-12-02 by /audit independent current (lenses: quality, tests)
**Why it matters:** In advisory mode the builder omits the review lookup, labels the disposition Advisory and tells the operator to inspect findings. Its PR role only summarizes the supplied artifacts, which contain the job statuses but no actual review findings. This means unattended delivery can move forward without reporting the available findings, contrary to the feature's advisory reporting contract.
**Suggested fix:** Obtain best-effort advisory evidence and include available review findings or a truthful unavailable status in the handoff without making the lookup a blocking gate. Test advisory mode with findings and with an unavailable review connection.
**Resolution:** Fixed in Feature 20 repair. Advisory mode collects available summary and unresolved PR review comments, and reports unavailable evidence without blocking. Fresh independent review (2026-12-02): closed. Publication now obtains review evidence in advisory mode, serializes findings into the handoff, and reports lookup failure as Unavailable without making it a gate. Independent test rerun passed. Separate receipt-refresh issue recorded as F-24.

## Independent review

**Status:** passed
**Target commit:** c5f2de79787de86254d7fb4fa864c05d01151509
**Base commit:** 18178daa8d55a1e807e30c86392985e747c60df6
**Base ref:** main
**Spec hash:** 5bbb4bcda5d2da964f16749f19d509b66b705483d02e56ec4efac3687923ffc6
**Prepared by:** codex
**Builder model:** gpt-6.2-sol
**Requested reviewer:** codex
**Requested model:** gpt-6.2-sol
**Requested execution:** automatic
**Requested at:** 2026-12-02T19:29:22Z
**Workflow:** regular
**Check required:** no

**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-sol
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T19:31:27Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git status --short; git rev-parse HEAD; git merge-base main HEAD; shasum -a 256 blueprint/context/current-feature.md`: pass, request matched and only evidence dirty.
- `git diff main...HEAD` (target paths, stats, and name status): pass, complete three-commit delta reviewed, including local-skill visibility changes and bundled prerequisite relocation.
- `node --test $(find engineering-workflows -name '*.test.mjs')`: pass, 51 tests.
- `EW_VERIFY_BASE=18178daa8d55a1e807e30c86392985e747c60df6 bash .github/scripts/engineering-verify`: pass.

## Evidence

- Quality: reviewed settings, CLI entry points, installed guidance, build and delivery transitions, role handoff/cache, installation and upgrade changes against current spec and coding standards.
- Security: reviewed credential-free remote discovery, confirmation of selected destination and account, persisted policy, reviewed-head checks, independently reviewed candidate requirement, host protection/authorization and the exact-head posted review requirement. No new blocking finding.
- Performance: reviewed check and advisory pagination, response buffering, repeated host lookups and bounded local operations; existing F-16 and F-20 document remaining risks.
- Tests: inspected fixture coverage and independently ran the complete 51-test Node suite; all passed, no focused/skipped tests reported. Verified F-22 and F-23 repairs through shared review lookup and both delivery paths, including missing summary, stale head/attempt, skipped or untrusted evidence, and unavailable advisory response.
- The local agent directories are intentionally removed from tracking by the preceding visibility commit; the bundled prerequisite source remains tracked and paths are aligned in installation, upgrade and packaging.

## Findings

- F-22 and F-23 closed after independent re-review.
- F-24, F-25, F-26: new non-blocking P2 findings.
- F-01, F-04, F-11, F-16, F-17, F-20, F-21 remain open P2; none blocks completion.

## Remaining risk

- Live GitHub account, real workflow posting and host merge behavior were not exercised; evidence uses local fixtures. No network-backed scan, lint, typecheck, build, browser or performance benchmark is configured or run.
- Open P2 findings in the ledger remain follow-up risks, especially advisory pagination and buffering, status/receipt freshness, and branch-protection discovery.

## Post-review OpenHands verification

Builder verification on 2026-12-02 against the same checkpoint (c5f2de79787de86254d7fb4fa864c05d01151509):

- Actual OpenHands writer (openhands-canvas) running Node v24.22.2 and Git 2.47.3: all 51 Engineering Workflows tests passed in a disposable directory.
- Live read-only GitHub discovery selected origin on yairabf/engineering-workflows-pilot and identified the signed-in yairabf account with write access. Required check discovery returned unavailable (null), preserving the observed uncertainty.
- Saved and reopened manual delivery, non-blocking CI and skipped OpenCodeReview choices in a disposable project; a separate project returned null.
- Public remote builder command `builder-plan.mjs delivery-show yairabf/engineering-workflows-pilot 6` returned null successfully for the existing unconfigured pilot checkout.
- Disposable server test files were removed and cleanup verified. No real PR was published or merged, and no existing project's delivery settings were changed. Live OpenCodeReview provider execution remains untested.

## Try it now

Run or do:

```sh
node engineering-workflows/.agents/skills/workflow-initiate/scripts/delivery-settings.mjs discover "$PWD"
```

Expected:

A JSON array identifying origin, github.com and yairabf/my-ai-workflow.

This proves:

Git push destination discovery reports the project remote and repository without exposing credentials.
