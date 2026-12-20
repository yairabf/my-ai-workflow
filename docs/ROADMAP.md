# Engineering Workflows roadmap

The [1.3.9 handoff](ew-1.3.9-handoff.md) is historical. See the [1.6.0 qualification](ew-1.6.0-qualification.md) for current integration evidence. The EW-01 historical comparison is complete; see the [historical baseline audit](ew-1.3.9-handoff.md#historical-baseline-audit--17-december-2026). EW-01–14 have repository-level verification evidence. The EW 1.6.0 diagnosis-only candidate has passed a live FR-12.1 qualification; Feature 36 remains the broader integrated acceptance gate. This repository owns reusable workflow behavior. Keep standalone use independent of FlowRail and keep Docker provisioning, host credentials and remote monitoring in the host.

## B1 — First usable MCP workflow

**Next priority · planned.** One operator submits a task for one registered repository. The Windows worker continues after disconnect. The operator reviews the plan, then receives a reviewed PR and its CI status. Routine tests, bounded corrections and status checks require no manual command relay.

B1 brings forward the single-mission portion of FR-09 and reuses FR-01–07, FR-10 and FR-11. Keep the existing phase numbers and acceptance records. Same-repository concurrency (FR-08) and broader remote controls remain for B2. Automatic CI repair (FR-12.2), merge and deployment (FR-13) retain their separate gates. B1 does not close full Milestone B, C or production acceptance.

### Workflow responsibilities

FlowRail owns client authentication, project scope, worker scheduling, durable execution evidence, notifications and GitHub effects. EW owns transitions, plan validity, review independence, correction budgets and recovery decisions. Reuse the existing mission service and MCP contracts. Keep one scheduler per mission.

| FlowRail step | EW acceptance evidence |
| --- | --- |
| B1.1–B1.3 | Compatible pinned pack, stable mission identity across reconnect, no duplicate transition or new authority on retry. |
| B1.4 | Exact plan approval, stale decision rejection, bounded independent review and actionable budget escalation. |
| B1.5 | Publication eligibility applies only to the reviewed head. A changed head invalidates the decision. |
| B1.6 | Guidance and control decisions respect current state, revision and scope across reconnect. |
| B1.7 | Joint live record from submission through reviewed PR and CI status, with human merge retained. |

Use the [FlowRail B1 sequence](https://github.com/yairabf/FlowRail/blob/main/docs/ROADMAP.md#b1--first-usable-mcp-workflow) for host acceptance. Start with the qualified EW 1.6.0 source. Require a failing contract fixture before introducing a new EW capability. Keep Feature 36 open.

### Approval policy

Start supervised with separate execution and publication grants. The B1 target is a project-authorized mode where one explicit plan decision covers the disclosed scope of private execution, bounded review corrections and publication of a passing candidate. The host must verify each grant separately and stop if authority is missing or stale. Escalate unresolved blockers, changed scope and exhausted budgets. Keep human PR review and merge. No automatic release or deployment.

## Product milestones and ownership

[FlowRail tasks](https://github.com/yairabf/FlowRail/blob/main/blueprint/build-plan.md#parallel-build-track) · [Engineering Workflows tasks](https://github.com/yairabf/my-ai-workflow/blob/main/blueprint/build-plan.md#parallel-build-track) · [Workflow decisions](https://github.com/yairabf/FlowRail/blob/main/docs/WORKFLOW-DECISIONS.md)

| Phase | FlowRail | Engineering Workflows | Exit evidence |
| --- | --- | --- | --- |
| 0 · Alignment | FR-01 baseline | EW-01 baseline | Compare pinned and current behavior. Record missing or duplicate logic against the owning task. This is preparation for the seven phases. |
| 1 · Registration | FR-01 | Existing project conventions | Repeatable isolated staging |
| 2 · Autonomous lifecycle | FR-02–07 | EW-01–10 | A · Unattended private mission reaches independent approval. Also demonstrate an actionable blocker and resume. Publication stays manual. |
| 3 · Concurrency | FR-08 | Reuse mission identity and revision checks | Three isolated missions across two repositories |
| 4 · Remote control | FR-09 | Validate existing decisions | B · Scoped control after disconnect |
| 5 · Delivery | FR-10–13 | EW-11–14 | C · Authorized delivery through configured completion. Start isolated self-development with controlled promotion. |
| 6 · Operations | FR-14 | Supply compatible package and recovery notes | Rehearsed upgrade and rollback |
| 7 · Qualification | FR-15 | Regression suite and Feature 36 evidence | D · Repeatable live acceptance across authorized projects |

### Initial audit and ownership

The host at [50fac75](https://github.com/yairabf/FlowRail/commit/50fac75) pins [Engineering Workflows 1.3.7 at e1081dd](https://github.com/yairabf/my-ai-workflow/blob/e1081dd/engineering-workflows/mission/transitions.mjs). Compare new changes against that pin. The package version alone cannot identify the tested source.

- [FlowRail's integration](https://github.com/yairabf/FlowRail/blob/main/src/workflows.mjs) calls the pack for mission transitions and checks stage outputs. Keep host authorization, writer revocation and evidence validation independent. Avoid a second policy counter in the host.
- [EW transitions](https://github.com/yairabf/my-ai-workflow/blob/main/engineering-workflows/mission/transitions.mjs) at the historical baseline computed two automatic repairs. The newer policy distinguishes review and CI accounting, with independent diagnosis and explicit recovery decisions. Preserve those boundaries.
- [FlowRail operations](https://github.com/yairabf/FlowRail/blob/main/src/operations.mjs) already validate revision and candidate for continuation. Reuse those checks when delivering explicit EW decisions. The host owns live dispatch and polling. Avoid starting a competing EW scheduler for the same mission.
- Existing EW Features 31–35 cover delivery, verification, concurrency, recovery and repair in the workflow project. Reuse working behavior. A completed EW feature alone does not establish live FlowRail integration.

## EW-11.1 external diagnosis

[Issue #52](https://github.com/yairabf/my-ai-workflow/issues/52) introduces the 1.4.0 candidate for read-only CI failure admission by a registered FlowRail supervisor. EW owns diagnosis and its existing CI reservation policy. See the [versioned contract and migration constraints](../engineering-workflows/mission/external-ci.md) and the [candidate acceptance record](ew-1.4.0-candidate.md). Offline verification passed with 316 passing mission and builder tests, seven environment-gated skips, zero failures, passing `engineering-verify` and an approved independent review. The successor EW 1.6.0 candidate passed the live FR-12.1 diagnosis-only qualification described below. FR-12.2 separately owns repair execution and publication authorization. Feature 36 and production readiness remain open.

## Original delivery order

1. Verify planning and approvals with EW-01–02. Hand over the A1 fixtures.
2. Implement only missing review and recovery behavior in EW-03–10. Hand over A2 evidence and a tested package before changing the host pin.
3. Reuse the existing delivery path for EW-11–14 when preparing Milestone C. Confirm project-specific open policies before choosing defaults.
4. Keep [Feature 36](../blueprint/build-plan.md) open until its own Windows acceptance evidence is complete. Track product sign-off in the [FlowRail roadmap](https://github.com/yairabf/FlowRail/blob/main/docs/ROADMAP.md).

## EW-11.2 rejected diagnosis recovery

The [EW 1.5.0 candidate](ew-1.5.0-candidate.md) extends the reviewed 1.4.0 checkpoint contract with a signed rejection and one operator-authorized replacement. The successor EW 1.6.0 candidate integrates this protocol with terminal runtime recovery. Rejected-result replacement is verified with synthetic recovery fixtures; a live replacement has yet to be exercised. Existing repair execution restrictions remain in effect.

## EW-11.3 terminal diagnosis runtime recovery

The [EW 1.6.0 qualification record](ew-1.6.0-qualification.md) identifies source
`a42688113d3999e32d3c6c21134c5df1478d8f23` and the compatible FlowRail
candidate `a64a84d4a08b8a0bf3613f8300d9642ebecc181e`. Signed terminal
failure, rejected results, conflicting signers, lost acknowledgement and
uncertain execution were exercised in the regression and Docker fixtures.
Replacement remains a separate explicit operator grant.

The fresh synthetic issue reached a live, strictly identified independent
diagnosis and EW's authenticated `more-evidence` decision. The observed
assertion failure matched the approved intentional behavior; no Product or
Infrastructure finding was supported and no CI repair slot was reserved.
Live recovery after a failed diagnosis was unnecessary on that run. Historic
failed claims remain fenced when original evidence is insufficient.

Independent promotion review is complete; the hosted advisory was incomplete and the promotion decision is pending. The source pin alone cannot activate an installed
host. FR-12.2 (CI repair execution), FR-13 (merge and deployment reconciliation),
Feature 36 and production qualification remain open.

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
