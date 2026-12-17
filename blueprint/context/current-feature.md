# Feature 37 · EW-01 · Validate investigation and plan artifacts

**Status** Released in [1.3.9](../../docs/ew-1.3.9-handoff.md). Historical comparison complete; repository task verified. Feature 36 remains open.

## Scope and acceptance criteria

- Require populated investigation findings and plan acceptance criteria.
- Require the current investigation brief in Mission and evidence. Allow repeated
  citations of that brief and reject any additional stale brief in that section.
- Preserve revision history and allow approval only for the latest pending plan.
- Leave engineering quality to independent review and retry policy to EW-02.

## Released work

[EW-02 through EW-10](../../docs/ew-planning-review.md) cover planning and review.
[EW-11 through EW-14](../../docs/ew-delivery.md) cover delivery.
Features 38–50 passed repository tests. Feature 36 requires Windows host qualification.

## Verification

Run `node --test --test-name-pattern EW-01 engineering-workflows/mission/mission-controller.test.mjs`
for the offline A1 planning case. Run the full controller suite and
`bash .github/scripts/engineering-verify` before closing the feature.

At `ee1f2bf`, the controller accepted mixed current and stale brief citations.
The regression test reproduced this before the fix. The historical package at
`e1081dd` remains unavailable from the remote, but the locally retained operator pack matched the exact historical digest. The six-case comparison confirmed that 1.3.7 accepted mixed current and stale brief citations, while 1.3.9 rejects them. Both reject missing/stale-only citations and empty required sections. The 33 selected EW tests and the current `engineering-verify` script passed on the verified source snapshot. See the [historical baseline audit](../../docs/ew-1.3.9-handoff.md#historical-baseline-audit--17-december-2026).
