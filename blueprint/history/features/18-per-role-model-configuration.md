# Feature: Per-role model configuration

**From build-plan:** feature 18
**Build attempt:** 1
**Branch:** feature/per-role-model-configuration
**Status:** verified

## Goal

Let an operator choose affordable models for all eight workflow roles once per project. At each dispatch, use an available eligible model and record what ran alongside the existing session evidence.

## In scope

- In interactive Initiate, use the selected provider's existing runtime sign-in. Prompt for its normal sign-in flow only when authentication is needed, then retry discovery. Keep credentials in the runtime's store.
- Show all eight proposed choices together. Let the operator accept them in one action, edit individual roles, and revisit saved choices. Use these provider-specific preferences:

  | Role | Preferred model |
  | --- | --- |
  | Investigate, Plan | Second-ranked |
  | Implement | Third-ranked |
  | Review, Regression | Balanced |
  | Initiate, PR, Complete | Economical |

- Exclude the provider's most expensive tier from proposals, manual choices and fallbacks, even when it is the only available tier. Rank against the provider's known lineup, then check account availability. Sonnet and Terra are examples, not fixed assignments.
- At dispatch, prefer the saved choice and fall back within the same provider. Surface missing runtime capabilities and actionable errors. Capture model evidence for initial, delivery and repair handoffs.

## Out of scope

Approval modes, delivery host configuration, subscription purchasing, live price comparison, new execution adapters and changes to existing role permissions.

## Build loop

Use feature-level review with checkpoint commits disabled. Run focused checks for each step and present the complete change for review. The final feature commit belongs to `/complete`.

## Build steps

1. [x] Define a small provider-specific preference order keyed by exact model identifiers. Verify identifiers, premium tiers, and supported runtime discovery and selection mechanisms during implementation. Resolve each role to an eligible available candidate, including when its preferred rank is missing. **Done when** representative provider catalogs produce the agreed eight defaults and a premium-only catalog produces no eligible candidate.
2. [x] Wire the choices into interactive Initiate and the existing checkout-local project setup. Distinguish missing authentication, unavailable discovery, an empty eligible list and unexpected discovery failures. When listing is unsupported, explain the limitation and accept a manually named model whose eligibility can be established. Save the confirmed choices together and restore them on later runs. **Done when** the Initiate entry point demonstrates first setup, editing one role, reopening saved choices, and opening a legacy project with no choices. Cancellation or a failed save preserves prior settings.
3. [x] Apply selection at every existing role launch, including the initial Initiate session, the planning path, delivery and fresh repair sessions. Resolve against the runtime actually executing the role. When enumeration is unavailable, an explicit launch can establish availability. Try each eligible same-provider fallback at most once for a selection or availability failure. **Done when** a missing model selects an eligible fallback, premium-only availability blocks before role work, and a role failure after work begins follows the existing recovery path. Resuming a blocked role preserves completed handoffs.
4. [x] Extend existing handoff capture and readback with model evidence and update the operator workflow for each supported harness. **Done when** normal, fallback and unreported-model handoffs are distinguishable on readback, legacy handoffs still resume, and the focused checks and repository Verify pass.

5. [x] Repair independent review findings F-05–F-08: guard interactive role entry and handoffs, resume standalone planning without repeating completed roles, restore the historical Complete integration fixture and validate provider identifier types. **Done when** the focused regression checks and complete builder/mission tests pass.

6. [x] Repair F-09 and F-10: classify Fable as the excluded premium Anthropic tier and allow only the next confirmed fallback after an ordered list of native pre-launch selection failures. **Done when** all rank, premium-only, Opus-only, fallback and rejection checks pass.

## Files / areas

- Packaged Initiate instructions under `engineering-workflows/.agents/skills/workflow-initiate/` and their Claude adapter. Inspect `scripts/marker.mjs` there for the existing project storage and locking convention.
- `engineering-workflows/readiness.mjs`, `builder-plan.mjs` under the same directory, and `engineering-workflows/builder/`, especially `stage.mjs`, `drive.mjs`, `delivery-role.mjs`, `role-session.mjs` and `pi-session.mjs`. Trace both the setup/planning and mission dispatch callers.
- Existing builder checks, `engineering-workflows/workflows/development.md` and the operator entry points in `engineering-workflows/README.md`.

## Data / contracts

- Persist a complete mapping from the eight existing role names to provider and model identifiers in project-local settings, using the checkout's existing atomic write convention. Missing preferences mean initial configuration. Invalid saved settings identify the affected role and allow correction. Dispatch fallbacks apply to that run and leave the operator's saved preference intact.
- A runtime default is eligible only when its resolved model can be checked against the same exclusion before launch. An unknown identifier alone cannot establish eligibility. If a harness cannot enforce selection, explain that capability gap before starting the role.
- Capture the requested provider/model, selected provider/model, whether a fallback was used, runtime-reported actual model or explicit unavailable status, and existing session ID. Take evidence from the launcher/runtime. Keep the reported identity distinct from a requested identifier. Older receipts can lack all model fields.
- A valid completed handoff remains successful when the actual model is unreported. If no eligible model can run, surface the affected role and recovery action, for example “No eligible model is available for Plan. Sign in or change the project's model choices, then resume.” Existing artifact validation, session identity, role isolation and revision checks still apply.

## Testing

Exercise the existing Node builder tests and normal Initiate and dispatch entry points. Use controlled catalog and launch responses for missing ranks, stale preferences, sign-in retry, unavailable discovery, rejected premium selections, fallback exhaustion, unknown actual identity and legacy resume. Check model selection on both initial and repair sessions. Record which harness capabilities were exercised live and which were simulated or unsupported. Run `bash .github/scripts/engineering-verify` from the repository root.

## Notes for the AI

The baseline Verify command passed before drafting. Initiate supports Pi, OpenCode, Claude Code and Codex, while the inspected automated role launcher uses Pi. Establish each runtime's capabilities independently. Keep account credentials and authentication output out of project settings and handoff receipts.


## Implementation verification

- Focused Node checks: 26 passing tests covering provider rankings, settings CLI
  first setup/edit/reopen/legacy/cancellation/failed save, discovery outcomes
  and sign-in retry, Pi RPC pre-prompt selection/fallback/exhaustion, runtime
  actual identity and unreported identity, initial/repair launch identity,
  delivery receipts, legacy resume and mission readback.
- Repository Verify: `bash .github/scripts/engineering-verify` — passed.
- Live capability checks: installed Pi 1.6.1 returned an empty signed-out
  model catalog via both `--list-models` and RPC `get_available_models`.
  OpenCode 1.18.30 and Codex CLI 0.172.0 reported their model command/flag
  capabilities; Claude Code was absent from PATH. Local signed-in account catalogs,
  role inference, login retry, and model-selection responses were controlled
  simulations; interactive Codex and Claude Code rely on their native
  model picker/selection mechanisms, not a new automated launcher.
- Manual Check and Audit remain operator review gates. Independent review
  selected because role-launch and authentication-capability behavior changes
  across the workflow; awaiting explicit checkpoint approval.

- Live OpenHands builder smoke (2026-12-02): actual reader
  `ew-pilot-reader` listed the signed-in openai-codex catalog, including
  GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna and GPT-6.2 Astra. A fresh
  Initiate/Luna launcher and Plan/Sol and Implement/Terra builder-adapter
  sessions returned the harmless expected smoke text and matching session IDs.
  Each recorded the requested and selected model and no fallback; the installed
  runtime did not report a concrete response model, so actual identity was
  explicitly unavailable. A premium Astra selection was rejected before
  prompting. The actual writer `openhands-canvas` successfully saved and
  reopened all eight choices in a disposable Git checkout, beginning with
  legacy/no preferences. Temporary staging was removed; no existing mission
  was changed. Missing eligible models and fallback exhaustion remain controlled
  simulations because all proposed tiers are available on the live reader.

- Independent repair verification: F-05–F-08 were repaired. All 36 builder,
  mission and Initiate helper tests passed, including the real writer-stage
  standalone planning retry, direct role guard premium rejection, malformed
  provider rejection and cross-mission Complete regression. The updated
  launcher passed the actual OpenHands Plan/Sol read-only smoke with matching
  requested/selected evidence and an explicit unavailable actual identity.
  Repository Verify passed. A fresh independent review of the repaired
  checkpoint is required to close the fixed findings.

- Second independent repair: verified the installed Anthropic catalog contains exact ID `claude-fable-5-2`; it is excluded, Opus is second-ranked and Sonnet third-ranked/balanced. The guard accepts a confirmed fallback only after the exact ordered prefix of failed native selections is supplied; premium, unsolicited, out-of-order and unsupported-enumeration bypass attempts are rejected. All 36 tests passed and repository Verify passed. No automated launcher changes since the preceding live OpenHands smoke.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":10620,"specSha256":"0f11c30b241b78333b42ebfaff133dfd20687e705e5e544dad8c186179f8b7a6","branch":"refs/heads/feature/per-role-model-configuration","head":"1ed27c6974af40498bf34e1e329ac9ee0b9eaa17","baseRef":"refs/heads/main","baseCommit":"7e0c69c45b4c16bdd45c5f91fff1eac7c5018d28","sourceTree":"6ec78f2adc03ae22daaa423de6a2c1382d16d901","landing":"local-merge","absentOptional":[]} -->

## Findings

### 18/F-05 [P1] closed - Interactive entry points can start roles on the harness default

**File:** engineering-workflows/workflows/development.md:3-30, engineering-workflows/README.md:136, engineering-workflows/.agents/skills/workflow-initiate/SKILL.md:22
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The documented route for a ready checkout goes straight to an Investigator in a fresh session. The standalone Investigator command and the later Plan, Implement, Review, PR and Complete handoffs neither resolve the saved choice before starting nor require model evidence. The PR procedure even reuses the operator session. Initiate's repeat-entry branch jumps straight to task-source setup. An operator following these instructions can run on an unclassified or premium default, including on a legacy checkout with no model settings. The model reference inside Initiate is only available after that role has started.
**Suggested fix:** Route the ordinary interactive startup and handoff instructions through one pre-launch procedure that reads choices, checks the selected harness and records the launch identity. Include the initial Initiate session, repeat setup and repair roles. Document how to configure a fresh project before its first billable role, and exercise a direct role invocation with an ineligible current default.
**Resolution:** Added one pre-launch/entry guard to all interactive role skills, explicit runtime identity confirmation and a deterministic guard CLI. Tested premium current default rejection and eligible selected identity; repeated live Plan smoke. Independent review at 53a9400 confirmed the premium guard and direct-entry instructions. The repair also rejects a valid fallback after native selection fails (F-10), so this repair awaited another review. At 1ed27c6 the entry instructions and CLI checks reject a premium or unsolicited model and accept the confirmed fallback after the preferred selection failed.

### 18/F-06 [P1] closed - Retrying the standalone planning command repeats successful role sessions

**File:** engineering-workflows/builder-plan.mjs:160-166, engineering-workflows/builder/stage.mjs:150
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, performance, tests)
**Why it matters:** A failed Plan selection after a successfully saved brief leaves the handoffs in a run directory. Retrying the same ticket creates a new run directory and dispatches Initiate and Investigate again. A controlled invocation of the CLI reproduced two calls each to check, mark, investigate and save-brief. This repeats paid work and lets the retried planner use a different investigation than the one already completed.
**Suggested fix:** Resume the matching incomplete planning attempt with its validated receipts and brief, retry only the missing stage and preserve the existing behavior for an intentionally new plan. Exercise a Plan selection failure followed by a successful retry and assert the earlier session IDs and artifacts are reused.
**Resolution:** Standalone planning uses a locked, revision- and mission-matched incomplete run, restores existing session receipts and retries only missing roles. Integration test used the actual writer stage with simulated paid reader calls, confirmed earlier receipts unchanged and intentional new plan after completion. Independent review at 53a9400 confirmed that the standalone retry reused the same Initiate and Investigate receipts, retried Plan once, and created a new run only after completion.

### 18/F-07 [P1] closed - The existing cross-mission Complete test fails during model lookup

**File:** engineering-workflows/mission/mission-controller.test.mjs:384, engineering-workflows/builder/delivery-role.mjs:61
**Found:** 2026-12-02 by /audit (scope: current; lens: tests)
**Why it matters:** The existing integration test for completing a delivered ticket after another mission starts now exits 128 from Git. Its checkout fixture is an ordinary directory, while delivery packet construction now reads settings from checkout Git metadata. The failure reproduces in isolation and prevents the suite from checking the earlier ticket's revision and merge evidence.
**Suggested fix:** Initialize a real Git checkout in the relevant fixture and exercise the earlier ticket's saved Complete choice while the next mission is active. Keep the existing ticket identity, revision and merge assertions. Use the targeted test and the full existing builder and mission suites to verify the repair.
**Resolution:** Earlier-ticket Complete fixture now initializes an actual Git checkout and stores the exact Complete preference. Targeted test and full builder/mission suites pass. Independent review at 53a9400 ran the cross-mission Complete test and the full 36-test suite. The saved model, delivered revision and merge evidence assertions passed.

### 18/F-08 [P2] closed - Model settings accept an array in place of a provider identifier

**File:** engineering-workflows/.agents/skills/workflow-initiate/scripts/model-preferences.mjs:57-58, 72-77
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Validating a Plan choice with provider `["openai-codex"]` and an eligible model returns the array unchanged. JavaScript coerces the array to a lookup key during validation, but dispatch compares it to the runtime's string provider and reports that no model is available. A malformed saved setting therefore points the operator toward sign-in or availability instead of identifying the invalid role setting.
**Suggested fix:** Require a string provider before looking up its lineup, and exercise the malformed value through the settings helper to verify the role-specific diagnostic and preservation of the previous mapping.
**Resolution:** Require string provider identifiers before lookup. Settings CLI test rejects the array provider for Plan and preserves prior settings. Independent review at 53a9400 confirmed that a provider array fails the CLI save for Plan and preserves the previous mapping.

### 18/F-09 [P1] closed - The Anthropic lineup excludes the second-ranked model

**File:** engineering-workflows/.agents/skills/workflow-initiate/scripts/model-preferences.mjs:47
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The installed Pi 1.6.1 catalog contains four Anthropic tiers. Its input/output cost pairs for Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 are 8/40, 4/20, 2/10 and 0.1/0.5 respectively. Given all four exact IDs, the helper proposes Sonnet for Plan and Haiku for Implement. It rejects an account offering only Opus. The feature requires second-ranked Plan and third-ranked Implement against the provider lineup before filtering for account availability.
**Suggested fix:** Include the verified Fable tier in the Anthropic preference order, keep the highest tier excluded from every selection path, and exercise the full catalog, Opus-only and Fable-only responses.
**Resolution:** Added Fable 5.2 as the excluded premium Anthropic tier and adjusted tests for full catalog, Opus-only and Fable-only availability. Independent review at 1ed27c6 ran the tests for all four Anthropic ranks, an account offering only Opus, and an account offering only Fable. Fable was also rejected on direct save.

### 18/F-10 [P1] closed - Interactive entry rejects the successful fallback if discovery still lists the failed model

**File:** engineering-workflows/.agents/skills/workflow-initiate/scripts/model-settings.mjs:82
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** A disposable checkout with Plan set to Sol and a catalog listing Sol and Terra resolves both in order. If native selection rejects Sol and confirms Terra, the documented guard with that catalog exits 1 because Terra is second. The operator cannot record the selection failure or complete the handoff on the working fallback while following the instructions. The current test covers selection when the preferred model succeeds.
**Suggested fix:** Let the interactive handoff carry which earlier candidates failed native selection before role work. Check the confirmed model against the next eligible candidate after those failures. Exercise this path and ensure an unsolicited model change, a premium candidate and post-launch retries stay blocked.
**Resolution:** Guard now requires the exact ordered prefix of native pre-launch failed selections; tested confirmed fallback, unsolicited model, premium selection, wrong order, and no-enumeration cases. Independent review at 1ed27c6 confirmed that the guard requires the exact ordered prefix, and the interactive procedure requires pre-launch failure evidence. All guard cases passed.


## Independent review

# Independent Review

**Status:** passed
**Target commit:** 1ed27c6974af40498bf34e1e329ac9ee0b9eaa17
**Base commit:** 7e0c69c45b4c16bdd45c5f91fff1eac7c5018d28
**Base ref:** main
**Spec hash:** 0f11c30b241b78333b42ebfaff133dfd20687e705e5e544dad8c186179f8b7a6
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-02T14:11:29Z
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T14:16:15Z
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git rev-parse HEAD`, `git merge-base main HEAD`, `git status --short --untracked-files=all`, and `shasum -a 256 blueprint/context/current-feature.md` matched the pending request and its allowed evidence changes.
- `EW_VERIFY_BASE=7e0c69c45b4c16bdd45c5f91fff1eac7c5018d28 bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/builder/*.test.mjs engineering-workflows/mission/*.test.mjs engineering-workflows/.agents/skills/workflow-initiate/scripts/*.test.mjs` passed all 36 tests. None skipped.
- A disposable two-worktree Git fixture reproduced F-11 by saving choices in the primary checkout and running the same settings read from both checkout roots.

## Evidence

- Reviewed the full 29-file delta between the recorded commits, covering the active spec, every changed workflow instruction, settings and discovery helpers, builder entry points, session receipts, planning retry, delivery, mission integration and associated tests.
- Traced the provider allowlists, requested and selected identity checks and same-provider fallback before the role prompt. Model settings persist the eight choices. Session evidence distinguishes actual model reports from unavailable reports and legacy receipts.
- Rechecked Anthropic ranking and manual-save exclusions, the native selection failure prefix on interactive fallback, standalone Plan retry using existing stage receipts, and the previous mission's Complete choice. Inspected isolation of reader and writer handoffs and the boundary between selecting a model and executing role work.

## Findings

- Closed F-05, F-09 and F-10 after re-review. F-06, F-07 and F-08 remain closed.
- Added F-11 (P2) for the repair worktree settings path. F-01 and F-04 remain open at P2. No open or fixed P0/P1 findings remain.

## Remaining risk

- In a linked worktree, the operator currently needs to supply the original target checkout to read its confirmed preferences. The existing P2 entries cover delivery documentation and standalone failure diagnostics.
- Live interactive sign-in and provider inference were outside this local review. The active spec records prior live OpenHands evidence. This pass verified selection and error cases using local fixtures. The project declares no separate lint, typecheck, build, browser, security-scan or performance-profiling command.

## Try it now

Run or do:

```bash
node engineering-workflows/.agents/skills/workflow-initiate/scripts/model-settings.mjs propose "$PWD" openai-codex gpt-6.2-sol gpt-6.1-terra gpt-6-luna
```

Expected:

A JSON mapping of all eight roles to their proposed models (Sol for Investigate and Plan; Terra for Implement, Review and Regression; Luna for Initiate, PR and Complete).

This proves:

Role-specific defaults can be generated without changing project settings.
