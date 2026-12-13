# Feature: Regression and completion

**From build-plan:** feature 32
**Build attempt:** 1
**Status:** verified
**Branch:** feature/regression-and-completion

## Goal

Take a registered runner mission from Feature 31's verified PR through formal regression to a merge-ready PR or an authorized, independently verified merge. For AT-09, prove that the candidate and an intervening change on main both survive. A successful merge and successful verification are separate facts.

## In scope

- Continue the same mission through fresh Regression and Complete sessions, even after the submitting client disconnects. Keep the trusted supervisor responsible for GitHub operations, evidence and decisions.
- Support deferred human approval and existing configured automatic authority. Keep a verified PR addressable with its branch and evidence intact.
- Confirm the remote result, persist the merge receipt and run the complete configured regression recipe on the resulting commit. Support verification-only retries.
- Expose progress, evidence, blockers and next actions through existing mission status and approval interfaces. Preserve legacy records and visibly assisted manual handoffs.

## Out of scope

- Concurrent mission ownership (33), general interrupted-worker recovery and retry orchestration (34), and the CI repair and re-verification loop (35). Use existing diagnosis and review routes at those boundaries.
- New approval modes, a separate post-merge recipe, runner deployment or live publication and merge without authorization for the exercise.

## Build loop

Use feature-level review with checkpoint commits disabled. Keep each step working and run its focused checks. Run /check and /audit current after implementation. /complete creates the final feature commit.

## Build steps

1. [x] **Continue from trusted delivery.** Trace the private runner's delivery stop in service and dispatch. Replace the unconditional wait with eligibility checks for the same mission, approved plan, reviewed candidate, confirmed PR head, current delivery evidence and confirmed recipe. Pass verified inputs into a fresh isolated Regression session. Report pending CI separately from missing, stale or denied inputs. Keep local pre-publication tests distinct.
   **Done when** service tests show an eligible mission progresses without client polling, while an unconfirmed head, stale review or missing recipe cannot start formal regression.

2. [x] **Measure formal regression.** Use a clean disposable checkout or installation at the exact confirmed SHA. Apply the recipe and evidence rules below. Corroborate observations independently of role claims. Record Pass, reproducible product failure or Blocked using existing verdicts. Route defects with the criterion, SHA and failing step to existing diagnosis. Refresh currentness before accepting a pass.
   **Done when** regression tests cover a clean pass, wrong artifact, changed recipe or head, failed check, missing observations and cleanup failure. Only a current complete pass advances.

3. [x] **Prepare the merge decision.** Give a fresh Complete session current verified evidence. Reuse the installed delivery and approval gates. Surface the verified PR and remaining decision when merge is deferred. Revalidate on later approval or automatic dispatch. Keep a missing trusted connection blocked under existing retry limits. Label manual handoffs assisted.
   **Done when** decision and service tests demonstrate deferred approval and reconnect, configured automatic eligibility, denied or revoked authority, stale revision and superseded findings. No ineligible case issues a merge.

4. [x] **Merge and reconcile once.** Immediately before the effect, refresh the live gate below. Persist the authorized intent before calling the trusted adapter with the configured method and atomic expected head. Confirm the remote PR, merged head and resulting commit against the intended base. Check integration against the actual parent and intervening changes. Save the confirmed merge independently before starting verification. If the response is lost, query the provider and recover the matching receipt or stop on ambiguity. Never blindly repeat the operation.
   **Done when** adapter tests cover a moving main, a conflicting base, a head race and a lost response. The successful fixture retains both changes and records one merge with distinct candidate and squash commit identities. A confirmed merge remains recorded even if integration evidence is incomplete.

5. [x] **Verify the resulting commit.** Start a new clean environment pinned to the confirmed merge SHA. Execute the entire configured recipe, including cleanup, even when pre-merge checks passed. Record each attempt separately. Route retries from the confirmed receipt directly to verification. Make completion contingent on verified integration and a complete passing run.
   **Done when** service tests observe merged_pending_verification, then merged_verification_failed on failure, then completion after a successful retry. Assert the same resulting SHA, two post-merge attempts, one merge call, retained failure evidence and no repeat publication or merge decision.

6. [x] **Exercise AT-09 end to end.** Extend the offline acceptance path through registered dispatch, a verified PR, intervening main change, current required CI, formal regression, authorized merge and post-merge checks. Include a disconnected client and verify the final evidence through reconnect. Document the separately authorized pilot procedure and any outstanding live evidence.
   **Done when** the repository Verify command passes and the offline fixture proves both changes survive on the tested commit. Report live AT-09 separately using the evidence criteria below.

7. [x] **Repair independent review findings F-43 through F-47.** Enforce measured phases, runtime and expected results on both runs. Recheck delivery confirmation. Align pinned role inputs and artifact identity. Persist safe evidence and separate original and cleanup diagnostics.
   **Done when** focused tests reject incomplete or stale verification, cover the pinned prompt and sanitized receipts, preserve combined failures, and offline AT-09 and Verify pass.

8. [x] **Repair F-46 and F-48 through F-50.** Validate all repeated exits, distinguish setup and teardown failures from reproduced defects, carry safe diagnoses to status and repair, and refresh an existing PR after confirmed settings changes.
   **Done when** both regression paths reject malformed evidence and invalid defect attribution, repair receives the matching check, status identifies the blocker, and a reconfirmed PR refreshes without republishing or retaining stale merge authority. Run Verify.

9. [x] **Repair F-51.** Recheck current repository permission for squash under the merge lock before persisting intent.
   **Done when** the offline delivery fixture observes zero intents and zero writes with denied or missing permission, then one merge after restoration, and Verify passes.

## Files / areas

Paths below are relative to engineering-workflows/ unless noted.

- mission/service.mjs, mission/pi-runtime.mjs, mission/private-stage.mjs and mission/private-role.mjs for registered dispatch, isolated handoffs and reconnectable status.
- mission/private-workspace.mjs and mission/private-delivery.mjs for disposable sources, trusted GitHub reads and authorized effects.
- mission/regression.mjs, mission/regression-corroboration.mjs, mission/merge-decision.mjs and mission/transitions.mjs for evidence and eligibility.
- mission/store.mjs and mission/lifecycle.mjs for existing durable artifacts, revisions and completion receipts. Preserve compatibility with builder/drive.mjs and builder/delivery-role.mjs.
- Existing mission regression, private delivery and service tests, builder/drive.test.mjs and the offline acceptance path invoked by the repository's .github/scripts/engineering-verify.

## Data / contracts

### Regression evidence

- Use the trusted project's confirmed versioned recipe. Cover runtime, dependencies, build, environment, readiness, fixtures, smoke coverage, every identified check and expected outcome, and cleanup. Respect explicit inapplicability. Missing setup, unverifiable results or incomplete cleanup block a pass. Attempt cleanup on errors and retain the original failure.
- Record immutable evidence with mission, producer, time, subject SHA, artifact identity and digest, recipe revision, actual runtime and environment identity, command results, observed output, verdict and cleanup evidence. Retain prior attempts. Redact secrets and sensitive output.
- For formal regression, accept CI substitution only where existing policy proves equivalence for the workflow, run attempt, exact commit and current recipe. A recipe change invalidates the prior verdict. Post-merge always executes the full recipe in a new environment.

### Authority and live gate

- Keep the existing approve_merge expected-revision and evidence contract. Validate trusted actor, time, project, numeric repository identity, mission, revision, PR, base, exact candidate SHA and current evidence ID. Return the existing stale-decision response with current revision on mismatch. Publication permission alone grants no merge authority.
- Require current independent review, delivery Pass and formal Regression Pass for the same candidate. Refresh account, destination, permission, PR state, branch rules, configured verification names, required CI, findings, thread dispositions and installed gate. Preserve blocking, advisory and skipped modes. Distinguish unavailable policy from confirmed empty policy and record attempted sources.
- Reuse independent classification of current blocking OpenCodeReview observations. New observations supersede older classifications. Reconcile uncertain thread updates before repeating them. Material changes invalidate affected decisions. Timestamp refresh alone cannot grant authority.
- On base movement re-evaluate integration, rules and affected checks. Preserve unrelated main changes. Report unresolved conflicts. A changed candidate requires fresh review, delivery, regression and applicable authorization. Never substitute the latest head for the approved SHA.

### Durable outcome and status

- Use existing revisioned records and immutable artifact references. Preserve historical delivered missions and separate completion receipts. A confirmed remote merge binds the approved candidate SHA, repository, PR, base, authorization evidence and actual resulting merge commit SHA. Never assume the two SHAs match or test a later branch tip.
- Persist merged_pending_verification before testing. After a failed or incomplete post-merge run, report merged_verification_failed with the reason and verification-only next action. Preserve the successful merge receipt. A retry uses that receipt and the same merge SHA, records the recipe revision and actual environment again, and cannot enter the merge path. Keep ambiguous remote outcomes blocked pending reconciliation.
- Link the final completion receipt to both SHAs, merge receipt and passing post-merge evidence. Expose stage, activity, verdict, PR, check status, decision, blocker, verification state and next action separately. Preserve existing heartbeat and freshness reporting. Remove only mission-owned temporary resources after retaining evidence.

## Testing

- Run focused tests through the existing test entry points and run `bash .github/scripts/engineering-verify` from the repository root. Check changed helpers with `node --check`. Keep ordinary acceptance tests runnable offline without Docker.
- For live AT-09 use an independently authorized disposable pilot and the registered trusted connection. Record the actual PR, required CI, review, approval, candidate, intervening main change, resulting commit, recipe revision, runtime, environment, test results and cleanup. Verify both changes on the resulting commit. Report skipped Docker, Windows builder or live GitHub evidence as pending. Assisted execution cannot establish autonomous acceptance.

## Notes for the AI

- Follow docs/ai_workflow_autonomous_runner_prd.md in the repository root, especially W5/W6 and AT-09. Reuse installed settings, gates, artifact readers and mission interfaces. Check existing serialized shapes and legacy readers before extending them.
- Keep credentials, Docker socket, trusted state and GitHub write access outside role environments. Treat repository and role output as evidence to verify. The client displays trusted state and submits decisions. The supervisor validates authority and performs effects.
- Repository Verify passed with offline AT-09. Focused service, delivery and regression tests passed. Docker, Windows builder and live GitHub acceptance remain pending.
