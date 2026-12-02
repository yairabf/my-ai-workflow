# Feature: Independent agent per workflow stage

**From build-plan:** feature 17
**Build attempt:** 1
**Status:** verified
**Branch:** feature/independent-agent-per-workflow-stage

## Goal

Give each remotely invoked workflow stage a fresh agent context, an explicit handoff and verifiable session identity. An operator invoking skills manually in Pi, OpenCode, Claude Code or Codex controls their own session.

## In scope

- Cover Initiate, Investigate, Plan, Implement, Review, PR, Regression and Complete when invoked remotely. Apply the same dispatch contract whether a managed loop or an agent selects the next stage. Verify the current remote runtime, Pi through OpenHands.
- Give each invocation only its role inputs and workspace access. Reuse project readiness and existing controller decisions. Keep plan approval, exact-commit review, target CI, the human merge decision and the two-unsuccessful-repair escalation.
- Keep the implementation branch and worktree through repair. Start a fresh implementer for each repair and a fresh reviewer for each revised candidate.

## Out of scope

Adding remote adapters for the other manual harnesses, choosing per-role models, introducing an autonomous approval mode, or defining the full regression suite and its trigger policy. Feature 21 owns the deeper regression checks, which may run separately from routine PR CI.

## Build loop

Review the feature as a whole. Check each step locally. Checkpoint commits are disabled. Run the final gates before the feature commit in /complete.

## Build steps

1. [x] Extend the current builder launch and capture path to associate a fresh Pi invocation with its role, mission or preparation run, and attempt. Use an isolated top-level session or a native subagent with demonstrably fresh context. Done when a focused builder test observes distinct launch identities on successive attempts, and a missing or mismatched identity prevents accepting a new handoff.
2. [x] Route remote preparation and Investigate, Plan, Implement and Review through the verified launch path. Preserve readiness reuse, planner clarification and approval boundaries. Keep investigation experiments disposable, implementation writes in the dedicated worktree, and review read-only at the candidate SHA. Done when normal entry-point checks show the role inputs and permitted workspace for each stage, including a reviewer who receives the mission, approved plan and candidate evidence without implementer chat or self-assessment.
3. [x] Dispatch PR, Regression and Complete separately when their existing workflow prerequisites are met. Identify the reviewed commit in each handoff. Keep GitHub credentials and side effects in trusted delivery operations. Regression receives its explicit inputs when invoked. Complete verifies the human merge through GitHub and consumes recorded delivery and merge evidence for the reviewed head and intended base. Done when a delivery-path check observes three distinct sessions when all three roles run, ties their outputs to the correct head, and preserves the existing CI and human merge gates.
4. [x] Exercise repair and restart recovery through the controller. Reuse a valid captured result for its revision, start a fresh session for a new attempt, and reconcile existing side effects before retrying. Preserve resumability of missions recorded before session identities existed. Done when restart tests cover interruption before and after capture, reuse of a completed handoff without duplicate dispatch or PR, rejection of stale output, and repair on the same worktree followed by read-only review of the revised SHA.
5. [x] Document the remote guarantee and verify it through the Pi/OpenHands entry point. Done when a remote run records distinct launch evidence and accepted handoffs for all eight invoked stages, a repair and a resume, with workspace continuity and exact-head review visible. Record actual commands and results and run the repository Verify command.

6. [x] Repair independent findings F-02 and F-03. Done when Complete selects the delivered ticket after a newer mission starts, and a failed PR session records its cause at the post-publication revision. Both regression checks passed.

## Files / areas

- Remote launch, stage inputs and workspaces in engineering-workflows/builder/{stage,drive,mission-role,role-session,pi-session}.mjs.
- Handoff validation and publication in engineering-workflows/builder/{handoff,delivery}.mjs.
- Mission transitions, persistence and operator-facing behavior in engineering-workflows/mission/, including its README. Reuse the existing role skills and templates in engineering-workflows/.agents/skills/.

## Data / contracts

- The runner binds an opaque launch identity to each actual isolated invocation. Use runtime identity when available or a runner-issued identifier tied to the newly launched process. Agent-authored text alone cannot establish identity. Keep transcripts and credentials out of handoffs.
- Persist the identity with the stage attempt and its output reference using the existing capture and mission revision checks. Associate candidate-dependent records with the exact SHA. A changed head requires current evidence. Preserve legacy handoffs as historical records with unknown session identity.
- Initiate has authorized preparation access before investigation. Each subsequent role receives the files and tools needed for its task. The reviewer receives factual repair evidence for the current commit. Keep the implementation worktree and privileged delivery credentials outside reviewer access.
- Treat launch failure, missing output and invalid or stale handoffs as incomplete attempts. Surface the stage and reason through existing failure reporting and leave the mission resumable.

## Testing

Extend relevant cases in engineering-workflows/builder/drive.test.mjs, engineering-workflows/builder/delivery.test.mjs and engineering-workflows/mission/mission-controller.test.mjs. Run affected suites with node --test. Use a controlled launcher for deterministic identity and interruption cases. Verify isolation independently on the live Pi/OpenHands builder. A simulated dispatch alone cannot establish runtime isolation.

Run bash .github/scripts/engineering-verify. Baseline verification passed during planning. Live session and recovery evidence is an implementation deliverable.

## Notes for the AI

Trace both preparation and mission dispatch before editing. The builder currently launches Pi with --no-session, and delivery can bypass roleSession. A fresh prompt or capture file alone does not prove a fresh agent context. Preserve deterministic controller checks as the authority for accepting results and carrying out approved side effects. Manual skill invocations remain operator-controlled.

## Implementation evidence

- The focused builder and mission suites passed 24 tests. The repository Verify command passed.
- On the Windows builder, the optional Regression command returned a Pi handoff for pilot PR 5 at b3e4d6e10d4af9e328a867c84c4cbd1065bb8753. This was a stage handoff based on saved evidence.
- Live run for yairabf/engineering-workflows-pilot issue 6 stopped at readiness. The builder installs and requires pack revision 61ab5259d37ae14abfbfb1e2f7d86b0bef2f0907. That revision lacks the required investigator resource references/task-source.md, introduced at 2e1405d. Step 5 remains pending.
- With operator approval, upgraded the pilot checkout through the pack upgrade command to b8730d0845328e88ea34b83a487b735cf54c9253 and set that builder pin. The writer now supplies its observed readiness-marker result to the isolated Initiate reader. Issue 6 completed Initiate, Investigate and Plan on the Windows builder. Mission revision 17 awaits human approval of plan-f23e4df08546cc6c41a46c32581cf654db30a2d194355328e969af5813b521ad.md.
- Pilot plan approved at revision 17. Remote implementation produced 40356e15637a6f719098676bcf2e79697363f946 and the independent reviewer passed it on the first attempt. Pilot PR 7 changes only README.md. The verify job passed, OpenCodeReview documented a no-items skip, and delivery reached revision 22. The separate Regression handoff returned the same PR and head. Human merge, live Complete and live repair evidence remain pending.
- After the human merge, the live Complete command verified pilot PR 7, reviewed head 40356e15637a6f719098676bcf2e79697363f946, base main and merge commit 3f8fa4f7fb7bf189e136768ae688dc2b877d8618. The writer retained eight distinct runner-generated launch identities for issue 6.

| Stage | Runner session ID |
| --- | --- |
| Initiate | 558fc617-1696-43f2-a833-13cca6302676 |
| Investigate | 4d95caa0-7180-4601-90ee-728d4a61e570 |
| Plan | 8769955d-c2c5-4a53-be54-bd18c7879098 |
| Implement | 41cb2c69-11ba-4271-8b4b-715fadad12d8 |
| Review | c7b363a8-18b5-44ac-b949-3c9b958066e0 |
| PR | e3ba5c1c-e253-44d6-8720-fa05f7cf12ac |
| Regression | c980a892-509b-4ece-b2b3-5bb6c932caf8 |
| Complete | d51d8af3-5535-4df9-863d-f234e6b50984 |

The isolated live repair exercise copied the approved mission and seeded an incomplete README in its own worktree. The first reviewer (996209d9-6915-4670-b235-214bfde94595) requested changes on candidate 7c273d1. The runner exited at revision 20. A new invocation resumed with the repair session 8d5f8e75-1e61-4fc1-a88a-d8b41fd9a32f on the same branch and worktree. The fresh reviewer (1c77cabd-0464-417f-bc63-03ff2021f669) passed revised SHA 99dfcc04e2c0018e378a895c2770bdccfc5c10cf. The fixture stopped before publication.

Final focused command: node --test engineering-workflows/builder/{drive,delivery}.test.mjs engineering-workflows/mission/{mission-controller,mission-mcp}.test.mjs (24 passed). Final repository gate: bash .github/scripts/engineering-verify.

After independent review, the focused builder and mission suites passed all 26 tests, including both new recovery regressions.


<!-- blueprint:completion {"schemaVersion":2,"specBytes":9923,"specSha256":"73711e0acc5fa542f2995bd68a078737be2dcfecc1281aac26570c87b3ece6f2","branch":"refs/heads/feature/independent-agent-per-workflow-stage","head":"4a5a1cebbea1768242de6319b437e2fef196826e","baseRef":"refs/heads/main","baseCommit":"b8730d0845328e88ea34b83a487b735cf54c9253","sourceTree":"7fd8516120fd1f559a7df26e869aedb070f8360f","landing":"local-merge","absentOptional":[]} -->

## Findings

### 17/F-02 [P1] closed - Starting the next mission prevents completion of a delivered ticket

**File:** engineering-workflows/builder/stage.mjs:299
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** Delivered means CI passed and advisory review resolved. A human can still be deciding whether to merge. The controller accepts the next mission immediately at that point. After the switch, even if the human merges the original reviewed head, the Complete command reads only the latest global revision and rejects the original ticket before checking GitHub. Its merge handoff becomes unreachable through the supported CLI. The same lookup prevents an optional regression while the historical PR is still open.
**Suggested fix:** Resolve the newest revision of the requested ticket with the existing findMission helper for these evidence-only roles. Preserve live identity and per-ticket revision checks. Exercise completion for the previous ticket after a second mission starts.
**Resolution:** The delivery-role entry point resolves the newest saved revision for the requested ticket. The independent reviewer verified the per-ticket lookup on request and handoff, and ran the passing stage regression with a second active mission.

### 17/F-03 [P2] closed - A failed PR session loses its failure report after publication

**File:** engineering-workflows/builder/drive.mjs:162
**Found:** 2026-12-02 by /audit (scope: current; lens: quality, tests)
**Why it matters:** The normal first publication advances the revision before the PR session starts. If that session fails, the catch block sends the pre-publication revision to the failure handler. The writer rejects that stale revision and masks the launch error. Operator status has no failure record for the PR attempt.
**Suggested fix:** Report the PR-session failure against the revision observed after publication and preserve its role and original reason. Cover a failed launch after a successful publication.
**Resolution:** Publication returns its recorded revision to the driver. A failing PR session records the role and original reason at that revision. The independent reviewer traced the returned revision into the failure writer and ran the passing driver regression for a reader failure after publication.

## Independent review

# Independent Review

**Status:** passed
**Target commit:** 4a5a1cebbea1768242de6319b437e2fef196826e
**Base commit:** b8730d0845328e88ea34b83a487b735cf54c9253
**Base ref:** main
**Spec hash:** 73711e0acc5fa542f2995bd68a078737be2dcfecc1281aac26570c87b3ece6f2
**Prepared by:** codex
**Builder model:** unknown (runtime did not expose exact model)
**Requested reviewer:** codex
**Requested model:** gpt-6.2-astra
**Requested execution:** automatic
**Requested at:** 2026-12-02T12:02:57.191816+00:00
**Workflow:** regular
**Check required:** no
**Reviewer adapter:** codex
**Reviewer model:** gpt-6.2-astra
**Reviewer context:** fresh subagent
**Actual execution:** automatic
**Reviewed at:** 2026-12-02T12:06:16.297858+00:00
**Scope:** current
**Lenses:** quality, security, performance, tests
**Verdict:** passed
**Check result:** not-required

## Commands

- `git merge-base main HEAD`, `git rev-parse HEAD`, `shasum -a 256 blueprint/context/current-feature.md` and `git status --short` confirmed the request identities and permitted evidence changes.
- `git diff main...HEAD` covered all 13 changed files.
- `EW_VERIFY_BASE=main bash .github/scripts/engineering-verify` passed.
- `node --test engineering-workflows/builder/{drive,delivery}.test.mjs engineering-workflows/mission/{mission-controller,mission-mcp}.test.mjs` passed all 26 tests, with zero skips or todos.
- A controlled throwing reader passed to `dispatchDeliveryRole` reproduced F-04 for both standalone roles.

## Evidence

- Reviewed the active spec, builder CLI, stage, driver, role prompts, process isolation, receipts, delivery gates, mission documentation and changed suites against the repository standards. Examined adjacent controller and delivery contracts.
- Verified the historical ticket selects its own revision for Complete and that failed PR dispatch records the post-publication revision and reason.
- The spec records eight live role identities and a separate repair/resume run. This reviewer used the recorded live evidence and local suites. No external actions were performed.

## Findings

- F-02 and F-03 closed after independent verification.
- F-01 remains open. F-04 is a new P2. Neither blocks completion.
- No new security or performance findings.

## Remaining risk

- Standalone role failures have no durable stage diagnostic (F-04). The older manual delivery procedure still refers readers to one specific advisory event (F-01).

## Try it now

Run or do:

```sh
DOCKER_HOST=ssh://maggy@192.168.60.65 node engineering-workflows/builder-plan.mjs complete yairabf/engineering-workflows-pilot 6
```

Expected:

The saved Complete handoff identifies PR 7, reviewed head 40356e15637a6f719098676bcf2e79697363f946, and merge commit 3f8fa4f7fb7bf189e136768ae688dc2b877d8618.

This proves:

Complete verifies the live merge identity and retrieves the recorded handoff.
