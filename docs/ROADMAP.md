# Engineering Workflows roadmap

Use the [1.3.9 handoff](ew-1.3.9-handoff.md) for host integration. The EW-01 historical comparison is complete; see the [historical baseline audit](ew-1.3.9-handoff.md#historical-baseline-audit--17-december-2026). EW-01–14 have repository-level verification evidence; Feature 36 remains the live integrated acceptance gate. This repository owns reusable workflow behavior. Keep standalone use independent of FlowRail and keep Docker provisioning, host credentials and remote monitoring in the host.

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
- [EW transitions](https://github.com/yairabf/my-ai-workflow/blob/main/engineering-workflows/mission/transitions.mjs) currently compute two automatic repairs. Trace the callers before changing them. The proposed non-blocking, stalled-coder and blocking rules need distinct tests. Preserve independent CI and infrastructure recovery behavior.
- [FlowRail operations](https://github.com/yairabf/FlowRail/blob/main/src/operations.mjs) already validate revision and candidate for continuation. Reuse those checks when delivering explicit EW decisions. The host owns live dispatch and polling. Avoid starting a competing EW scheduler for the same mission.
- Existing EW Features 31–35 cover delivery, verification, concurrency, recovery and repair in the workflow project. Reuse working behavior. A completed EW feature alone does not establish live FlowRail integration.

## EW-11.1 external diagnosis

[Issue #52](https://github.com/yairabf/my-ai-workflow/issues/52) introduces the 1.4.0 candidate for read-only CI failure admission by a registered FlowRail supervisor. EW owns diagnosis and its existing CI reservation policy. See the [versioned contract and migration constraints](../engineering-workflows/mission/external-ci.md) and the [candidate acceptance record](ew-1.4.0-candidate.md). Offline verification passed with 316 passing mission and builder tests, seven environment-gated skips, zero failures, passing `engineering-verify` and an approved independent review. FR-12.1 remains blocked pending qualification against the reviewed immutable source pack. FR-12.2 separately owns repair execution and publication authorization. Feature 36 and production readiness remain open.

## Delivery order

1. Verify planning and approvals with EW-01–02. Hand over the A1 fixtures.
2. Implement only missing review and recovery behavior in EW-03–10. Hand over A2 evidence and a tested package before changing the host pin.
3. Reuse the existing delivery path for EW-11–14 when preparing Milestone C. Confirm project-specific open policies before choosing defaults.
4. Keep [Feature 36](../blueprint/build-plan.md) open until its own Windows acceptance evidence is complete. Track product sign-off in the [FlowRail roadmap](https://github.com/yairabf/FlowRail/blob/main/docs/ROADMAP.md).

## EW-11.2 rejected diagnosis recovery

The [EW 1.5.0 candidate](ew-1.5.0-candidate.md) extends the reviewed 1.4.0 checkpoint contract with a signed rejection and one operator-authorized replacement. The host must qualify the new protocol before activating it. Existing repair execution restrictions remain in effect.
