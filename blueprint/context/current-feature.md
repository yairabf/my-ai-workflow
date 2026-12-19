# Feature: EW-11.1 · Trusted read-only CI failure admission

**From build-plan:** feature 51
**Build attempt:** 1
**Branch:** feature/ew-11-1-external-ci-admission
**Issue:** [52](https://github.com/yairabf/my-ai-workflow/issues/52)
**Status:** Reviewed 1.4.0 candidate, awaiting operator approval

## Goal

Provide FlowRail an authenticated, diagnosis-only CI failure checkpoint against an independently reviewed candidate and an existing same-repository PR. EW retains its established classification, repair focus, run reservation and budget policy.

## Build steps

- [x] Define the versioned observer, operator grant and independent reviewer authority boundary and canonical subject. Require fresh complete same-repository PR and required-check observations, including run and attempt identities.
- [x] Admit one external delivery-review request, persist a separate diagnosis claim, reconcile replay and preserve uncertain sessions without a second launch.
- [x] Reuse EW's native classification, concrete repair focus and CI reservation accounting. Fence native execution and intake throughout the diagnosis-only lifecycle.
- [x] Exercise the offline FlowRail-shaped supervisor, rejected evidence, missing grants, policy outcomes, interruptions and competing processes.
- [x] Pass final regression and independent review gates and prepare the immutable 1.4.0 source candidate for the operator. Stop before publication or merge.

## Contracts and verification

See the [versioned external contract](../../engineering-workflows/mission/external-ci.md) and the [candidate acceptance record](../../docs/ew-1.4.0-candidate.md). FR-12.1 requires separate host qualification with the exact candidate. FR-12.2 owns repair execution and publication authorization. Feature 36 remains open.

Final evidence: 10 focused tests passed; 316 of 323 mission and builder tests passed with 7 environment-gated Docker tests skipped and no failures; `engineering-verify` passed. Independent review found no remaining blocking defect.
