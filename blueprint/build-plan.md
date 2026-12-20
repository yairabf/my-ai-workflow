# Build Plan

**Current parallel track** · [EW tasks](#parallel-build-track) · [Roadmap](../docs/ROADMAP.md) · [Companion plan](https://github.com/yairabf/FlowRail/blob/main/blueprint/build-plan.md#parallel-build-track). See the [1.3.9 handoff](../docs/ew-1.3.9-handoff.md). EW-01 historical comparison completed; all EW-01–14 have repository-level evidence. EW-11.3 and FR-12.1 have a [joint diagnosis-only qualification](../docs/ew-1.6.0-qualification.md). Feature 36 remains the broader integrated acceptance gate.

## First milestone — Initiation, investigation, and planning

- [x] 15. **Initiate target repository** — Install Initiate and Investigator as a workflow pack, prepare and verify the six prerequisites before investigation, and record checkout readiness for later missions.

- [x] 1. **Investigator skill** — Turn a mission into a read-only investigation brief with code references, verified findings, assumptions, and open questions.
  - [x] 1a. **Interactive investigation task sources** — Accept free text, ticket links with optional focus, and tracker keys; resolve empty invocations from a configured queue.
- [x] 2. **Planner skill and approval handoff** — Give a fresh planner the mission and brief so it can produce a plan with acceptance criteria and tests for human approval.
- [x] 3. **Harness setup and first pilot** — Document how to load the shared skills in Pi, OpenCode, Claude Code, and Codex, then verify first-time initiation, repeat entry, and the handoff in two fresh Pi sessions on the OpenHands builder.
- [x] 16. **Initialize a project and plan a ticket on a remote builder** — Given a GitHub repository and ticket, one operator request opens or reuses the checkout, initializes the workflow when needed, and returns an investigation-backed plan for approval. A second ticket reuses the same project setup. After switching projects, the operator can retrieve the correct pending plan for each repository and ticket.

## MVP — Manual development workflow

- [x] 4. **Implementation skill** — Use the approved plan to make changes in a dedicated branch and worktree, then record the candidate commit and test evidence.
- [x] 5. **Independent review skill** — Review the exact candidate commit in a fresh, read-only session using the mission, approved plan, code, and test evidence.
- [x] 6. **Review and repair loop** — Send blocking findings back to the coder, review each revised commit in a fresh session, and pause for human input after two unsuccessful repair attempts.
- [x] 7. **GitHub delivery and CI** — Open a PR after review passes, include the plan and evidence, run the target repo’s CI, and leave the merge decision to a human.
  - [x] 7a. **Post-review delivery skills** — Open or reuse the PR, route CI failures and OpenCodeReview findings through implementation and independent review, and merge the approved passing PR.
- [x] 8. **End-to-end workflow example** — Run a sample mission through plan approval, a requested fix, a passing review, and a GitHub PR with CI results.

## After the MVP — Installation and automation

- [x] 9. **Versioned skill installer** — Install or update a pinned version of the shared skills in a target repo while preserving local edits.
  - [x] 9a. **One-command setup** — From a target Git project, run one version-pinned command that installs Initiate, Investigator, and all six prerequisites, reuses working installations, and reports anything that needs repair.
  - [x] 9b. **Safe upgrades** — Update the installed pack to another pinned version while preserving local edits.
  - [x] 9c. **Private package release** — Publish a versioned Engineering Workflows package to GitHub Packages and verify the short npm setup command in a fresh Git project.
  - [x] 9d. **Public npm distribution** — Install from npm without publisher credentials and use the latest tag to select a release.
- [x] 10. **Mission controller** — Record mission state and automate role handoffs, plan approvals, bounded retries, and recovery after restarts.
- [x] 11. **OpenHands execution adapter** — Start separate agent sessions on the builder, apply role-specific workspace access, and capture each stage’s output.
- [x] 12. **MCP mission interface** — Let external clients submit missions and check their status through a common interface.
- [x] 17. **Independent agent per workflow stage** — Dispatch Initiate, Investigate, Plan, Implement, Review, PR, Regression and Complete in separate sessions with explicit handoffs and role-specific access. On repair, retain the worktree and start fresh implementation and review sessions. Verify session identity and resume behavior on each supported runtime.
- [x] 18. **Per-role model configuration** — In interactive Initiate, offer the runtime default or an available model per role. Save choices per project. At dispatch verify the requested model is available and record the actual model and session for each handoff. Surface unsupported runtime capabilities.
- [x] 19. **Human-in-the-loop or fully agentic execution** — In Initiate, select the project's approval mode. Preserve human plan and merge decisions by default. Define and test which actions an operator may authorize in advance for autonomous runs, including whether a green reviewed PR can merge. Enforce repo protections, exact-head review, CI and bounded repairs in both modes.
- [x] 20. **Delivery host and optional OpenCodeReview configuration** — Detect the destination and its CI, confirm ambiguous remotes, and offer OpenCodeReview on supported hosts. A skipped integration is omitted from PR readiness. Report the manual delivery handoff for unsupported hosts.
- [x] 21. **Clean-environment regression gate** — Identify the project’s build, runtime, dependencies and critical smoke scenarios during Initiate. On each reviewed PR head, an independent Regression role builds and starts the candidate in a disposable environment, runs the project regression suite and critical-path smoke tests, records SHA-specific evidence and tears down. Reuse equivalent CI where available. Verify a passing candidate, a reproducible regression, unavailable coverage and invalidation after a repair before allowing Complete.
- [x] 23. **Reliable remote OpenHands execution and MCP status** — Run approved missions on the server across client disconnects. Expose project-scoped decisions and live status through MCP, recover bounded handoff failures, and verify findings F-27 through F-37 on OpenHands.
- [ ] 13. **GrokBot and Hermes integration** — Teach each bot how to submit a mission, show a plan awaiting approval, and report the resulting PR.
- [ ] 14. **Trello and GitHub Issues intake** — Turn selected cards and issues into missions without changing how the workflow runs.
- [ ] 22. **Jira ticket connection setup** — During project initialization, choose an existing Jira connection or follow guided token setup, verify that the selected account can read a ticket, and save the connection reference for that project.
- [ ] 24. **Mission timing and performance statistics** — Persist mission start, stage transitions and terminal timestamps; report total elapsed time, active role time and waiting time (including approval, CI and blockers), retain retries across reconnects and restarts, and summarize completed mission durations by project and stage.

## Autonomous AI Workflow Runner — Phase 1

- [x] 25. **Direct Docker planning fixture** — Run one existing-issue fixture through the registered service to a plan decision without the named Canvas services. (Depends on: Baseline; evidence: W1/W5, AT-01 and the offline portion of AT-13.)
- [x] 26. **Existing checkout registration** — Resolve verified checkout identity and runtime readiness under a dedicated registration. (Depends on: 25; evidence: W3, AT-02/04.)
- [x] 27. **Isolated Pi planning on Windows** — Launch verified Investigation and Plan sessions through direct Docker, then retrieve the pending plan after disconnect. (Depends on: 26; evidence: W4/W5, AT-04/05/08, first live checkpoint.)
- [x] 28. **Durable intake and client access** — Add durable admission, replay, mission lookup, artifacts and scoped decisions to the existing MCP service. (Depends on: 26; evidence: W6/W7, AT-06/07.)
- [x] 29. **Project initialization** — Inspect knowledge, propose missing content and confirm runtime, permissions, models, delivery and regression settings. (Depends on: 26; evidence: W2/W3, AT-03/04/07.)
- [x] 30. **Private implementation and review** — Grant scoped writes, preserve a recoverable candidate, revoke writes and run independent review. (Depends on: 27, 28; evidence: W4/W5, candidate and workspace tests.)
- [x] 31. **Trusted delivery** — Publish a reviewed branch, reconcile the matching PR and provide fresh evidence to isolated roles. (Depends on: 29, 30; evidence: W5/W7, AT-08/09.)
- [x] 32. **Regression and completion** — Verify a clean PR head, enforce merge decisions and reconcile post-merge verification. (Depends on: 31; evidence: W5/W6, AT-09.)
- [x] 33. **Concurrent missions** — Scope store selection, dispatch, workspace ownership and status to each mission while retaining shared approval revocation. (Depends on: 28, 30; evidence: W4/W6, AT-10.)
- [x] 34. **Automatic recovery** — Reconcile interrupted sessions and external operations with bounded retries and persisted ownership. (Depends on: 32, 33; evidence: W6, AT-11/14.)
- [x] 35. **CI repair and re-verification** — Close the loop from a confirmed blocking finding through a new reviewed head on the same PR. (Depends on: 32, 34; evidence: W5/W6, AT-12.)
- [ ] 36. **Unattended builder acceptance** — Prove disconnect, reconnect, service restart, package compatibility and rollback on Windows. (Depends on: 25–35; evidence: W8, AT-01 through AT-14.)

## Next milestone — B1

[Scope and acceptance](../docs/ROADMAP.md#b1--first-usable-mcp-workflow) · One registered project and one active mission. Existing task identifiers and phase evidence remain in place.

- [ ] **B1.1** Verify pinned service compatibility and recovery across worker restart.
- [ ] **B1.2** Map scoped MCP operations to existing mission decisions.
- [ ] **B1.3** Test stable submission and reconnect without repeated work.
- [ ] **B1.4** Test exact plan grants, stale rejection and bounded correction decisions.
- [ ] **B1.5** Verify publication eligibility for the independently reviewed head.
- [ ] **B1.6** Exercise scoped intervention and replay-safe decisions.
- [ ] **B1.7** Record joint live evidence with FlowRail. Keep Feature 36 separate.

## Parallel build track

Own policy, mission transitions and test cases. Keep standalone commands working. Run `bash .github/scripts/engineering-verify` and affected mission tests. Check off rows only with evidence. These are gap checks and implementation tasks, including behavior already present in part.

**17 December 2026 audit:** all 14 EW rows have repository-level verification evidence. The verified 1.3.9 source pack passed the 33 selected regression tests and `engineering-verify` on a disposable local Git snapshot. This does not establish FlowRail integration or live Windows qualification; Feature 36 remains open.

- [x] 37. **EW-01 · Validate investigation and plan artifacts** (Phase 2) — Historical pin and current controller compared; [A1 evidence](../docs/ew-1.3.9-handoff.md#historical-baseline-audit--17-december-2026). Exercise the pinned controller and current branch. Accept versioned plans with criteria and reject missing or stale evidence. Leave engineering quality to the reviewer.
- [x] 38. **EW-02 · Handle missing plans** (Phase 2) — After EW-01, test retry, bounded exhaustion and explicit recovery without advancing to implementation. Document the retry setting before changing defaults.
- [x] 39. **EW-03 · Require coder test evidence** (Phase 2) — Bind unit test results to the candidate. Missing or failed required tests prevent a successful handoff.
- [x] 40. **EW-04 · Verify independent review** (Phase 2) — After EW-03, require a distinct reviewer to compare the exact plan, SHA and tests. Reject mismatched evidence.
- [x] 41. **EW-05 · Classify findings** (Phase 2) — After EW-04, test blocking, non-blocking and mixed findings. Blocking items prevent approval. Preserve findings and define how legacy records are read.
- [x] 42. **EW-06 · Bound non-blocking corrections** (Phase 2) — After EW-05, allow at most two non-blocking correction cycles. Preserve remaining advisories and avoid an unbounded loop.
- [x] 43. **EW-07 · Request a fresh coder on a stall** (Phase 2) — After EW-05, compare repeated ineffective findings around blocking round five. Emit a fresh-session request with plan, candidate and findings. Test productive progress separately.
- [x] 44. **EW-08 · Bound blocking review** (Phase 2) — After EW-06–07, test rounds 9 and 10 and duplicate results. Ten unresolved blocking cycles yield a recoverable blocker. Keep CI and worker failure counters separate.
- [x] 45. **EW-09 · Validate budget decisions** (Phase 2) — After EW-08, exercise extension, reset and redirection. Bind decisions to the current blocker and revision. Reject replay and retain history.
- [x] 46. **EW-10 · Expire stale approvals** (Phase 2) — After EW-04, invalidate approval on a changed plan or candidate. Require fresh review for a revised SHA. Deliver A2 cases with EW-09.
- [x] 47. **EW-11 · Classify CI failures** (Phase 5) — Reuse Feature 35. Distinguish product defects, infrastructure faults and uncertain evidence. Only verified code findings request code edits.
- [x] 51. **EW-11.1 · Trusted external CI failure admission** (Phase 5) — [Issue #52](https://github.com/yairabf/my-ai-workflow/issues/52). Deliver authenticated, diagnosis-only admission and independent session fencing, EW policy accounting and offline host fixtures. [Contract](../engineering-workflows/mission/external-ci.md) and [candidate acceptance record](../docs/ew-1.4.0-candidate.md). 10 focused tests and 316 full regression tests passed (7 environment-gated skips), `engineering-verify` passed, independent review approved. The 1.4.0 candidate is retained in the history of the qualified 1.6.0 source.
- [x] 52. **EW-11.2 · Recover rejected CI diagnoses** (Phase 5) — Signed rejection of a completed uncorroborated result, fresh CI evidence, separate explicit replacement authorization and one winning launch. Local 1.5.0 candidate and independent review passed; successor 1.6.0 includes the same behavior. Live replacement remains a qualification gap.
- [x] 53. **EW-11.3 · Recover terminal diagnosis runtime failures** (Phase 5) — Implement signed terminal evidence and mutually exclusive diagnosis outcomes, preserve claims across restart and allow a single explicitly authorized replacement. [EW 1.6.0 qualification](../docs/ew-1.6.0-qualification.md): Windows combined regression, Docker failure injection, restart, signer races, independent review and live FR-12.1 decision passed. Historical evidence insufficient for recovery stays fenced. Live terminated/rejected replacement and broader production use remain open.
- [x] 48. **EW-12 · Separate CI repair accounting** (Phase 5) — After EW-11, prove that a CI repair does not consume review budget. Deduplicate run evidence and test configured exhaustion without inventing a default.
- [x] 49. **EW-13 · Apply project merge policy** (Phase 5) — Test explicit approval and authorized automatic merge against the reviewed green head. Invalidate stale decisions on head change.
- [x] 50. **EW-14 · Define completion after merge** (Phase 5) — After EW-13, test configured merge-only and deployment-required completion. Report merged but deployment-blocked separately. Require relevant health evidence before completion.

### Parallel development and integration

Use separate branches and worktrees. Start EW-01 and FR-01 independently. Within each checkout take one row at a time. First reproduce the current behavior. If it already passes, record the test and close the gap without rewriting working code. Keep live mission evidence outside Git.

| Checkpoint | Engineering Workflows | FlowRail |
| --- | --- | --- |
| A1 · planning | EW-01–02 supply successful, missing and exhausted plan cases | FR-01–03 exercise disconnect, duplicate intake and stale approvals on the current pin |
| A2 · review | EW-03–10 supply pass, reject, stall, exhausted and resumed cases | FR-04–07 test execution, interrupted writes and reconciliation with fixtures until the new policy is available |
| A · private pilot | Verify the package and document any changed fields, commands and persisted state | Verify the exact package, then run a private Windows mission to a reviewed commit or preserved blocker |
| B · remote operation | Keep decisions bound to mission and revision | FR-08–09 prove isolation, reconnect and scoped control |
| C · delivery | EW-11–14 define repair, merge and completion outcomes | FR-10–13 reconcile GitHub effects against the approved head and merged revision |
| D · qualification | Supply regression evidence for the selected package | FR-14–15 rehearse recovery and repeat the integrated scenarios |

**Handoff rule.** Keep each FlowRail host on its currently qualified EW pin until a tested replacement is available. Retain the historical 1.3.9 baseline at 435bf37. The historical live diagnosis-only pair used EW 1.6.0 at a426881 and FlowRail a64a84d. The corrected promotion pair is listed below; the archive content digest is recorded in the qualification record. A change to main alone does not upgrade the host. For each changed behavior, provide a sanitized input, expected state, revision, artifact identity, next permitted action and replay outcome. Use the current mission APIs. No provider framework is required.

For integration, the EW owner supplies the verified version, immutable source SHA, pack digest, compatibility notes and rollback constraints. The FR owner updates the pin in a separate change, runs the same cases through the host and checks stale decisions, duplicate delivery and restart. Keep old missions on compatible state. If incompatible, stop and preserve them for recovery. Restore the previous pin only with compatible data. A local pass closes a repository task, while a product milestone needs integrated evidence. Feature 36 remains open until its own acceptance criteria pass.

### Promotion review correction

The historical live qualification used EW a426881 and FlowRail a64a84d.
The earlier revised promotion pair was EW `8b0f220c5e772bdceca9ef63a9653d809c8dd35a` and FlowRail
`82c9bad399e830b84a81447c836ecfbda60fd6cb` with EW content SHA-256
`5d85a63a987dbe4301ba5e2f1529f6f04b61b235c7c8cd2cbebe80a50ccdcc88`. The correction enforces independence across
all retained candidate sessions. Exact-source Windows regression and
independent full-source review passed. See the qualification record for
benchmark results and remaining live qualification gaps.


### Durable launch reconciliation correction

The current promotion source pair is EW `28f4580aea0e12c3bddaea07d738b8f1c85ff196`
and FlowRail `b55d349d4bdda293df656d7c3a657677e229fddf`. EW content SHA-256
is `21bc35c366705bb32362b11e71560e43049ecf74c084f9e35cc6787198821dcf`.
Claim publication and launch-start publication are separate immutable
checkpoints. Explicit operator reauthorization and current observer
evidence can resume a proven unlaunched session. A consumed start with
uncertain runtime evidence stays fenced. Integrated Windows regression
and independent review passed. The original live acceptance remains
bound to a426881/a64a84d; fresh live qualification of the current pair
and the deferred builder settings-lock finding remain open.
