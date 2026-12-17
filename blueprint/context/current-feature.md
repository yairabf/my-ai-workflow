# Feature 37 · EW-01 · Validate investigation and plan artifacts

**Branch** `feature/ew-01`
**Status** Implementation under review. Historical comparison pending.

## Scope and acceptance criteria

- Require populated investigation findings and plan acceptance criteria.
- Require the current investigation brief in Mission and evidence. Allow repeated
  citations of that brief and reject any additional stale brief in that section.
- Preserve revision history and allow approval only for the latest pending plan.
- Leave engineering quality to independent review and retry policy to EW-02.

## Follow-up work in review

[EW-02 through EW-10](../../docs/ew-planning-review.md) add the A1 retry and A2 review cases. Features 38–46 are staged on separate branches pending review. The historical comparison for Feature 37 remains open.

[EW-11 through EW-14](../../docs/ew-delivery.md) cover Milestone C delivery policies and offline cases. Features 47–50 are staged for review.

## Verification

Run `node --test --test-name-pattern EW-01 engineering-workflows/mission/mission-controller.test.mjs`
for the offline A1 planning case. Run the full controller suite and
`bash .github/scripts/engineering-verify` before closing the feature.

At `ee1f2bf`, the controller accepted mixed current and stale brief citations.
The regression test reproduced this before the fix. The historical package at
`e1081dd` was unavailable from the remote. The baseline package digest differed
from the recorded pin, so the historical result remains unverified.
